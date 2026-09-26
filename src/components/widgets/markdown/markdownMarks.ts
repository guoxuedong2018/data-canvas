// Mark positioning for Markdown blocks, shared by MarkdownWidget (selection offsets) and
// MarkdownBlockRenderer (rendering). Types only, so importing it pulls in no Markdown
// pipeline.
import type { Parent, Root, Text } from 'mdast';
import type { Node } from 'unist';
import type { TextMark } from '../MarkdownWidget';

/**
 * 内容跳过规则（统一定义，用于渲染预处理和 positionMap 构建）
 *
 * 规则：渲染时移除 = positionMap 时跳过，确保划词定位一致
 *
 * 每个规则包含：
 * - name: 规则名称（调试用）
 * - removePattern: 渲染预处理时的移除正则（全局）
 * - skipPattern: positionMap 构建时的跳过正则（非全局，从头匹配）
 * - contextCheck: 可选的上下文检查函数（如行首检查）
 */
export const CONTENT_SKIP_RULES: Array<{
  name: string;
  removePattern: RegExp;
  skipPattern: RegExp;
  contextCheck?: (content: string, index: number) => boolean;
}> = [
  {
    name: 'html-open-tag',
    // 移除开始标签 <tag ...> 或自闭合 <tag ... />（后面可选换行）
    removePattern: /<[a-zA-Z][a-zA-Z0-9_-]*(?:\s+[^>]*)?\/?>\n?/g,
    skipPattern: /^<[a-zA-Z][a-zA-Z0-9_-]*(?:\s+[^>]*)?\/?>\n?/,
  },
  {
    name: 'html-close-tag',
    // 移除结束标签 </tag>（后面可选换行）
    removePattern: /<\/[a-zA-Z][a-zA-Z0-9_-]*>\n?/g,
    skipPattern: /^<\/[a-zA-Z][a-zA-Z0-9_-]*>\n?/,
  },
  {
    name: 'markdown-heading',
    // Markdown 标题语法 # ## ### 等（仅行首）
    removePattern: /^#{1,6}\s+/gm, // 多行模式，每行行首
    skipPattern: /^#{1,6}\s+/,
    contextCheck: (content, i) => i === 0 || content[i - 1] === '\n',
  },
];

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
export function remarkInjectMarks(marks: TextMark[]) {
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

        const overlappingMarks = marks.filter((mark) => mark.startOffset < nodeEnd && mark.endOffset > nodeStart);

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

          const coveringMark = overlappingMarks.find(
            (mark) => mark.startOffset <= segStart && mark.endOffset >= segEnd,
          );

          if (coveringMark && coveringMark.style) {
            const markStyle = coveringMark.style;
            const style =
              coveringMark.type === 'textColor'
                ? `color: ${markStyle.color || '#dc2626'}; font-weight: 500;`
                : `background-color: ${markStyle.backgroundColor || '#fef08a'}; color: ${markStyle.color || '#713f12'}; padding: 1px 2px; border-radius: 2px; cursor: pointer;`;

            newNodes.push({
              type: 'mark',
              data: {
                hName: 'mark',
                hProperties: {
                  'data-mark-id': coveringMark.id,
                  'data-mark-type': coveringMark.type,
                  style,
                },
              },
              children: [{ type: 'text', value: segText }],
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

/**
 * 基于 W3C TextQuoteSelector 模式，把整段内容上的标记定位到一个 block 的预处理后文本里
 * （优先用保存的上下文做文本匹配，其次按相对位置）。
 */
export function locateBlockMarks(
  marks: TextMark[],
  blockStartOffset: number,
  blockEndOffset: number,
  originalContent: string,
  normalizedContent: string,
): TextMark[] {
  // 筛选与当前 block 有交集的 marks
  const blockMarks = marks.filter((mark) => {
    return mark.startOffset < blockEndOffset && mark.endOffset > blockStartOffset;
  });

  if (blockMarks.length === 0) return [];

  // 辅助函数：清理文本（移除会被预处理删除的内容）
  const cleanText = (text: string): string => {
    let cleaned = text;
    for (const rule of CONTENT_SKIP_RULES) {
      cleaned = cleaned.replace(rule.removePattern, '');
    }
    return cleaned;
  };

  const result: TextMark[] = [];

  for (const mark of blockMarks) {
    // 优先使用保存的 exact 文本，否则从原始内容提取
    const markText = mark.exact || originalContent.slice(mark.startOffset, mark.endOffset);
    const cleanedMarkText = cleanText(markText);

    if (!cleanedMarkText) continue; // 标记内容完全被删除

    // 优先使用保存的上下文，否则从原始内容提取
    const CONTEXT_LEN = 30;
    const beforeContext =
      mark.prefix !== undefined
        ? mark.prefix
        : originalContent.slice(Math.max(0, mark.startOffset - CONTEXT_LEN), mark.startOffset);
    const afterContext =
      mark.suffix !== undefined
        ? mark.suffix
        : originalContent.slice(mark.endOffset, Math.min(originalContent.length, mark.endOffset + CONTEXT_LEN));

    const cleanedBefore = cleanText(beforeContext);
    const cleanedAfter = cleanText(afterContext);

    // 尝试用上下文精确定位
    let foundIdx = -1;

    // 策略1：完整上下文匹配（最可靠）
    if (cleanedBefore.length > 0 && cleanedAfter.length > 0) {
      const fullPattern = cleanedBefore + cleanedMarkText + cleanedAfter;
      const fullIdx = normalizedContent.indexOf(fullPattern);
      if (fullIdx !== -1) {
        foundIdx = fullIdx + cleanedBefore.length;
      }
    }

    // 策略2：只用前上下文
    if (foundIdx === -1 && cleanedBefore.length > 0) {
      const beforePattern = cleanedBefore + cleanedMarkText;
      const beforeIdx = normalizedContent.indexOf(beforePattern);
      if (beforeIdx !== -1) {
        foundIdx = beforeIdx + cleanedBefore.length;
      }
    }

    // 策略3：只用后上下文
    if (foundIdx === -1 && cleanedAfter.length > 0) {
      const afterPattern = cleanedMarkText + cleanedAfter;
      const afterIdx = normalizedContent.indexOf(afterPattern);
      if (afterIdx !== -1) {
        foundIdx = afterIdx;
      }
    }

    // 策略4：无上下文，用相对位置选择最佳匹配
    if (foundIdx === -1) {
      const allMatches: number[] = [];
      let searchStart = 0;
      while (true) {
        const idx = normalizedContent.indexOf(cleanedMarkText, searchStart);
        if (idx === -1) break;
        allMatches.push(idx);
        searchStart = idx + 1;
      }

      if (allMatches.length === 1) {
        foundIdx = allMatches[0];
      } else if (allMatches.length > 1) {
        // 用相对位置比例选择最接近的
        const markRelativePos = (mark.startOffset - blockStartOffset) / (blockEndOffset - blockStartOffset);
        let minDiff = Number.POSITIVE_INFINITY;
        for (const matchIdx of allMatches) {
          const matchRelativePos = matchIdx / normalizedContent.length;
          const diff = Math.abs(matchRelativePos - markRelativePos);
          if (diff < minDiff) {
            minDiff = diff;
            foundIdx = matchIdx;
          }
        }
      }
    }

    if (foundIdx === -1) continue; // 未找到匹配

    result.push({
      ...mark,
      startOffset: foundIdx,
      endOffset: foundIdx + cleanedMarkText.length,
    });
  }

  return result;
}
