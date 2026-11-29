'use client';

// The Markdown pipeline of MarkdownWidget: unified with remark and rehype, KaTeX and
// highlight.js. MarkdownWidget loads this module when it first renders a Markdown
// block, so the Review view and the share page do not download it up front.
import { Check, Copy } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import * as prod from 'react/jsx-runtime';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import rehypeReact from 'rehype-react';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import type { TextMark } from '../MarkdownWidget';
import { CONTENT_SKIP_RULES, locateBlockMarks, remarkInjectMarks } from './markdownMarks';

// KaTeX 样式（公式渲染）
import 'katex/dist/katex.min.css';
// highlight.js 代码高亮样式（使用 GitHub 风格）
import 'highlight.js/styles/github.css';

/**
 * Markdown 渲染器（纯 Markdown 内容）
 * 与特殊标签渲染完全解耦
 */
export interface MarkdownBlockRendererProps {
  content: string;
  marks: TextMark[];
  onMarkClick: (mark: TextMark, e: React.MouseEvent) => void;
  /** block 在原始内容中的起始位置 */
  blockStartOffset: number;
  /** block 在原始内容中的结束位置 */
  blockEndOffset: number;
  /** 完整的原始内容（用于提取标记文本） */
  originalContent: string;
}

export function MarkdownBlockRenderer({
  content,
  marks,
  onMarkClick,
  blockStartOffset,
  blockEndOffset,
  originalContent,
}: MarkdownBlockRendererProps) {
  // ============ 内容预处理 ============
  const normalizedContent = useMemo(() => {
    let processed = content.replace(/｀/g, '`').replace(/ˋ/g, '`').replace(/ʻ/g, '`');

    for (const rule of CONTENT_SKIP_RULES) {
      processed = processed.replace(rule.removePattern, '');
    }

    return processed;
  }, [content]);

  // ============ 基于 W3C TextQuoteSelector 模式定位标记（优先文本匹配）============
  const adjustedMarks = useMemo(
    () => locateBlockMarks(marks, blockStartOffset, blockEndOffset, originalContent, normalizedContent),
    [marks, blockStartOffset, blockEndOffset, originalContent, normalizedContent],
  );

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
            <a href={safeHref} className="text-blue-600 hover:text-blue-800 text-xs align-super" {...props}>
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
        const safeSrc = urlTransform(typeof src === 'string' ? src : undefined); // React 19 types allow a Blob src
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
            {title && <span className="block text-center text-sm text-gray-500 mt-2">{title}</span>}
          </span>
        );
      };

      // 换行组件 - 处理 Markdown 中的硬换行
      const CustomBr = (props: React.HTMLAttributes<HTMLBRElement>) => <br {...props} />;

      // 行内代码
      const CustomCode = ({ children, className, ...props }: React.HTMLAttributes<HTMLElement>) => {
        if (className) {
          // 代码块内的 code - 透明背景，样式由 pre 承载
          return (
            <code className={className} style={{ background: 'transparent', padding: 0 }} {...props}>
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
        const [copied, setCopied] = useState(false);

        // 从子元素的 className 中提取语言
        let language: string | null = null;
        let codeContent = '';

        if (React.isValidElement(children)) {
          const codeElement = children as React.ReactElement<{ className?: string; children?: React.ReactNode }>;
          const className = codeElement.props.className || '';
          const match = /language-(\w+)/.exec(className);
          language = match ? match[1] : null;

          // 提取代码文本内容
          const extractText = (node: React.ReactNode): string => {
            if (typeof node === 'string') return node;
            if (typeof node === 'number') return String(node);
            if (Array.isArray(node)) return node.map(extractText).join('');
            if (React.isValidElement(node)) {
              const props = node.props as { children?: React.ReactNode };
              return extractText(props.children);
            }
            return '';
          };
          codeContent = extractText(codeElement.props.children);
        }

        const handleCopy = async (e: React.MouseEvent) => {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(codeContent);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch (err) {
            console.error('复制失败:', err);
          }
        };

        return (
          <pre
            className="group relative my-4 p-4 overflow-auto text-sm leading-relaxed rounded-md"
            style={{
              backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
              fontFamily:
                'var(--fontStack-monospace, ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace)',
            }}
            {...props}
          >
            {/* 顶部工具栏：语言标识 + 复制按钮 */}
            <div className="absolute top-2 right-2 flex items-center gap-2">
              {language && <span className="text-xs text-gray-500 select-none">{language}</span>}
              <button
                onClick={handleCopy}
                className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-700"
                title={copied ? '已复制' : '复制代码'}
              >
                {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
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
        <h1 className={headingSizes[1]} {...props}>
          {children}
        </h1>
      );
      const CustomH2 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h2 className={headingSizes[2]} {...props}>
          {children}
        </h2>
      );
      const CustomH3 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h3 className={headingSizes[3]} {...props}>
          {children}
        </h3>
      );
      const CustomH4 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h4 className={headingSizes[4]} {...props}>
          {children}
        </h4>
      );
      const CustomH5 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h5 className={headingSizes[5]} {...props}>
          {children}
        </h5>
      );
      const CustomH6 = ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
        <h6 className={headingSizes[6]} {...props}>
          {children}
        </h6>
      );

      // 段落 - 在列表项内时移除边距，保持块级显示
      const CustomP = ({ children, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
        <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props}>
          {children}
        </p>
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
        <strong className="font-semibold text-gray-900" {...props}>
          {children}
        </strong>
      );

      // 斜体
      const CustomEm = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <em className="italic" {...props}>
          {children}
        </em>
      );

      // 删除线 (GFM)
      const CustomDel = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <del className="line-through text-gray-500" {...props}>
          {children}
        </del>
      );

      // 上标 (用于脚注)
      const CustomSup = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => (
        <sup className="text-xs" {...props}>
          {children}
        </sup>
      );

      // 脚注区域
      const CustomSection = ({ children, className, ...props }: React.HTMLAttributes<HTMLElement>) => {
        const isFootnotes = (props as Record<string, unknown>)['data-footnotes'];
        if (isFootnotes) {
          return (
            <section className="mt-8 pt-4 border-t border-gray-200 text-sm text-gray-600" {...props}>
              <h2 className="sr-only">脚注</h2>
              {children}
            </section>
          );
        }
        return (
          <section className={className} {...props}>
            {children}
          </section>
        );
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
        <thead className="bg-gray-50" {...props}>
          {children}
        </thead>
      );

      const CustomTbody = ({ children, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
        <tbody className="bg-white divide-y divide-gray-100" {...props}>
          {children}
        </tbody>
      );

      const CustomTr = ({ children, ...props }: React.HTMLAttributes<HTMLTableRowElement>) => (
        <tr className="hover:bg-gray-50 transition-colors" {...props}>
          {children}
        </tr>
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
      // 注意：remarkInjectMarks 必须在 remarkBreaks 之前，
      // 因为 remarkBreaks 会改变 AST 结构，导致 position 偏移失效
      const processor = unified()
        .use(remarkParse)
        .use(remarkGfm) // GFM 扩展：表格、任务列表、删除线、自动链接、脚注等
        .use(remarkMath) // 数学公式解析
        .use(remarkInjectMarks, adjustedMarks) // 使用调整后的标记
        .use(remarkBreaks) // 单换行转 <br>（GitHub/大模型风格）
        .use(remarkRehype, { allowDangerousHtml: false })
        .use(rehypeKatex) // KaTeX 公式渲染
        .use(rehypeHighlight, { detect: true, ignoreMissing: true }) // 代码高亮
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

      // ============ 内容预处理（已在上面完成）============
      let processedContent = normalizedContent;

      // ============ 表格行末尾索引标记修复 ============
      // 问题：表格行末尾的索引标记 [1][2] 或 【1】【2】 会破坏表格语法
      // 解决：将行末的索引标记移除或移到下一行
      // 匹配：以 | 开头的行，末尾跟着索引标记
      processedContent = processedContent.replace(
        /^(\|[^\n]*\|)\s*((?:[\[【]\d+(?:[,，]\s*\d+)*[\]】]\s*)+)$/gm,
        '$1', // 移除表格行末尾的索引标记
      );

      // 修复单行代码块
      processedContent = processedContent.replace(/```\s*([^`]+?)\s*```/g, (match, codeContent) => {
        if (codeContent.includes('\n')) return match;
        return `\`\`\`\n${codeContent.trim()}\n\`\`\``;
      });

      // 修复表格空行问题
      processedContent = processedContent.replace(
        /^(\s*\|[^|\n]+(?:\|[^|\n]+)*\|[ \t]*)(\n[ \t]*\n+)([ \t]*\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|[ \t]*)$/gm,
        '$1\n$3',
      );
      processedContent = processedContent.replace(
        /^([ \t]*\|[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|[ \t]*)(\n[ \t]*\n+)([ \t]*\|)/gm,
        '$1\n$3',
      );

      const result = processor.processSync(processedContent);
      return result.result;
    } catch (error) {
      console.error('Markdown processing error:', error);
      return <div className="text-red-500">渲染错误</div>;
    }
  }, [normalizedContent, adjustedMarks]);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'MARK' && target.dataset.markId) {
        const mark = marks.find((m) => m.id === target.dataset.markId);
        if (mark) {
          e.stopPropagation();
          onMarkClick(mark, e);
        }
      }
    },
    [marks, onMarkClick],
  );

  return <div onClick={handleClick}>{renderedContent}</div>;
}
