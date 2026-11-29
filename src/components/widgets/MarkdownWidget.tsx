'use client';

import { Button } from '@/components/ui/button';
import { MAX_CELL_LENGTH, formatCharCount, getLengthStatus, truncateToLimit } from '@/lib/cellLimits';
import { notify } from '@/lib/notify';
import DOMPurify from 'dompurify';
import { Copy, Edit3, Eye, Hash, Highlighter, Info, Scissors, Type, X } from 'lucide-react';
import React, { Suspense, lazy, useState, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { MarkdownBlockRendererProps } from './markdown/MarkdownBlockRenderer';
import { CONTENT_SKIP_RULES } from './markdown/markdownMarks';

// ============ 特殊标签块解析器（与 Markdown 解耦） ============

/**
 * 内容块类型
 * - markdown: 普通 Markdown 内容，使用标准渲染器
 * - svg: SVG 图形标签，使用独立安全渲染
 * - 后续可扩展：canvas, video, audio, iframe 等
 */
type ContentBlockType = 'markdown' | 'svg';

interface ContentBlock {
  type: ContentBlockType;
  content: string;
  id: string;
  /** 在原始内容中的起始位置 */
  startOffset: number;
  /** 在原始内容中的结束位置 */
  endOffset: number;
}

/**
 * 特殊标签配置（统一定义，用于内容解析和划词跳过）
 *
 * 扩展新标签只需在此处添加配置：
 * 1. type: 标签类型（需同步更新 ContentBlockType）
 * 2. pattern: 匹配正则（全局+多行），用于解析内容块
 * 3. skipPattern: 划词跳过正则（非全局，用于 positionMap 构建）
 *
 * 然后在 PreviewMode 的 renderedBlocks switch 中添加对应渲染器
 */
const SPECIAL_TAG_CONFIGS: Array<{
  type: ContentBlockType;
  /** 匹配完整标签的正则（全局，支持多行）- 用于 parseContentBlocks */
  pattern: RegExp;
  /** 划词时跳过的正则（非全局，从头匹配）- 用于 positionMap 构建 */
  skipPattern: RegExp;
}> = [
  {
    type: 'svg',
    pattern: /<svg\s+[^>]*viewBox\s*=\s*["'][^"']*["'][^>]*>[\s\S]*?<\/svg>/gi,
    skipPattern: /^<svg\s+[^>]*viewBox\s*=\s*["'][^"']*["'][^>]*>[\s\S]*?<\/svg>/i,
  },
  // 扩展示例（取消注释即可启用）：
  // {
  //   type: 'video',
  //   pattern: /<video\s[^>]*>[\s\S]*?<\/video>/gi,
  //   skipPattern: /^<video\s[^>]*>[\s\S]*?<\/video>/i,
  // },
];

// 兼容旧代码的别名（后续可移除）
const SPECIAL_TAG_PATTERNS = SPECIAL_TAG_CONFIGS;

/**
 * 解析内容为多个块（Markdown 块 + 特殊标签块）
 * 保持原始顺序，便于正确渲染
 */
function parseContentBlocks(content: string): ContentBlock[] {
  if (!content) return [];

  // 收集所有特殊标签的匹配结果
  const matches: Array<{
    type: ContentBlockType;
    start: number;
    end: number;
    content: string;
  }> = [];

  for (const { type, pattern } of SPECIAL_TAG_PATTERNS) {
    // 重置 lastIndex（全局正则需要）
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      matches.push({
        type,
        start: match.index,
        end: match.index + match[0].length,
        content: match[0],
      });
    }
  }

  // 按位置排序
  matches.sort((a, b) => a.start - b.start);

  // 如果没有特殊标签，直接返回整个内容作为 Markdown
  if (matches.length === 0) {
    return [{ type: 'markdown', content, id: 'md-0', startOffset: 0, endOffset: content.length }];
  }

  // 拆分内容为多个块
  const blocks: ContentBlock[] = [];
  let lastEnd = 0;
  let blockId = 0;

  for (const match of matches) {
    // 添加特殊标签之前的 Markdown 内容
    if (match.start > lastEnd) {
      const mdContent = content.slice(lastEnd, match.start);
      if (mdContent.trim()) {
        blocks.push({
          type: 'markdown',
          content: mdContent,
          id: `md-${blockId++}`,
          startOffset: lastEnd,
          endOffset: match.start,
        });
      }
    }

    // 添加特殊标签块
    blocks.push({
      type: match.type,
      content: match.content,
      id: `${match.type}-${blockId++}`,
      startOffset: match.start,
      endOffset: match.end,
    });

    lastEnd = match.end;
  }

  // 添加最后一个特殊标签之后的 Markdown 内容
  if (lastEnd < content.length) {
    const mdContent = content.slice(lastEnd);
    if (mdContent.trim()) {
      blocks.push({
        type: 'markdown',
        content: mdContent,
        id: `md-${blockId++}`,
        startOffset: lastEnd,
        endOffset: content.length,
      });
    }
  }

  return blocks;
}

