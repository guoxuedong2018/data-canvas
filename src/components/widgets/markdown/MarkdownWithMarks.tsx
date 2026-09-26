'use client';

/**
 * POC: 基于 AST 注入的 Markdown 标记渲染器
 *
 * 核心思路：
 * 1. 使用 remark 解析 Markdown 为 AST
 * 2. AST 节点包含 position 信息（offset）
 * 3. 根据标记的 startOffset/endOffset 在 AST 中注入 mark 节点
 * 4. 渲染为 React 组件
 */

import type { Parent, Root, RootContent, Text } from 'mdast';
import type React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import * as prod from 'react/jsx-runtime';
import rehypeReact from 'rehype-react';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import type { Node } from 'unist';

// 标记数据模型
export interface TextMark {
  id: string;
  startOffset: number; // 在源 Markdown 中的起始位置
  endOffset: number; // 结束位置
  type: 'highlight' | 'color';
  style: {
    backgroundColor?: string;
    color?: string;
  };
}

interface MarkdownWithMarksProps {
  content: string;
  marks: TextMark[];
  onAddMark?: (mark: Omit<TextMark, 'id'>) => void;
  onRemoveMark?: (id: string) => void;
}

// 自定义 mark 节点类型
interface MarkNode extends Node {
  type: 'mark';
  data: {
    hName: 'mark';
    hProperties: {
      'data-mark-id': string;
      style: string;
    };
  };
  children: Node[];
}

// 检查节点是否有 position 信息
function hasPosition(node: Node): node is Node & { position: { start: { offset: number }; end: { offset: number } } } {
  return !!(node.position?.start?.offset !== undefined && node.position?.end?.offset !== undefined);
}

// 检查节点是否是 Parent 类型（有 children）
function isParent(node: Node): node is Parent {
  return 'children' in node && Array.isArray((node as Parent).children);
}

// 检查节点是否是 Text 类型
function isText(node: Node): node is Text {
  return node.type === 'text';
}

/**
 * 创建 remark 插件：在 AST 中注入标记
 */
