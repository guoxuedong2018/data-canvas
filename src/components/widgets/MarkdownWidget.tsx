'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeReact from 'rehype-react';
import * as prod from 'react/jsx-runtime';
import type { Root, Text, Parent } from 'mdast';
import type { Node } from 'unist';
import { Button } from '@/components/ui/button';
import { Eye, Edit3, Hash, Highlighter, X, Type, Info } from 'lucide-react';
import { 
  MAX_CELL_LENGTH, 
  truncateToLimit, 
  getLengthStatus, 
  formatCharCount 
} from '@/lib/cellLimits';
import { notify } from '@/lib/notify';

// KaTeX 样式（公式渲染）
import 'katex/dist/katex.min.css';
// highlight.js 代码高亮样式（使用 GitHub 风格）
import 'highlight.js/styles/github.css';

// ============ 类型定义 ============

// 新的标记数据模型 - 基于字符位置
export interface TextMark {
  id: string;
  startOffset: number;  // 在源 Markdown 中的起始位置
  endOffset: number;    // 结束位置
  type: 'highlight' | 'textColor';
  style: {
    backgroundColor?: string;
    color?: string;
  };
}

// 兼容旧的高亮数据格式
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
  return text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_~>`-]/g, '')
    .replace(/\s+/g, '').length;
}

function countChineseChars(text: string): number {
  if (!text) return 0;
  return (text.match(/[\u4e00-\u9fa5]/g) || []).length;
}

function countWords(text: string): number {
  if (!text) return 0;
  const plainText = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_~>`-]/g, '');
  return (plainText.match(/[a-zA-Z]+/g) || []).length;
}

// 将旧格式转换为新格式
function convertLegacyHighlights(legacy: LegacyHighlight[], sourceText: string): TextMark[] {
  return legacy.map(hl => {
    const searchText = hl.pureText || hl.text;
    const startOffset = sourceText.indexOf(searchText);
    return {
      id: hl.id,
      startOffset: startOffset >= 0 ? startOffset : 0,
      endOffset: startOffset >= 0 ? startOffset + searchText.length : 0,
      type: 'highlight' as const,
      style: {
        backgroundColor: hl.color,
        color: hl.textColor,
      }
    };
  }).filter(m => m.startOffset !== m.endOffset);
}

// 将新格式转换回旧格式（兼容存储）
function convertToLegacyFormat(marks: TextMark[], sourceText: string): LegacyHighlight[] {
  return marks.map(mark => {
    const text = sourceText.slice(mark.startOffset, mark.endOffset);
    return {
      id: mark.id,
      text: text,
      pureText: text,
      color: mark.style.backgroundColor || '#fef08a',
      textColor: mark.style.color || '#713f12',
    };
  });
}

// ============ AST 处理 ============

function hasPosition(node: Node): node is Node & { position: { start: { offset: number }; end: { offset: number } } } {
  return !!(node.position?.start?.offset !== undefined && node.position?.end?.offset !== undefined);
}

function isParent(node: Node): node is Parent {
  return 'children' in node && Array.isArray((node as Parent).children);
}

function isText(node: Node): node is Text {
  return node.type === 'text';
}