// ============ 特殊标签渲染器 ============

/**
 * SVG 安全渲染器
 * 使用 DOMPurify 过滤恶意代码
 */
function SvgBlockRenderer({ content }: { content: string }) {
  const sanitizedSvg = useMemo(() => {
    return DOMPurify.sanitize(content, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['use'],
      ADD_ATTR: ['xlink:href', 'href'],
    });
  }, [content]);

  return <div className="my-4 flex justify-center" dangerouslySetInnerHTML={{ __html: sanitizedSvg }} />;
}

// ============ 类型定义 ============

// 标记数据模型 - 基于 W3C Web Annotation TextQuoteSelector 模式
// 同时保存位置和文本，确保即使内容变化也能可靠定位
export interface TextMark {
  id: string;
  startOffset: number; // 在源 Markdown 中的起始位置
  endOffset: number; // 结束位置
  type: 'highlight' | 'textColor';
  style: {
    backgroundColor?: string;
    color?: string;
  };
  // W3C TextQuoteSelector 字段（可选，向后兼容）
  exact?: string; // 标记的精确文本
  prefix?: string; // 前缀上下文（用于消歧）
  suffix?: string; // 后缀上下文（用于消歧）
}

// 旧版高亮数据格式（仅用于读取兼容，不再写入）
interface LegacyHighlight {
  id: string;
  text: string;
  pureText?: string;
  color: string;
  textColor: string;
}

interface MarkdownWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  highlightsJson?: string;
  onHighlightsChange?: (highlightsJson: string) => void;
  disabled?: boolean;
}

// ============ 常量 ============

const HIGHLIGHT_COLORS = [
  { name: '黄色高亮', color: '#fef08a', textColor: '#713f12', type: 'highlight' as const },
  { name: '绿色高亮', color: '#bbf7d0', textColor: '#14532d', type: 'highlight' as const },
  { name: '蓝色高亮', color: '#bfdbfe', textColor: '#1e3a8a', type: 'highlight' as const },
  { name: '粉色高亮', color: '#fbcfe8', textColor: '#831843', type: 'highlight' as const },
  { name: '橙色高亮', color: '#fed7aa', textColor: '#7c2d12', type: 'highlight' as const },
  { name: '紫色高亮', color: '#ddd6fe', textColor: '#4c1d95', type: 'highlight' as const },
];

const TEXT_COLORS = [
  { name: '红色文字', color: '#dc2626', type: 'textColor' as const },
  { name: '蓝色文字', color: '#2563eb', type: 'textColor' as const },
  { name: '绿色文字', color: '#16a34a', type: 'textColor' as const },
  { name: '紫色文字', color: '#9333ea', type: 'textColor' as const },
  { name: '橙色文字', color: '#ea580c', type: 'textColor' as const },
];

// ============ 工具函数 ============

function LEN(text: string): number {
  if (!text) return 0;
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_~>`-]/g, '')
    .replace(/\s+/g, '').length;
}

function countChineseChars(text: string): number {
  if (!text) return 0;
  return (text.match(/[\u4e00-\u9fa5]/g) || []).length;
}

function countWords(text: string): number {
  if (!text) return 0;
  const plainText = text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_~>`-]/g, '');
  return (plainText.match(/[a-zA-Z]+/g) || []).length;
}

// 解析存储的高亮数据（兼容新旧格式）
function parseHighlightsJson(json: string | undefined, sourceText: string): TextMark[] {
  if (!json) return [];

  try {
    const data = JSON.parse(json);
    if (!Array.isArray(data)) return [];

    return data
      .map((item: TextMark | LegacyHighlight) => {
        // 新格式：直接有 startOffset/endOffset/type/style
        if ('type' in item && 'style' in item && item.style) {
          return {
            id: item.id,
            startOffset: item.startOffset,
            endOffset: item.endOffset,
            type: item.type,
            style: {
              backgroundColor: item.style.backgroundColor,
              color: item.style.color,
            },
          } as TextMark;
        }

        // 旧格式：有 text/color/textColor
        const legacy = item as LegacyHighlight;
        const searchText = legacy.pureText || legacy.text;

        // 如果旧格式中有位置信息，验证后使用
        if (
          'startOffset' in legacy &&
          'endOffset' in legacy &&
          typeof legacy.startOffset === 'number' &&
          typeof legacy.endOffset === 'number'
        ) {
          const textAtPosition = sourceText.slice(legacy.startOffset, legacy.endOffset);
          if (textAtPosition === searchText) {
            return {
              id: legacy.id,
              startOffset: legacy.startOffset,
              endOffset: legacy.endOffset,
              type: 'highlight' as const,
              style: {
                backgroundColor: legacy.color || '#fef08a',
                color: legacy.textColor || '#713f12',
              },
            };
          }
        }

        // 回退：使用 indexOf 查找
        const startOffset = sourceText.indexOf(searchText);
        if (startOffset === -1) return null;

        return {
          id: legacy.id,
          startOffset,
          endOffset: startOffset + searchText.length,
          type: 'highlight' as const,
          style: {
            backgroundColor: legacy.color || '#fef08a',
            color: legacy.textColor || '#713f12',
          },
        };
      })
      .filter((m): m is TextMark => m !== null && m.startOffset !== m.endOffset);
  } catch {
    return [];
  }
}