function remarkInjectMarks(marks: TextMark[]) {
  return (tree: Root) => {
    if (marks.length === 0) return tree;

    // 按 startOffset 排序，从后往前处理避免位置偏移
    const sortedMarks = [...marks].sort((a, b) => b.startOffset - a.startOffset);

    // 递归遍历并处理 AST
    function processNode(node: Node): Node | Node[] {
      // 只处理文本节点
      if (isText(node) && hasPosition(node)) {
        const nodeStart = node.position.start.offset;
        const nodeEnd = node.position.end.offset;
        const nodeText = node.value;

        // 找出与这个文本节点重叠的标记
        const overlappingMarks = sortedMarks.filter((mark) => mark.startOffset < nodeEnd && mark.endOffset > nodeStart);

        if (overlappingMarks.length === 0) {
          return node;
        }

        // 将文本节点按标记位置切分
        const segments: Array<{ text: string; mark: TextMark | null }> = [];
        const currentPos = nodeStart;
        const text = nodeText;

        // 收集所有切分点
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

        // 按切分点创建片段
        for (let i = 0; i < sortedBreakpoints.length - 1; i++) {
          const segStart = sortedBreakpoints[i];
          const segEnd = sortedBreakpoints[i + 1];
          const segText = text.slice(segStart - nodeStart, segEnd - nodeStart);

          // 找到覆盖这个片段的标记（取第一个）
          const coveringMark = overlappingMarks.find(
            (mark) => mark.startOffset <= segStart && mark.endOffset >= segEnd,
          );

          segments.push({ text: segText, mark: coveringMark || null });
        }

        // 生成新节点
        const newNodes: Node[] = segments.map((seg) => {
          if (seg.mark) {
            // 创建 mark 节点
            const markNode: MarkNode = {
              type: 'mark',
              data: {
                hName: 'mark',
                hProperties: {
                  'data-mark-id': seg.mark.id,
                  style: `background-color: ${seg.mark.style.backgroundColor || 'transparent'}; color: ${seg.mark.style.color || 'inherit'}; padding: 1px 2px; border-radius: 2px; cursor: pointer;`,
                },
              },
              children: [{ type: 'text', value: seg.text } as Text],
            };
            return markNode;
          } else {
            return { type: 'text', value: seg.text } as Text;
          }
        });

        return newNodes;
      }

      // 递归处理子节点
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

/**
 * 主组件
 */
export function MarkdownWithMarks({ content, marks, onAddMark, onRemoveMark }: MarkdownWithMarksProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedMarkId, setSelectedMarkId] = useState<string | null>(null);

  // 使用 unified 处理 Markdown
  const renderedContent = useMemo(() => {
    try {
      const processor = unified()
        .use(remarkParse)
        .use(remarkGfm)
        .use(remarkInjectMarks, marks)
        .use(remarkRehype, { allowDangerousHtml: false })
        .use(rehypeReact, {
          Fragment: prod.Fragment,
          jsx: prod.jsx,
          jsxs: prod.jsxs,
          components: {
            // 自定义 mark 组件
            mark: ({ children, ...props }: any) => (
              <mark
                {...props}
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  const markId = props['data-mark-id'];
                  if (markId) {
                    setSelectedMarkId(markId);
                  }
                }}
              >
                {children}
              </mark>
            ),
          },
        });

      const result = processor.processSync(content);
      return result.result;
    } catch (error) {
      console.error('Markdown processing error:', error);
      return <div className="text-red-500">渲染错误</div>;
    }
  }, [content, marks]);

  // 处理划词选择
  const handleMouseUp = useCallback(() => {
    if (!onAddMark || !containerRef.current) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);

    // 计算选区在源文本中的位置
    // 这里需要一个从 DOM 位置映射回源文本 offset 的逻辑
    // 简化版：使用 selection 的文本内容在源文本中查找
    const selectedText = selection.toString();
    if (!selectedText.trim()) return;

    // 在源文本中查找（简化实现，实际可能需要更精确的位置计算）
    const startOffset = content.indexOf(selectedText);
    if (startOffset === -1) return;

    const endOffset = startOffset + selectedText.length;

    console.log('Selection:', { selectedText, startOffset, endOffset });

    // 清除选区
    selection.removeAllRanges();
  }, [content, onAddMark]);

  // 点击删除标记
  const handleMarkClick = useCallback(
    (markId: string) => {
      if (onRemoveMark) {
        onRemoveMark(markId);
      }
    },
    [onRemoveMark],
  );

  return (
    <div className="relative">
      {/* 删除按钮 */}
      {selectedMarkId && (
        <div className="absolute top-0 right-0 z-10">
          <button
            className="px-2 py-1 text-xs bg-red-500 text-white rounded hover:bg-red-600"
            onClick={() => {
              if (onRemoveMark) {
                onRemoveMark(selectedMarkId);
              }
              setSelectedMarkId(null);
            }}
          >
            删除标记
          </button>
        </div>
      )}

      {/* Markdown 渲染区域 */}
      <div
        ref={containerRef}
        className="prose prose-sm max-w-none"
        onMouseUp={handleMouseUp}
        onClick={() => setSelectedMarkId(null)}
      >
        {renderedContent}
      </div>
    </div>
  );
}

/**
 * 测试组件
 */