// 创建 remark 插件：在 AST 中注入标记
function remarkInjectMarks(marks: TextMark[]) {
  return (tree: Root) => {
    if (marks.length === 0) return tree;

    function processNode(node: Node): Node | Node[] {
      // 跳过代码块和行内代码，不在其中注入标记
      if (node.type === 'code' || node.type === 'inlineCode') {
        return node;
      }

      if (isText(node) && hasPosition(node)) {
        const nodeStart = node.position.start.offset;
        const nodeEnd = node.position.end.offset;
        const nodeText = node.value;

        const overlappingMarks = marks.filter(mark => 
          mark.startOffset < nodeEnd && mark.endOffset > nodeStart
        );

        if (overlappingMarks.length === 0) return node;

        const breakpoints = new Set<number>();
        breakpoints.add(nodeStart);
        breakpoints.add(nodeEnd);
        
        for (const mark of overlappingMarks) {
          if (mark.startOffset > nodeStart && mark.startOffset < nodeEnd) {
            breakpoints.add(mark.startOffset);
          }
          if (mark.endOffset > nodeStart && mark.endOffset < nodeEnd) {
            breakpoints.add(mark.endOffset);
          }
        }

        const sortedBreakpoints = Array.from(breakpoints).sort((a, b) => a - b);
        const newNodes: Node[] = [];

        for (let i = 0; i < sortedBreakpoints.length - 1; i++) {
          const segStart = sortedBreakpoints[i];
          const segEnd = sortedBreakpoints[i + 1];
          const segText = nodeText.slice(segStart - nodeStart, segEnd - nodeStart);
          
          const coveringMark = overlappingMarks.find(mark =>
            mark.startOffset <= segStart && mark.endOffset >= segEnd
          );

          if (coveringMark) {
            const style = coveringMark.type === 'textColor'
              ? `color: ${coveringMark.style.color}; font-weight: 500;`
              : `background-color: ${coveringMark.style.backgroundColor || 'transparent'}; color: ${coveringMark.style.color || 'inherit'}; padding: 1px 2px; border-radius: 2px; cursor: pointer;`;
            
            newNodes.push({
              type: 'mark',
              data: {
                hName: 'mark',
                hProperties: {
                  'data-mark-id': coveringMark.id,
                  'data-mark-type': coveringMark.type,
                  style
                }
              },
              children: [{ type: 'text', value: segText }]
            } as any);
          } else {
            newNodes.push({ type: 'text', value: segText } as Text);
          }
        }

        return newNodes;
      }

      if (isParent(node)) {
        const newChildren: Node[] = [];
        for (const child of node.children) {
          const processed = processNode(child);
          if (Array.isArray(processed)) {
            newChildren.push(...processed);
          } else {
            newChildren.push(processed);
          }
        }
        return { ...node, children: newChildren } as Node;
      }

      return node;
    }

    return processNode(tree) as Root;
  };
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
  const handleInput = useCallback((e: React.FormEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    let newValue = textarea.value;
    
    // 检查长度限制
    const result = truncateToLimit(newValue);
    if (result.truncated) {
      newValue = result.value;
      textarea.value = newValue;
      notify.warning(`内容已截断：移除了 ${formatCharCount(result.truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`);
    }
    
    setInternalValue(newValue);
    onChange(newValue);
  }, [onChange]);

  // 处理粘贴事件
  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
        notify.warning(`粘贴内容已截断：移除了 ${formatCharCount(truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`);
      }
      
      // 恢复光标位置
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = beforeSelection.length + truncatedPaste.length;
      });
    }
  }, [internalValue, onChange]);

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

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (start !== end && end > start) {
      const selectedText = internalValue.slice(start, end);
      const x = Math.max(8, e.clientX - 100);
      const y = Math.max(8, e.clientY - 130);
      onTextSelect(start, end, selectedText, x, y);
    }
  }, [internalValue, onTextSelect]);

  const handleClick = useCallback((e: React.MouseEvent) => {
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
  }, [marks, onMarkClick]);

  return (
    <div ref={containerRef} className="relative flex-1 min-h-0 h-full overflow-hidden">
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
                borderRadius: '2px'
              }}
            >
              {seg.text}
            </mark>
          ) : (
            <span key={i} style={{ color: 'transparent' }}>{seg.text}</span>
          )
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
        <div className={`absolute bottom-2 right-2 text-xs px-2 py-1 rounded ${
          getLengthStatus(internalValue) === 'error' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'
        }`}>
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