// 序列化标记数据（直接使用 TextMark 格式）
function serializeMarks(marks: TextMark[]): string {
  return JSON.stringify(marks);
}

// ============ Edit 模式组件 ============

interface EditModeProps {
  value: string;
  onChange: (value: string) => void;
  marks: TextMark[];
  onMarkClick: (mark: TextMark, e: React.MouseEvent) => void;
  onTextSelect: (startOffset: number, endOffset: number, text: string, x: number, y: number) => void;
}

function EditMode({ value, onChange, marks, onMarkClick, onTextSelect }: EditModeProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // 跟踪内部值，用于背景层渲染
  const [internalValue, setInternalValue] = useState(value);
  // 标记是否是外部更新
  const isExternalUpdate = useRef(false);

  // 当外部 value 变化时，同步到内部状态（仅在真正不同时）
  React.useEffect(() => {
    if (value !== internalValue) {
      isExternalUpdate.current = true;
      setInternalValue(value);
      // 同步更新 textarea（如果存在）
      if (textareaRef.current && textareaRef.current.value !== value) {
        textareaRef.current.value = value;
      }
    }
  }, [value]);

  // 处理输入变化 - 不使用受控组件，让 textarea 自己管理光标
  const handleInput = useCallback(
    (e: React.FormEvent<HTMLTextAreaElement>) => {
      const textarea = e.currentTarget;
      let newValue = textarea.value;

      // 检查长度限制
      const result = truncateToLimit(newValue);
      if (result.truncated) {
        newValue = result.value;
        textarea.value = newValue;
        notify.warning(
          `内容已截断：移除了 ${formatCharCount(result.truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`,
        );
      }

      setInternalValue(newValue);
      onChange(newValue);
    },
    [onChange],
  );

  // 处理粘贴事件
  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const pastedText = e.clipboardData.getData('text');
      const textarea = e.currentTarget;
      const { selectionStart, selectionEnd } = textarea;

      const beforeSelection = internalValue.slice(0, selectionStart);
      const afterSelection = internalValue.slice(selectionEnd);
      const newValue = beforeSelection + pastedText + afterSelection;

      if (newValue.length > MAX_CELL_LENGTH) {
        e.preventDefault();
        const availableSpace = MAX_CELL_LENGTH - beforeSelection.length - afterSelection.length;
        const truncatedPaste = pastedText.slice(0, Math.max(0, availableSpace));
        const finalValue = beforeSelection + truncatedPaste + afterSelection;

        textarea.value = finalValue;
        setInternalValue(finalValue);
        onChange(finalValue);

        const truncatedLength = pastedText.length - truncatedPaste.length;
        if (truncatedLength > 0) {
          notify.warning(
            `粘贴内容已截断：移除了 ${formatCharCount(truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`,
          );
        }

        // 恢复光标位置
        requestAnimationFrame(() => {
          textarea.selectionStart = textarea.selectionEnd = beforeSelection.length + truncatedPaste.length;
        });
      }
    },
    [internalValue, onChange],
  );

  // 根据标记生成背景层的片段
  const segments = useMemo(() => {
    if (!internalValue || marks.length === 0) {
      return [{ text: internalValue || '', mark: null }];
    }

    const sortedMarks = [...marks].sort((a, b) => a.startOffset - b.startOffset);
    const result: Array<{ text: string; mark: TextMark | null }> = [];
    let lastEnd = 0;

    for (const mark of sortedMarks) {
      if (mark.startOffset >= internalValue.length) continue;
      if (mark.startOffset < lastEnd) continue;

      if (mark.startOffset > lastEnd) {
        result.push({ text: internalValue.slice(lastEnd, mark.startOffset), mark: null });
      }

      const endOffset = Math.min(mark.endOffset, internalValue.length);
      result.push({ text: internalValue.slice(mark.startOffset, endOffset), mark });
      lastEnd = endOffset;
    }

    if (lastEnd < internalValue.length) {
      result.push({ text: internalValue.slice(lastEnd), mark: null });
    }

    return result;
  }, [internalValue, marks]);

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      if (start !== end && end > start) {
        const selectedText = internalValue.slice(start, end);
        const x = Math.max(8, e.clientX - 100);
        const y = Math.max(8, e.clientY - 50);
        onTextSelect(start, end, selectedText, x, y);
      }
    },
    [internalValue, onTextSelect],
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const cursorPos = textarea.selectionStart;

      // 检查是否点击了标记
      for (const mark of marks) {
        if (cursorPos >= mark.startOffset && cursorPos < mark.endOffset) {
          onMarkClick(mark, e);
          return;
        }
      }
    },
    [marks, onMarkClick],
  );

  return (
    <div ref={containerRef} className="relative flex-1 min-h-0 h-full overflow-hidden bg-gray-50">
      {/* 背景层 - 显示高亮 */}
      <div
        className="absolute inset-0 pointer-events-none font-mono text-sm p-3 whitespace-pre-wrap break-words overflow-auto"
        style={{ lineHeight: '1.5' }}
        aria-hidden="true"
      >
        {segments.map((seg, i) =>
          seg.mark ? (
            <mark
              key={i}
              style={{
                backgroundColor: seg.mark.type === 'highlight' ? seg.mark.style.backgroundColor : 'transparent',
                color: seg.mark.type === 'textColor' ? seg.mark.style.color : 'transparent',
                borderRadius: '2px',
              }}
            >
              {seg.text}
            </mark>
          ) : (
            <span key={i} style={{ color: 'transparent' }}>
              {seg.text}
            </span>
          ),
        )}
      </div>

      {/* Textarea - 使用非受控模式，通过 defaultValue + onInput */}
      <textarea
        ref={textareaRef}
        defaultValue={value}
        onInput={handleInput}
        onPaste={handlePaste}
        onMouseUp={handleMouseUp}
        onClick={handleClick}
        onScroll={(e) => {
          const target = e.target as HTMLTextAreaElement;
          const bgLayer = target.previousElementSibling as HTMLElement;
          if (bgLayer) bgLayer.scrollTop = target.scrollTop;
        }}
        maxLength={MAX_CELL_LENGTH}
        className="relative w-full h-full min-h-[200px] resize-none font-mono text-sm p-3 border-0 focus:outline-none focus:ring-0 bg-transparent"
        style={{ caretColor: 'black', lineHeight: '1.5' }}
        placeholder="Enter markdown content..."
      />

      {/* 长度指示器 - 仅在接近或超出限制时显示 */}
      {getLengthStatus(internalValue) !== 'normal' && (
        <div
          className={`absolute bottom-2 right-2 text-xs px-2 py-1 rounded ${
            getLengthStatus(internalValue) === 'error' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'
          }`}
        >
          {formatCharCount(internalValue.length)} / {formatCharCount(MAX_CELL_LENGTH)}
        </div>
      )}
    </div>
  );
}