export function MarkdownWithMarksDemo() {
  const testContent = `# 标题测试

Hello World! This is a **bold text** in markdown.

## 列表测试

- Item 1 with some text
- Item 2 with more text
- Item 3 final item

## 段落测试

This is the first paragraph.
It has multiple lines.

This is the second paragraph with \`inline code\`.`;

  const [marks, setMarks] = useState<TextMark[]>([
    // 测试 1: 简单文本标记
    {
      id: 'mark-1',
      startOffset: 14, // "Hello" 的位置
      endOffset: 25, // "Hello World"
      type: 'highlight',
      style: { backgroundColor: '#fef08a', color: '#713f12' },
    },
    // 测试 2: 加粗文本中的标记
    {
      id: 'mark-2',
      startOffset: 38, // "bold" 的位置
      endOffset: 47, // "bold text"
      type: 'highlight',
      style: { backgroundColor: '#bbf7d0', color: '#14532d' },
    },
    // 测试 3: 列表项中的标记
    {
      id: 'mark-3',
      startOffset: 89, // "Item 1" 的位置
      endOffset: 95,
      type: 'highlight',
      style: { backgroundColor: '#bfdbfe', color: '#1e3a8a' },
    },
    // 测试 4: 跨行标记（关键测试）
    {
      id: 'mark-4',
      startOffset: 176, // "first paragraph" 开始
      endOffset: 220, // 跨越换行
      type: 'highlight',
      style: { backgroundColor: '#fbcfe8', color: '#831843' },
    },
  ]);

  // 显示字符位置的辅助函数
  const renderWithOffsets = (text: string) => {
    return text.split('').map((char, i) => (
      <span key={i} className="hover:bg-yellow-200 cursor-pointer" title={`offset: ${i}`}>
        {char === '\n' ? <span className="text-gray-400">↵{'\n'}</span> : char}
      </span>
    ));
  };

  const addMark = (startOffset: number, endOffset: number, color: string) => {
    const newMark: TextMark = {
      id: `mark-${Date.now()}`,
      startOffset,
      endOffset,
      type: 'highlight',
      style: { backgroundColor: color, color: '#000' },
    };
    setMarks((prev) => [...prev, newMark]);
  };

  return (
    <div className="p-4 space-y-6">
      <h3 className="text-xl font-bold">AST 注入标记 POC 验证</h3>

      {/* 源文本显示 */}
      <div className="p-4 bg-gray-100 rounded">
        <h4 className="text-sm font-semibold mb-2">源文本（悬停查看 offset）:</h4>
        <pre className="text-xs whitespace-pre-wrap font-mono bg-white p-2 rounded border">
          {renderWithOffsets(testContent)}
        </pre>
        <p className="text-xs text-gray-500 mt-2">总长度: {testContent.length} 字符</p>
      </div>

      {/* 当前标记列表 */}
      <div className="p-4 bg-gray-100 rounded">
        <h4 className="text-sm font-semibold mb-2">当前标记:</h4>
        <div className="space-y-1">
          {marks.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-xs">
              <button
                className="text-red-500 hover:text-red-700"
                onClick={() => setMarks((prev) => prev.filter((x) => x.id !== m.id))}
              >
                ✕
              </button>
              <span className="font-mono">
                [{m.startOffset}-{m.endOffset}]
              </span>
              <span
                className="px-2 py-0.5 rounded"
                style={{ backgroundColor: m.style.backgroundColor, color: m.style.color }}
              >
                "{testContent.slice(m.startOffset, m.endOffset).replace(/\n/g, '↵')}"
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 渲染结果 */}
      <div className="p-4 border-2 border-blue-200 rounded bg-white">
        <h4 className="text-sm font-semibold mb-2 text-blue-600">渲染结果:</h4>
        <MarkdownWithMarks
          content={testContent}
          marks={marks}
          onRemoveMark={(id) => setMarks((prev) => prev.filter((m) => m.id !== id))}
        />
      </div>

      {/* 测试说明 */}
      <div className="p-4 bg-blue-50 rounded text-sm">
        <h4 className="font-semibold mb-2">✅ 验证要点:</h4>
        <ul className="list-disc list-inside space-y-1">
          <li>
            <span className="px-1 rounded" style={{ backgroundColor: '#fef08a' }}>
              黄色
            </span>
            : 普通文本 "Hello World"
          </li>
          <li>
            <span className="px-1 rounded" style={{ backgroundColor: '#bbf7d0' }}>
              绿色
            </span>
            : 加粗文本中的 "bold text"
          </li>
          <li>
            <span className="px-1 rounded" style={{ backgroundColor: '#bfdbfe' }}>
              蓝色
            </span>
            : 列表项 "Item 1"
          </li>
          <li>
            <span className="px-1 rounded" style={{ backgroundColor: '#fbcfe8' }}>
              粉色
            </span>
            : 跨行文本（关键测试）
          </li>
        </ul>
      </div>
    </div>
  );
}