function PreviewMode({ content, marks, onMarkClick, onTextSelect }: PreviewModeProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const renderedContent = useMemo(() => {
    try {
      // ============ URL 安全转换（对标 react-markdown defaultUrlTransform）============
      const safeProtocols = ['http', 'https', 'mailto', 'tel', 'irc', 'ircs', 'xmpp'];
      const urlTransform = (url: string | undefined): string | undefined => {
        if (!url) return url;
        try {
          const parsed = new URL(url, 'http://localhost');
          const protocol = parsed.protocol.slice(0, -1).toLowerCase();
          if (safeProtocols.includes(protocol) || url.startsWith('/') || url.startsWith('#')) {
            return url;
          }
          return undefined;
        } catch {
          if (url.startsWith('/') || url.startsWith('#') || url.startsWith('./') || url.startsWith('../')) {
            return url;
          }
          return undefined;
        }
      };

      // ============ 自定义组件（对标 react-markdown components）============
      
      // 链接组件
      const CustomLink = ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
        const safeHref = urlTransform(href);
        // 检查是否是脚注引用
        const isFootnoteRef = props['data-footnote-ref' as keyof typeof props];
        const isFootnoteBackref = (props.className || '').includes('data-footnote-backref');
        
        if (isFootnoteRef || isFootnoteBackref) {
          return (
            <a
              href={safeHref}
              className="text-blue-600 hover:text-blue-800 text-xs align-super"
              {...props}
            >
              {children}
            </a>
          );
        }
        
        return (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              const selection = window.getSelection();
              if (selection && !selection.isCollapsed) {
                e.preventDefault();
                return;
              }
              e.preventDefault();
              if (safeHref) {
                window.open(safeHref, '_blank', 'noopener,noreferrer');
              }
            }}
            className="text-blue-600 hover:text-blue-800 hover:underline"
            {...props}
          >
            {children}
          </a>
        );
      };

      // 图片组件
      const CustomImg = ({ src, alt, title, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) => {
        const safeSrc = urlTransform(src);
        return (
          <span className="block my-4">
            <img
              src={safeSrc}
              alt={alt || ''}
              title={title}
              className="max-w-full h-auto rounded"
              loading="lazy"
              {...props}
            />
            {title && (
              <span className="block text-center text-sm text-gray-500 mt-2">{title}</span>
            )}
          </span>
        );
      };

      // 换行组件 - 处理 Markdown 中的硬换行
      const CustomBr = (props: React.HTMLAttributes<HTMLBRElement>) => (
        <br {...props} />
      );

      // 行内代码
      const CustomCode = ({ children, className, ...props }: React.HTMLAttributes<HTMLElement>) => {
        if (className) {
          // 代码块内的 code - 透明背景，样式由 pre 承载
          return (
            <code 
              className={className} 
              style={{ background: 'transparent', padding: 0 }}
              {...props}
            >
              {children}
            </code>
          );
        }
        // 行内代码
        return (
          <code
            className="before:content-none after:content-none bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono text-pink-600"
            {...props}
          >
            {children}
          </code>
        );
      };

      // 代码块容器 - 参考 react-markdown 的 .markdown-body pre 样式
      const CustomPre = ({ children, ...props }: React.HTMLAttributes<HTMLPreElement>) => {
        // 从子元素的 className 中提取语言
        let language: string | null = null;
        if (React.isValidElement(children)) {
          const codeElement = children as React.ReactElement<{ className?: string }>;
          const className = codeElement.props.className || '';
          const match = /language-(\w+)/.exec(className);
          language = match ? match[1] : null;
        }
        
        return (
          <pre 
            className="relative my-4 p-4 overflow-auto text-sm leading-relaxed rounded-md"
            style={{ 
              backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
              fontFamily: 'var(--fontStack-monospace, ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace)'
            }}
            {...props}
          >
            {language && (
              <span className="absolute top-2 right-2 text-xs text-gray-500 pointer-events-none select-none">
                {language}
              </span>
            )}
            {children}
          </pre>
        );
      };

      // 块引用
      const CustomBlockquote = ({ children, ...props }: React.HTMLAttributes<HTMLQuoteElement>) => (
        <blockquote 
          className="border-l-4 border-gray-300 pl-4 py-2 my-4 text-gray-600 italic bg-gray-50 rounded-r"
          {...props}
        >
          {children}
        </blockquote>
      );

      // 标题组件
      const headingSizes: Record<number, string> = {
        1: 'text-2xl font-bold mt-6 mb-4 pb-2 border-b border-gray-200',
        2: 'text-xl font-bold mt-5 mb-3 pb-1 border-b border-gray-100',
        3: 'text-lg font-semibold mt-4 mb-2',
        4: 'text-base font-semibold mt-3 mb-2',
        5: 'text-sm font-semibold mt-2 mb-1',
        6: 'text-sm font-medium mt-2 mb-1 text-gray-600',
      };
      
      const CustomH1 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h1 className={headingSizes[1]} {...props}>{children}</h1>
      );
      const CustomH2 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h2 className={headingSizes[2]} {...props}>{children}</h2>
      );
      const CustomH3 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h3 className={headingSizes[3]} {...props}>{children}</h3>
      );
      const CustomH4 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h4 className={headingSizes[4]} {...props}>{children}</h4>
      );
      const CustomH5 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h5 className={headingSizes[5]} {...props}>{children}</h5>
      );
      const CustomH6 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h6 className={headingSizes[6]} {...props}>{children}</h6>
      );

      // 段落 - 在列表项内时移除边距，保持块级显示
      const CustomP = ({ children, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
        <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props}>{children}</p>
      );

      // 有序列表 - 支持 start 属性
      const CustomOl = ({ children, start, ...props }: React.OlHTMLAttributes<HTMLOListElement>) => (
        <ol 
          className="list-decimal pl-6 my-3 space-y-1 [&_ol]:list-[lower-alpha] [&_ol_ol]:list-[lower-roman]" 
          start={start}
          {...props}
        >
          {children}
        </ol>
      );

      // 无序列表 - 嵌套时使用不同标记
      const CustomUl = ({ children, className, ...props }: React.HTMLAttributes<HTMLUListElement>) => {
        const isTaskList = className?.includes('contains-task-list');
        return (
          <ul 
            className={`my-3 space-y-1 ${isTaskList ? 'list-none pl-0' : 'list-disc pl-6 [&_ul]:list-circle [&_ul_ul]:list-square'}`}
            {...props}
          >
            {children}
          </ul>
        );
      };

      // 列表项
      const CustomLi = ({ children, className, ...props }: React.LiHTMLAttributes<HTMLLIElement>) => {
        const isTaskItem = className?.includes('task-list-item');
        return (
          <li 
            className={`leading-relaxed [&>p]:my-1 ${isTaskItem ? 'flex items-start gap-2 list-none' : ''}`}
            {...props}
          >
            {children}
          </li>
        );
      };

      // 复选框（任务列表）
      const CustomInput = ({ type, checked, disabled, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => {
        if (type === 'checkbox') {
          return (
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              readOnly
              {...props}
            />
          );
        }
        return <input type={type} {...props} />;
      };

      // 分隔线
      const CustomHr = (props: React.HTMLAttributes<HTMLHRElement>) => (
        <hr className="my-8 border-0 h-px bg-gradient-to-r from-transparent via-gray-300 to-transparent" {...props} />
      );

      // 强调
      const CustomStrong = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <strong className="font-semibold text-gray-900" {...props}>{children}</strong>
      );

      // 斜体
      const CustomEm = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <em className="italic" {...props}>{children}</em>
      );

      // 删除线 (GFM)
      const CustomDel = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <del className="line-through text-gray-500" {...props}>{children}</del>
      );

      // 上标 (用于脚注)
      const CustomSup = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <sup className="text-xs" {...props}>{children}</sup>
      );

      // 脚注区域
      const CustomSection = ({ children, className, ...props }: React.HTMLAttributes<HTMLElement>) => {
        const isFootnotes = (props as Record<string, unknown>)['data-footnotes'];
        if (isFootnotes) {
          return (
            <section 
              className="mt-8 pt-4 border-t border-gray-200 text-sm text-gray-600"
              {...props}
            >
              <h2 className="sr-only">脚注</h2>
              {children}
            </section>
          );
        }
        return <section className={className} {...props}>{children}</section>;
      };

      // 表格组件
      const CustomTable = ({ children, ...props }: React.TableHTMLAttributes<HTMLTableElement>) => (
        <div className="overflow-x-auto my-4 rounded-lg border border-gray-200 shadow-sm">
          <table className="min-w-full divide-y divide-gray-200" {...props}>
            {children}
          </table>
        </div>
      );

      const CustomThead = ({ children, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
        <thead className="bg-gray-50" {...props}>{children}</thead>
      );

      const CustomTbody = ({ children, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
        <tbody className="bg-white divide-y divide-gray-100" {...props}>{children}</tbody>
      );

      const CustomTr = ({ children, ...props }: React.HTMLAttributes<HTMLTableRowElement>) => (
        <tr className="hover:bg-gray-50 transition-colors" {...props}>{children}</tr>
      );

      const CustomTh = ({ children, style, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
        <th 
          className="px-4 py-3 text-xs font-semibold text-gray-600 uppercase tracking-wider bg-gray-50"
          style={{ textAlign: style?.textAlign || 'left', ...style }}
          {...props}
        >
          {children}
        </th>
      );

      const CustomTd = ({ children, style, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
        <td 
          className="px-4 py-3 text-sm text-gray-700"
          style={{ textAlign: style?.textAlign || 'left', ...style }}
          {...props}
        >
          {children}
        </td>
      );

      // ============ 处理器配置 ============
      const processor = unified()
        .use(remarkParse)
        .use(remarkGfm)  // GFM 扩展：表格、任务列表、删除线、自动链接、脚注等
        .use(remarkMath)  // 数学公式解析
        .use(remarkInjectMarks, marks)
        .use(remarkRehype, { allowDangerousHtml: false })
        .use(rehypeKatex)  // KaTeX 公式渲染
        .use(rehypeHighlight, { detect: true, ignoreMissing: true })  // 代码高亮
        .use(rehypeReact, {
          Fragment: prod.Fragment,
          jsx: prod.jsx,
          jsxs: prod.jsxs,
          components: {
            // 链接和媒体
            a: CustomLink,
            img: CustomImg,
            // 代码
            code: CustomCode,
            pre: CustomPre,
            // 文本格式
            p: CustomP,
            strong: CustomStrong,
            em: CustomEm,
            del: CustomDel,
            br: CustomBr,
            sup: CustomSup,
            // 标题
            h1: CustomH1,
            h2: CustomH2,
            h3: CustomH3,
            h4: CustomH4,
            h5: CustomH5,
            h6: CustomH6,
            // 列表
            ol: CustomOl,
            ul: CustomUl,
            li: CustomLi,
            input: CustomInput,
            // 其他块级元素
            blockquote: CustomBlockquote,
            hr: CustomHr,
            section: CustomSection,
            // 表格
            table: CustomTable,
            thead: CustomThead,
            tbody: CustomTbody,
            tr: CustomTr,
            th: CustomTh,
            td: CustomTd,
          },
        });

      // ============ 内容预处理 ============
      // 标准化反引号
      let normalizedContent = content
        .replace(/｀/g, '`')  // 全角反引号
        .replace(/ˋ/g, '`')  // 修饰符号
        .replace(/ʻ/g, '`'); // 修饰字母
      
      // 修复单行代码块
      normalizedContent = normalizedContent.replace(
        /```\s*([^`]+?)\s*```/g,
        (match, codeContent) => {
          if (codeContent.includes('\n')) return match;
          return '```\n' + codeContent.trim() + '\n```';
        }
      );

      // 修复表格空行问题
      normalizedContent = normalizedContent.replace(
        /^(\s*\|[^|\n]+(?:\|[^|\n]+)*\|[ \t]*)(\n[ \t]*\n+)([ \t]*\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|[ \t]*)$/gm,
        '$1\n$3'
      );
      normalizedContent = normalizedContent.replace(
        /^([ \t]*\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|[ \t]*)(\n[ \t]*\n+)([ \t]*\|)/gm,
        '$1\n$3'
      );
      
      const result = processor.processSync(normalizedContent);
      return result.result;
    } catch (error) {
      console.error('Markdown processing error:', error);
      return <div className="text-red-500">渲染错误</div>;
    }
  }, [content, marks]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'MARK' && target.dataset.markId) {
      const mark = marks.find(m => m.id === target.dataset.markId);
      if (mark) {
        e.stopPropagation();
        onMarkClick(mark, e);
      }
    }
  }, [marks, onMarkClick]);

  const handleMouseUp = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const selectedText = selection.toString().trim();
    if (!selectedText || selectedText.length > 500) return;

    // 先获取选区位置
    let x = 100, y = 60;
    if (selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      x = Math.max(8, rect.left + rect.width / 2 - 100);
      y = Math.max(8, rect.top - 130);
      if (x + 200 > window.innerWidth) {
        x = window.innerWidth - 210;
      }
    }

    // 在源文本中查找选中文本的位置
    // 需要处理 Markdown 语法：渲染后的文本不包含 **、*、`、~~ 等语法标记
    let startOffset = -1;
    let endOffset = -1;

    // 方法1：直接匹配
    const directIndex = content.indexOf(selectedText);
    if (directIndex !== -1) {
      startOffset = directIndex;
      endOffset = directIndex + selectedText.length;
    } else {
      // 方法2：构建纯文本到源文本的位置映射
      // 移除 Markdown 语法后进行匹配
      // 构建映射：纯文本位置 -> 源文本位置
      const positionMap: number[] = [];
      let plainText = '';
      let i = 0;
      
      while (i < content.length) {
        const remaining = content.slice(i);
        
        // 检查链接语法 [text](url)
        const linkMatch = remaining.match(/^\[([^\]]*)\]\([^)]*\)/);
        if (linkMatch) {
          // 保留链接文本，跳过 [ 和 ](url)
          const linkText = linkMatch[1];
          i++; // 跳过 [
          // 记录链接文本的每个字符
          for (let j = 0; j < linkText.length; j++) {
            positionMap.push(i + j);
            plainText += linkText[j];
          }
          i += linkMatch[0].length - 1; // 跳过整个链接语法
          continue;
        }
        
        // 检查图片语法 ![alt](url) - 完全跳过
        const imgMatch = remaining.match(/^!\[[^\]]*\]\([^)]*\)/);
        if (imgMatch) {
          i += imgMatch[0].length;
          continue;
        }
        
        // 检查 Markdown 格式语法 (**、__、*、_、~~、`)
        const syntaxMatch = remaining.match(/^(\*\*|__|~~|`|\*|_)/);
        if (syntaxMatch) {
          // 跳过语法标记
          i += syntaxMatch[0].length;
          continue;
        }
        
        // 普通字符，记录映射
        positionMap.push(i);
        plainText += content[i];
        i++;
      }
      
      // 在纯文本中查找
      const normalizedSelected = selectedText.replace(/\s+/g, ' ');
      const normalizedPlain = plainText.replace(/\s+/g, ' ');
      
      let plainIndex = plainText.indexOf(selectedText);
      if (plainIndex === -1) {
        plainIndex = normalizedPlain.indexOf(normalizedSelected);
      }
      
      if (plainIndex !== -1 && plainIndex < positionMap.length) {
        startOffset = positionMap[plainIndex];
        // 计算结束位置：需要找到纯文本结束位置对应的源文本位置
        const plainEndIndex = plainIndex + selectedText.length - 1;
        if (plainEndIndex < positionMap.length) {
          endOffset = positionMap[plainEndIndex] + 1;
        } else {
          endOffset = content.length;
        }
      }
    }

    if (startOffset !== -1 && endOffset !== -1) {
      onTextSelect(startOffset, endOffset, selectedText, x, y);
    }

    selection.removeAllRanges();
  }, [content, onTextSelect]);

  return (
    <div
      ref={containerRef}
      className="h-full overflow-auto prose prose-sm max-w-none p-3 bg-white select-text"
      onClick={handleClick}
      onMouseUp={handleMouseUp}
    >
      {renderedContent}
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
  const [selectedRange, setSelectedRange] = useState<{ start: number; end: number; text: string; x: number; y: number } | null>(null);
  const [deletePopup, setDeletePopup] = useState<{ visible: boolean; x: number; y: number; mark: TextMark | null }>({
    visible: false, x: 0, y: 0, mark: null
  });
  const containerRef = useRef<HTMLDivElement>(null);

  // 解析标记数据（兼容新旧格式）
  const marks = useMemo<TextMark[]>(() => {
    if (!highlightsJson) return [];
    try {
      const parsed = JSON.parse(highlightsJson);
      if (!Array.isArray(parsed)) return [];
      
      // 检查是否是新格式（有 startOffset）
      if (parsed.length > 0 && 'startOffset' in parsed[0]) {
        return parsed as TextMark[];
      }
      
      // 旧格式转换
      return convertLegacyHighlights(parsed as LegacyHighlight[], value || '');
    } catch {
      return [];
    }
  }, [highlightsJson, value]);

  const stats = useMemo(() => ({
    total: value?.length || 0,
    len: LEN(value),
    chinese: countChineseChars(value),
    words: countWords(value),
  }), [value]);

  // 保存标记
  const saveMarks = useCallback((newMarks: TextMark[]) => {
    // 转换为旧格式存储（保持向后兼容）
    const legacy = convertToLegacyFormat(newMarks, value || '');
    onHighlightsChange?.(JSON.stringify(legacy));
  }, [onHighlightsChange, value]);

  // 添加标记
  const addMark = useCallback((colorOption: typeof HIGHLIGHT_COLORS[0] | typeof TEXT_COLORS[0]) => {
    if (!selectedRange) return;

    const newMark: TextMark = {
      id: `mark-${Date.now()}`,
      startOffset: selectedRange.start,
      endOffset: selectedRange.end,
      type: 'type' in colorOption && colorOption.type === 'textColor' ? 'textColor' : 'highlight',
      style: colorOption.type === 'textColor'
        ? { color: colorOption.color }
        : { backgroundColor: colorOption.color, color: colorOption.textColor }
    };

    saveMarks([...marks, newMark]);
    setSelectedRange(null);
  }, [selectedRange, marks, saveMarks]);

  // 删除标记
  const removeMark = useCallback((id: string) => {
    saveMarks(marks.filter(m => m.id !== id));
    setDeletePopup({ visible: false, x: 0, y: 0, mark: null });
  }, [marks, saveMarks]);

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
      mark
    });
  }, []);

  // 关闭弹窗 - 在 mousedown 时关闭，这样 mouseup 设置的新选区不会被影响
  const closePopupsOnMouseDown = useCallback(() => {
    setSelectedRange(null);
    setDeletePopup(prev => ({ ...prev, visible: false }));
  }, []);

  const displayContent = useMemo(() => {
    if (!value) return '*No content*';
    return value.split(String.raw`\n`).join('\n');
  }, [value]);

  return (
    <div ref={containerRef} className="h-full flex flex-col" onMouseDown={closePopupsOnMouseDown}>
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

      {/* 颜色选择浮窗 - 选中文本后自动显示在选中文本上方 */}
      {selectedRange && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed z-[99999] bg-white rounded-lg shadow-2xl border border-gray-200 p-3 animate-in fade-in zoom-in-95 duration-150"
          style={{
            left: selectedRange.x,
            top: selectedRange.y,
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-xs font-medium text-gray-500 mb-2 flex items-center gap-1">
            <Highlighter className="h-3 w-3" />
            高亮背景
          </div>
          <div className="flex gap-1.5 mb-3">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.name}
                className="w-7 h-7 rounded-md border-2 border-transparent hover:border-gray-400 hover:scale-110 transition-all shadow-sm"
                style={{ backgroundColor: c.color }}
                title={c.name}
                onClick={() => addMark(c)}
              />
            ))}
          </div>
          <div className="text-xs font-medium text-gray-500 mb-2 flex items-center gap-1">
            <Type className="h-3 w-3" />
            文字颜色
          </div>
          <div className="flex gap-1.5">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                className="w-7 h-7 rounded-md border-2 border-transparent hover:border-gray-400 hover:scale-110 transition-all flex items-center justify-center bg-gray-50"
                style={{ color: c.color }}
                title={c.name}
                onClick={() => addMark(c)}
              >
                <Type className="h-4 w-4" />
              </button>
            ))}
          </div>
          <button
            className="absolute top-1.5 right-1.5 p-1 hover:bg-gray-100 rounded-full transition-colors"
            onClick={() => setSelectedRange(null)}
          >
            <X className="h-3.5 w-3.5 text-gray-400" />
          </button>
        </div>,
        document.body
      )}

      {/* 删除确认浮窗 */}
      {deletePopup.visible && deletePopup.mark && typeof document !== 'undefined' && createPortal(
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
        document.body
      )}
    </div>
  );
}