// ============ Preview 模式组件 ============

interface PreviewModeProps {
  content: string;
  marks: TextMark[];
  onMarkClick: (mark: TextMark, e: React.MouseEvent) => void;
  onTextSelect: (startOffset: number, endOffset: number, text: string, x: number, y: number) => void;
}

// The Markdown pipeline lives in ./markdown/MarkdownBlockRenderer and loads with the
// first block; until then the block's source text holds its place.
const LoadedMarkdownBlockRenderer = lazy(() =>
  import('./markdown/MarkdownBlockRenderer').then((m) => ({ default: m.MarkdownBlockRenderer })),
);

function MarkdownBlockRenderer(props: MarkdownBlockRendererProps) {
  return (
    <Suspense fallback={<div className="whitespace-pre-wrap text-gray-400">{props.content}</div>}>
      <LoadedMarkdownBlockRenderer {...props} />
    </Suspense>
  );
}

/**
 * PreviewMode - 混合内容预览模式
 * 支持 Markdown + 特殊标签（SVG 等）的混合渲染
 */
function PreviewMode({ content, marks, onMarkClick, onTextSelect }: PreviewModeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // 解析内容为多个块
  const contentBlocks = useMemo(() => parseContentBlocks(content), [content]);

  // 渲染内容块
  const renderedBlocks = useMemo(() => {
    return contentBlocks.map((block) => {
      switch (block.type) {
        case 'svg':
          // SVG 使用独立渲染器
          return <SvgBlockRenderer key={block.id} content={block.content} />;
        case 'markdown':
        default:
          // Markdown 使用标准渲染器
          // 传入原始内容用于提取标记文本进行匹配定位
          return (
            <MarkdownBlockRenderer
              key={block.id}
              content={block.content}
              marks={marks}
              onMarkClick={onMarkClick}
              blockStartOffset={block.startOffset}
              blockEndOffset={block.endOffset}
              originalContent={content}
            />
          );
      }
    });
  }, [contentBlocks, marks, onMarkClick, content]);

  const handleMouseUp = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const selectedText = selection.toString().trim();
    if (!selectedText || selectedText.length > 500) return;

    // 获取选区位置（用于显示工具栏）
    let x = 100;
    let y = 60;
    if (selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      x = Math.max(8, rect.left + rect.width / 2 - 100);
      y = Math.max(8, rect.top - 50);
      if (x + 200 > window.innerWidth) {
        x = window.innerWidth - 210;
      }
    }

    // ============ 基于 DOM 位置的精确定位 ============
    const range = selection.getRangeAt(0);
    const container = containerRef.current;
    if (!container) return;

    // 计算选区在 DOM 纯文本中的精确起始偏移量
    const getDomTextOffset = (): number => {
      let offset = 0;
      const walkNode = (node: globalThis.Node): boolean => {
        if (node === range.startContainer) {
          if (node.nodeType === globalThis.Node.TEXT_NODE) {
            offset += range.startOffset;
          }
          return true;
        }
        if (node.nodeType === globalThis.Node.TEXT_NODE) {
          offset += node.textContent?.length || 0;
        } else if (node.nodeType === globalThis.Node.ELEMENT_NODE) {
          for (const child of Array.from(node.childNodes)) {
            if (walkNode(child)) return true;
          }
        }
        return false;
      };
      walkNode(container);
      return offset;
    };

    const domTextOffset = getDomTextOffset();
    const domFullText = container.textContent || '';

    // ============ 构建源文本的纯文本映射 ============
    const positionMap: number[] = [];
    let plainText = '';
    let i = 0;

    while (i < content.length) {
      const remaining = content.slice(i);

      // 检查链接语法 [text](url)
      const linkMatch = remaining.match(/^\[([^\]]*)\]\([^)]*\)/);
      if (linkMatch) {
        const linkText = linkMatch[1];
        i++;
        for (let j = 0; j < linkText.length; j++) {
          positionMap.push(i + j);
          plainText += linkText[j];
        }
        i += linkMatch[0].length - 1;
        continue;
      }

      // 检查图片语法 ![alt](url) - 完全跳过
      const imgMatch = remaining.match(/^!\[[^\]]*\]\([^)]*\)/);
      if (imgMatch) {
        i += imgMatch[0].length;
        continue;
      }

      // 检查特殊标签（SVG 等）- 完全跳过（渲染为图形，无文本）
      // 使用统一配置 SPECIAL_TAG_CONFIGS，确保与 parseContentBlocks 一致
      let specialTagMatched = false;
      for (const config of SPECIAL_TAG_CONFIGS) {
        const specialMatch = remaining.match(config.skipPattern);
        if (specialMatch) {
          i += specialMatch[0].length;
          specialTagMatched = true;
          break;
        }
      }
      if (specialTagMatched) continue;

      // 检查内容跳过规则（HTML 标签、Markdown 标题等）
      // 使用统一配置 CONTENT_SKIP_RULES，确保与渲染预处理一致
      let contentSkipped = false;
      for (const rule of CONTENT_SKIP_RULES) {
        // 检查上下文条件（如行首）
        if (rule.contextCheck && !rule.contextCheck(content, i)) {
          continue;
        }
        const skipMatch = remaining.match(rule.skipPattern);
        if (skipMatch) {
          i += skipMatch[0].length;
          contentSkipped = true;
          break;
        }
      }
      if (contentSkipped) continue;

      // 检查代码块 ```...``` - 保留内容
      const codeBlockMatch = remaining.match(/^```[^\n]*\n([\s\S]*?)```/);
      if (codeBlockMatch) {
        const codeContent = codeBlockMatch[1];
        const codeStartInSource = i + codeBlockMatch[0].indexOf(codeContent);
        for (let j = 0; j < codeContent.length; j++) {
          positionMap.push(codeStartInSource + j);
          plainText += codeContent[j];
        }
        i += codeBlockMatch[0].length;
        continue;
      }

      // 检查 Markdown 格式语法 (**、__、*、_、~~、`)
      const syntaxMatch = remaining.match(/^(\*\*|__|~~|`|\*|_)/);
      if (syntaxMatch) {
        i += syntaxMatch[0].length;
        continue;
      }

      // 普通字符
      positionMap.push(i);
      plainText += content[i];
      i++;
    }

    // ============ 在源文本中找到所有匹配 ============
    const allMatches: number[] = [];
    let searchStart = 0;
    while (true) {
      const idx = plainText.indexOf(selectedText, searchStart);
      if (idx === -1) break;
      allMatches.push(idx);
      searchStart = idx + 1;
    }

    let startOffset = -1;
    let endOffset = -1;

    if (allMatches.length === 1) {
      // 只有一个匹配，直接使用
      const matchIdx = allMatches[0];
      if (matchIdx < positionMap.length) {
        startOffset = positionMap[matchIdx];
        const plainEndIndex = matchIdx + selectedText.length - 1;
        endOffset = plainEndIndex < positionMap.length ? positionMap[plainEndIndex] + 1 : content.length;
      }
    } else if (allMatches.length > 1) {
      // ============ 多个匹配：使用综合评分策略 ============
      // 策略1: DOM 上下文相似度
      // 策略2: 在 DOM 全文中找到选中文本的第 N 次出现

      // 首先确定用户选中的是 DOM 全文中的第几个匹配
      let domMatchIndex = 0;
      let domSearchStart = 0;
      while (domSearchStart < domTextOffset) {
        const idx = domFullText.indexOf(selectedText, domSearchStart);
        if (idx === -1 || idx >= domTextOffset) break;
        domMatchIndex++;
        domSearchStart = idx + 1;
      }

      // 如果 DOM 中的第 N 个匹配在 plainText 中也存在，优先使用
      if (domMatchIndex < allMatches.length) {
        const matchIdx = allMatches[domMatchIndex];
        if (matchIdx < positionMap.length) {
          startOffset = positionMap[matchIdx];
          const plainEndIndex = matchIdx + selectedText.length - 1;
          endOffset = plainEndIndex < positionMap.length ? positionMap[plainEndIndex] + 1 : content.length;
        }
      }

      // 如果上述方法失败，使用上下文相似度作为备选
      if (startOffset === -1) {
        const CONTEXT_LENGTH = 50;
        const domContextBefore = domFullText.slice(Math.max(0, domTextOffset - CONTEXT_LENGTH), domTextOffset);
        const domContextAfter = domFullText.slice(
          domTextOffset + selectedText.length,
          domTextOffset + selectedText.length + CONTEXT_LENGTH,
        );

        const normalizeText = (s: string) => s.replace(/\s+/g, '').toLowerCase();
        const domBeforeNorm = normalizeText(domContextBefore);
        const domAfterNorm = normalizeText(domContextAfter);

        let bestMatch = allMatches[0];
        let bestScore = -1;

        for (const matchIdx of allMatches) {
          const plainBefore = plainText.slice(Math.max(0, matchIdx - CONTEXT_LENGTH), matchIdx);
          const plainAfterStart = matchIdx + selectedText.length;
          const plainAfter = plainText.slice(plainAfterStart, plainAfterStart + CONTEXT_LENGTH);

          const plainBeforeNorm = normalizeText(plainBefore);
          const plainAfterNorm = normalizeText(plainAfter);

          // 计算 LCS（最长公共子序列）长度作为相似度
          let score = 0;

          // 后向匹配
          const minBeforeLen = Math.min(domBeforeNorm.length, plainBeforeNorm.length);
          for (let j = 0; j < minBeforeLen; j++) {
            if (domBeforeNorm[domBeforeNorm.length - 1 - j] === plainBeforeNorm[plainBeforeNorm.length - 1 - j]) {
              score++;
            } else {
              break;
            }
          }

          // 前向匹配
          const minAfterLen = Math.min(domAfterNorm.length, plainAfterNorm.length);
          for (let j = 0; j < minAfterLen; j++) {
            if (domAfterNorm[j] === plainAfterNorm[j]) {
              score++;
            } else {
              break;
            }
          }

          if (score > bestScore) {
            bestScore = score;
            bestMatch = matchIdx;
          }
        }

        if (bestMatch < positionMap.length) {
          startOffset = positionMap[bestMatch];
          const plainEndIndex = bestMatch + selectedText.length - 1;
          endOffset = plainEndIndex < positionMap.length ? positionMap[plainEndIndex] + 1 : content.length;
        }
      }
    }

    if (startOffset !== -1 && endOffset !== -1) {
      onTextSelect(startOffset, endOffset, selectedText, x, y);
    }
    // 不清除选区，保持蓝色高亮直到用户操作
  }, [content, onTextSelect]);

  return (
    <div
      ref={containerRef}
      className="h-full overflow-auto prose prose-sm max-w-none p-3 bg-white select-text"
      onMouseUp={handleMouseUp}
    >
      {renderedBlocks}
    </div>
  );
}

// ============ 主组件 ============

export function MarkdownWidget({
  fieldName,
  value,
  onChange,
  highlightsJson,
  onHighlightsChange,
  disabled = false,
}: MarkdownWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [showStats, setShowStats] = useState(true);
  const [selectedRange, setSelectedRange] = useState<{
    start: number;
    end: number;
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const [deletePopup, setDeletePopup] = useState<{ visible: boolean; x: number; y: number; mark: TextMark | null }>({
    visible: false,
    x: 0,
    y: 0,
    mark: null,
  });
  const containerRef = useRef<HTMLDivElement>(null);

  // 解析标记数据（兼容新旧格式）
  const marks = useMemo<TextMark[]>(() => {
    return parseHighlightsJson(highlightsJson, value || '');
  }, [highlightsJson, value]);

  const stats = useMemo(
    () => ({
      total: value?.length || 0,
      len: LEN(value),
      chinese: countChineseChars(value),
      words: countWords(value),
    }),
    [value],
  );

  // 保存标记（直接使用 TextMark 格式）
  const saveMarks = useCallback(
    (newMarks: TextMark[]) => {
      onHighlightsChange?.(serializeMarks(newMarks));
    },
    [onHighlightsChange, value],
  );

  // 添加标记 - 采用 W3C TextQuoteSelector 模式，同时保存位置和文本
  const addMark = useCallback(
    (colorOption: (typeof HIGHLIGHT_COLORS)[0] | (typeof TEXT_COLORS)[0]) => {
      if (!selectedRange) return;

      // 提取上下文用于消歧义定位
      const CONTEXT_LEN = 30;
      const prefix = value.slice(Math.max(0, selectedRange.start - CONTEXT_LEN), selectedRange.start);
      const suffix = value.slice(selectedRange.end, Math.min(value.length, selectedRange.end + CONTEXT_LEN));

      const newMark: TextMark = {
        id: `mark-${Date.now()}`,
        startOffset: selectedRange.start,
        endOffset: selectedRange.end,
        type: 'type' in colorOption && colorOption.type === 'textColor' ? 'textColor' : 'highlight',
        style:
          colorOption.type === 'textColor'
            ? { color: colorOption.color }
            : { backgroundColor: colorOption.color, color: colorOption.textColor },
        // W3C TextQuoteSelector 字段
        exact: selectedRange.text,
        prefix: prefix || undefined,
        suffix: suffix || undefined,
      };

      saveMarks([...marks, newMark]);
      setSelectedRange(null);
    },
    [selectedRange, marks, saveMarks, value],
  );

  // 删除标记
  const removeMark = useCallback(
    (id: string) => {
      saveMarks(marks.filter((m) => m.id !== id));
      setDeletePopup({ visible: false, x: 0, y: 0, mark: null });
    },
    [marks, saveMarks],
  );

  // 复制选中文本
  const copySelectedText = useCallback(async () => {
    if (!selectedRange) return;
    try {
      await navigator.clipboard.writeText(selectedRange.text);
      notify.success('已复制到剪贴板');
      setSelectedRange(null);
      window.getSelection()?.removeAllRanges();
    } catch (_err) {
      notify.error('复制失败');
    }
  }, [selectedRange]);

  // 剪切选中文本（仅编辑模式有效）
  const cutSelectedText = useCallback(async () => {
    if (!selectedRange || !isEditing) return;
    try {
      await navigator.clipboard.writeText(selectedRange.text);
      // 从内容中移除选中部分
      const newValue = value.slice(0, selectedRange.start) + value.slice(selectedRange.end);
      onChange(newValue);
      notify.success('已剪切到剪贴板');
      setSelectedRange(null);
      window.getSelection()?.removeAllRanges();
    } catch (_err) {
      notify.error('剪切失败');
    }
  }, [selectedRange, isEditing, value, onChange]);

  // 处理文本选择 - 位置已由子组件计算好
  const handleTextSelect = useCallback((start: number, end: number, text: string, x: number, y: number) => {
    setSelectedRange({ start, end, text, x, y });
  }, []);

  // 处理标记点击
  const handleMarkClick = useCallback((mark: TextMark, e: React.MouseEvent) => {
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    setDeletePopup({
      visible: true,
      x: rect.left + rect.width / 2 - 30,
      y: rect.top - 36,
      mark,
    });
  }, []);

  // 关闭弹窗 - 在 mousedown 时关闭，这样 mouseup 设置的新选区不会被影响
  const closePopupsOnMouseDown = useCallback(() => {
    if (selectedRange) {
      setSelectedRange(null);
      window.getSelection()?.removeAllRanges();
    }
    setDeletePopup((prev) => ({ ...prev, visible: false }));
  }, [selectedRange]);

  const displayContent = useMemo(() => {
    if (!value) return '*No content*';
    return value.split(String.raw`\n`).join('\n');
  }, [value]);

  return (
    <div
      ref={containerRef}
      className="h-full flex flex-col rounded-xl border bg-card text-card-foreground shadow overflow-hidden"
      onMouseDown={closePopupsOnMouseDown}
    >
      {/* Header - 仅字段名，保留拖拽区域 */}
      <div className="flex-shrink-0 px-3 pt-2 pb-1 bg-white">
        <span className="text-xs font-medium text-gray-600 truncate block">{fieldName}</span>
      </div>

      {/* 统计信息行 + 按钮 - 在拖拽区域下方 */}
      <div className="flex-shrink-0 px-3 pb-2 bg-white border-b">
        <div className="flex items-center justify-between gap-2">
          {/* 统计信息 - 只显示有效字数，其他通过 hover 展示 */}
          {showStats ? (
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-green-50 text-green-600 rounded whitespace-nowrap">
                字数: {stats.len}
              </span>
              {marks.length > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-yellow-50 text-yellow-700 rounded whitespace-nowrap">
                  <Highlighter className="h-2.5 w-2.5" />
                  标记: {marks.length}
                </span>
              )}
              {/* 详细统计 hover 提示 */}
              <div className="relative group/stats">
                <Info className="h-3 w-3 text-gray-400 cursor-help" />
                <div className="absolute left-0 top-full mt-1 z-50 hidden group-hover/stats:block">
                  <div className="bg-gray-800 text-white text-[10px] rounded-md px-2 py-1.5 shadow-lg whitespace-nowrap">
                    <div className="flex flex-col gap-0.5">
                      <span>总字符: {stats.total}</span>
                      <span>有效字数: {stats.len}</span>
                      <span>中文字符: {stats.chinese}</span>
                      <span>英文词数: {stats.words}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1" />
          )}

          {/* 按钮区域 - 与统计信息同行 */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* 统计按钮 */}
            <Button
              variant="ghost"
              size="sm"
              className={`h-6 px-2 ${showStats ? 'bg-gray-100' : ''}`}
              onClick={() => setShowStats(!showStats)}
            >
              <Hash className="h-3 w-3" />
            </Button>

            {/* 切换模式 */}
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={() => !disabled && setIsEditing(!isEditing)}
              disabled={disabled && !isEditing}
            >
              {isEditing ? <Eye className="h-3 w-3" /> : <Edit3 className="h-3 w-3" />}
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {isEditing ? (
          <EditMode
            value={value}
            onChange={onChange}
            marks={marks}
            onMarkClick={handleMarkClick}
            onTextSelect={handleTextSelect}
          />
        ) : (
          <PreviewMode
            content={displayContent}
            marks={marks}
            onMarkClick={handleMarkClick}
            onTextSelect={handleTextSelect}
          />
        )}
      </div>

      {/* 划词工具栏 - 选中文本后自动显示在选中文本上方，横向紧凑样式 */}
      {selectedRange &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed z-[99999] flex items-center gap-0.5 bg-white rounded-lg shadow-lg border border-gray-200 px-1.5 py-1 animate-in fade-in zoom-in-95 duration-100"
            style={{
              left: selectedRange.x,
              top: selectedRange.y,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* 复制 */}
            <button
              className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
              onClick={copySelectedText}
              title="复制"
            >
              <Copy className="h-4 w-4" />
            </button>

            {/* 剪切 - 仅编辑模式 */}
            {isEditing && (
              <button
                className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded transition-colors"
                onClick={cutSelectedText}
                title="剪切"
              >
                <Scissors className="h-4 w-4" />
              </button>
            )}

            {/* 分隔线 */}
            <div className="w-px h-5 bg-gray-200 mx-1" />

            {/* 高亮背景色 */}
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.name}
                className="w-6 h-6 rounded hover:scale-110 transition-transform flex items-center justify-center border border-gray-200"
                style={{ backgroundColor: c.color }}
                title={c.name}
                onClick={() => addMark(c)}
              >
                <Highlighter className="h-3 w-3" style={{ color: c.textColor }} />
              </button>
            ))}

            {/* 分隔线 */}
            <div className="w-px h-5 bg-gray-200 mx-1" />

            {/* 文字颜色 */}
            {TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                className="w-6 h-6 rounded hover:bg-gray-100 transition-colors flex items-center justify-center"
                title={c.name}
                onClick={() => addMark(c)}
              >
                <Type className="h-3.5 w-3.5" style={{ color: c.color }} />
              </button>
            ))}

            {/* 分隔线 */}
            <div className="w-px h-5 bg-gray-200 mx-1" />

            {/* 关闭按钮 */}
            <button
              className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded transition-colors"
              onClick={() => {
                setSelectedRange(null);
                window.getSelection()?.removeAllRanges();
              }}
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>,
          document.body,
        )}

      {/* 删除确认浮窗 */}
      {deletePopup.visible &&
        deletePopup.mark &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed z-[99998] px-3 py-1.5 bg-red-500 text-white text-xs rounded-md cursor-pointer hover:bg-red-600 shadow-lg transition-colors"
            style={{ left: deletePopup.x, top: deletePopup.y }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (deletePopup.mark) {
                removeMark(deletePopup.mark.id);
              }
            }}
          >
            删除标记
          </div>,
          document.body,
        )}
    </div>
  );
}

// ============ 只读预览组件（用于分享页等场景）============

interface MarkdownPreviewProps {
  /** Markdown 内容 */
  content: string;
  /** 高亮数据 JSON 字符串 */
  highlightsJson?: string;
  /** 自定义 className */
  className?: string;
}

/**
 * MarkdownPreview - 只读 Markdown 预览组件
 * 用于分享页等不需要编辑功能的场景
 * 支持划词高亮的显示
 */
export function MarkdownPreview({ content, highlightsJson, className = '' }: MarkdownPreviewProps) {
  // 解析标记数据
  const marks = useMemo<TextMark[]>(() => {
    return parseHighlightsJson(highlightsJson, content || '');
  }, [highlightsJson, content]);

  // 空操作函数（只读模式不需要交互）
  const _noop = useCallback(() => {}, []);
  const noopMark = useCallback((_mark: TextMark, _e: React.MouseEvent) => {}, []);
  const noopSelect = useCallback((_start: number, _end: number, _text: string, _x: number, _y: number) => {}, []);

  return (
    <div className={`prose prose-sm max-w-none ${className}`}>
      <PreviewMode content={content} marks={marks} onMarkClick={noopMark} onTextSelect={noopSelect} />
    </div>
  );
}

// 导出解析函数，供外部使用
export { parseHighlightsJson };
