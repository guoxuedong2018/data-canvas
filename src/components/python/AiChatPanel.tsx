'use client';

import { Check, Code2, Copy, Eraser, Info, Play, RotateCcw, Sparkles, Square } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import 'highlight.js/styles/github.css';
import { useAiChat } from '@/hooks/useAiChat';
import { toSafeIdentifier, uniqueIdentifier } from '@/lib/ai/identifier';
import type { AiContextPayload, AiOutputContract, AiScene } from '@/lib/ai/types';

// ============= 工具函数 =============

/** 递归提取 React 节点树中的纯文本（处理 rehypeHighlight 生成的 span 嵌套） */
export function extractNodeText(node: React.ReactNode): string {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (node !== null && typeof node === 'object' && 'props' in node) {
    return extractNodeText((node as React.ReactElement<{ children?: React.ReactNode }>).props.children);
  }
  return '';
}

/**
 * 将文本中的 `{{字段名}}` 模板语法渲染为 chip，其余字符保持原样。
 * 仅命中 mentionableFields 的字段名才渲染为 chip，未命中的 `{{xxx}}` 原样输出（避免误伤普通文本）。
 * 此函数用于已发送消息气泡的展示侧；输入框直接显示纯文本 `{{字段名}}`，无需叠加层。
 */
export function renderMentionSegments(
  text: string,
  fieldNames: Set<string>,
  chipClassName = 'bg-purple-100 text-purple-700 rounded not-italic',
): React.ReactNode {
  if (fieldNames.size === 0) return <>{text}</>;

  const parts: React.ReactNode[] = [];
  const regex = /\{\{([^{}]+)\}\}/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const name = match[1];
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (fieldNames.has(name)) {
      parts.push(
        <code key={match.index} className={chipClassName}>
          {name}
        </code>,
      );
    } else {
      parts.push(match[0]);
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return <>{parts}</>;
}

// ============= AI 消息 Markdown 渲染组件 =============

/**
 * 将内容按 <think>...</think> 分段：
 * - think 块：渲染为可折叠的「思考过程」灰色区域（Markdown 渲染）
 * - 正文块：用 react-markdown 渲染
 */
export function AiMessageContent({
  content,
  isStreaming = false,
  onInsertCode,
}: {
  content: string;
  isStreaming?: boolean;
  onInsertCode?: (code: string) => void;
}) {
  const [thinkExpanded, setThinkExpanded] = useState<Record<number, boolean>>({});

  // 按 <think> / </think> 分割
  // 关键：用 lastIndexOf 找"最后一个" </think> 作为 think 块结束
  // 这样即使推理内容里包含 </think> 字面量（代码示例/描述）也不会提前截断
  const segments = useMemo(() => {
    const parts: Array<{ type: 'text' | 'think'; content: string; closed: boolean }> = [];
    let remaining = content;

    while (remaining.length > 0) {
      const openIdx = remaining.indexOf('<think>');
      if (openIdx === -1) {
        if (remaining.trim()) parts.push({ type: 'text', content: remaining, closed: true });
        break;
      }
      if (openIdx > 0) {
        const textBefore = remaining.slice(0, openIdx);
        if (textBefore.trim()) parts.push({ type: 'text', content: textBefore, closed: true });
      }
      const closeIdx = remaining.lastIndexOf('</think>');
      if (closeIdx === -1 || closeIdx <= openIdx) {
        parts.push({ type: 'think', content: remaining.slice(openIdx + 7), closed: false });
        break;
      }
      parts.push({ type: 'think', content: remaining.slice(openIdx + 7, closeIdx), closed: true });
      remaining = remaining.slice(closeIdx + 8);
    }
    return parts;
  }, [content]);

  return (
    <div className="text-[11px] leading-relaxed text-gray-800 space-y-2">
      {segments.map((seg: { type: 'text' | 'think'; content: string; closed: boolean }, i: number) => {
        if (seg.type === 'think') {
          const isOpen = thinkExpanded[i] ?? !seg.closed;
          return (
            <div key={i} className="border border-gray-200 rounded-md overflow-hidden">
              <button
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setThinkExpanded((p) => ({ ...p, [i]: !isOpen }));
                }}
                className="w-full flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-50 hover:bg-gray-100 text-left transition-colors"
              >
                {isOpen ? (
                  <span className="w-3 h-3 text-gray-400 flex-shrink-0 text-[10px] leading-none">▼</span>
                ) : (
                  <span className="w-3 h-3 text-gray-400 flex-shrink-0 text-[10px] leading-none">▶</span>
                )}
                <span className="text-[10px] text-gray-400 font-medium">
                  {!seg.closed && isStreaming ? '思考中...' : '思考过程'}
                  {!seg.closed && isStreaming && (
                    <span className="inline-block ml-1.5 w-1.5 h-1.5 bg-gray-400 rounded-full animate-pulse" />
                  )}
                </span>
              </button>
              {isOpen && (
                <div className="px-2.5 py-2 text-[10px] text-gray-500 bg-gray-50 border-t border-gray-100 max-h-40 overflow-y-auto">
                  <ReactMarkdown
                    skipHtml
                    remarkPlugins={[remarkGfm]}
                    components={{
                      p: ({ children: c }) => <p className="my-0.5 leading-relaxed">{c}</p>,
                      ul: ({ children: c }) => <ul className="list-disc pl-3 my-0.5 space-y-0.5">{c}</ul>,
                      ol: ({ children: c }) => <ol className="list-decimal pl-3 my-0.5 space-y-0.5">{c}</ol>,
                      strong: ({ children: c }) => <strong className="font-semibold text-gray-600">{c}</strong>,
                      code: ({ children: c }) => (
                        <code className="bg-gray-200 text-gray-700 px-0.5 rounded font-mono text-[9px]">{c}</code>
                      ),
                      pre: ({ children: c }) => (
                        <pre className="bg-gray-200 rounded p-1.5 overflow-x-auto text-[9px] font-mono my-1">{c}</pre>
                      ),
                    }}
                  >
                    {seg.content}
                  </ReactMarkdown>
                </div>
              )}
            </div>
          );
        }
        const text = seg.content.trim();
        if (!text) return null;
        return (
          <ReactMarkdown
            key={i}
            skipHtml
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeHighlight]}
            components={{
              pre: ({ children, ...preProps }) => {
                const codeText = extractNodeText(children).trim();
                return (
                  <div className="relative my-1.5 group">
                    <pre
                      className="bg-[#f6f8fa] border border-gray-200 rounded-md p-2.5 overflow-x-auto text-[10px] font-mono"
                      {...preProps}
                    >
                      {children}
                    </pre>
                    {onInsertCode && codeText && (
                      <button
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onInsertCode(codeText);
                        }}
                        className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-[9px] bg-green-600 hover:bg-green-700 text-white px-1.5 py-0.5 rounded flex items-center gap-0.5"
                      >
                        <Check className="w-2.5 h-2.5" />
                        填入编辑器
                      </button>
                    )}
                  </div>
                );
              },
              code: ({ className, children, ...props }) => {
                const isBlock = className?.startsWith('language-');
                return isBlock ? (
                  <code className={className} {...props}>
                    {children}
                  </code>
                ) : (
                  <code className="bg-gray-100 text-purple-700 px-1 py-0.5 rounded text-[10px] font-mono" {...props}>
                    {children}
                  </code>
                );
              },
              h1: ({ children }) => <p className="font-bold text-[12px] my-1">{children}</p>,
              h2: ({ children }) => <p className="font-semibold text-[11px] my-1">{children}</p>,
              h3: ({ children }) => <p className="font-medium text-[11px] my-0.5">{children}</p>,
              p: ({ children }) => <p className="my-0.5 leading-relaxed">{children}</p>,
              ul: ({ children }) => <ul className="list-disc pl-4 my-0.5 space-y-0.5">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal pl-4 my-0.5 space-y-0.5">{children}</ol>,
              strong: ({ children }) => <strong className="font-semibold text-gray-900">{children}</strong>,
            }}
          >
            {text}
          </ReactMarkdown>
        );
      })}
      {isStreaming && segments.length === 0 && (
        <span className="inline-block w-1 h-3 bg-gray-400 animate-pulse align-text-bottom" />
      )}
    </div>
  );
}

// ============= 复制按钮（带瞬态反馈） =============

function CopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard
      ?.writeText(content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };
  return (
    <button
      onMouseDown={(e) => e.stopPropagation()}
      onClick={handleCopy}
      className={`flex items-center gap-0.5 transition-colors ${copied ? 'text-emerald-500' : 'text-gray-400 hover:text-gray-600'}`}
      title="复制回复"
    >
      {copied ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
      {copied ? '已复制' : '复制'}
    </button>
  );
}

// ============= AI 对话面板组件 =============

export interface InputVarBinding {
  name: string;
  fieldId: string;
  /** 字段访问器：'value' 读 cell 值（默认）；'highlights' 读 cell.metadata.highlights */
  accessor?: 'value' | 'highlights';
}

export interface AiChatPanelProps {
  /** AI 场景：字段 / 工作流 */
  scene: AiScene;
  /** 当前编辑对象名（字段名 / 工作流名） */
  subjectName: string;
  /** 输出契约 */
  outputContract: AiOutputContract;
  /** 顶部副标题（可选） */
  subjectDescription?: string;
  /** 当前代码 */
  code: string;
  /** 已绑定输入变量 */
  inputVars: InputVarBinding[];
  /** 可被 #mention 的全部字段 */
  mentionableFields: Array<{ id: string; name: string; type: string }>;
  /** AI 生成代码插入回调 */
  onInsertCode: (code: string) => void;
  /**
   * 绑定输入变量变更回调。
   * 传入时启用 #mention 自动合并变量（字段场景）；不传时 #mention 仅作为引用提示（工作流场景）。
   */
  onInputVarsChange?: (vars: InputVarBinding[]) => void;
}

export function AiChatPanel({
  scene,
  subjectName,
  outputContract,
  subjectDescription,
  code,
  inputVars,
  mentionableFields,
  onInsertCode,
  onInputVarsChange,
}: AiChatPanelProps) {
  // 关联当前代码与变量开关（默认开启）
  // 关闭后：不传 currentCode + inputVars，模型进入"0-1 写脚本"模式，自行设计入参
  const [includeCode, setIncludeCode] = useState(true);

  // 保护最新值供 buildContext 读取，避免闭包老快照
  const ctxRef = useRef({ scene, subjectName, outputContract, code, inputVars, includeCode, mentionableFields });
  ctxRef.current = { scene, subjectName, outputContract, code, inputVars, includeCode, mentionableFields };

  const buildContext = useCallback((): AiContextPayload => {
    const c = ctxRef.current;
    // 关联上下文开启时才向模型传代码和变量；关闭时两者均清空，供 0-1 写脚本使用
    const inputVarsWithType = c.includeCode
      ? c.inputVars
          .filter((v) => v.name)
          .map((v) => {
            const f = c.mentionableFields.find((x) => x.id === v.fieldId);
            return {
              name: v.name,
              fieldId: v.fieldId,
              fieldName: f?.name || v.fieldId || v.name,
              fieldType: f?.type || 'text',
              // 透传输入访问器；highlights 模式让 AI 知道 input["x"] 是高亮数组
              ...(v.accessor ? { accessor: v.accessor } : {}),
            };
          })
      : [];
    return {
      scene: c.scene,
      subjectName: c.subjectName,
      inputVars: inputVarsWithType,
      output: c.outputContract,
      currentCode: c.includeCode ? c.code : '',
    };
  }, []);

  const { messages, setMessages, input, setInput, isLoading, sendMessage, stopGeneration, retryLast } = useAiChat({
    buildContext,
  });

  // 头部信息是否展开
  const [headerExpanded, setHeaderExpanded] = useState(false);

  // 实时刷新计时显示（1s tick）
  const [, setNowTick] = useState(0);
  useEffect(() => {
    if (!isLoading) return;
    const t = setInterval(() => setNowTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [isLoading]);

  const aiMessagesEndRef = useRef<HTMLDivElement>(null);
  const aiInputRef = useRef<HTMLTextAreaElement>(null);
  const mentionListRef = useRef<HTMLDivElement>(null);

  // #mention 状态
  const [mentionActive, setMentionActive] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartIdx, setMentionStartIdx] = useState(-1);
  const [mentionSelectedIdx, setMentionSelectedIdx] = useState(0);

  // 过滤候选字段（全量列出，下拉内部可滚动）
  const mentionResults = useMemo(() => {
    if (!mentionActive) return [];
    const q = mentionQuery.toLowerCase();
    return mentionableFields.filter((f) => f.name.toLowerCase().includes(q));
  }, [mentionActive, mentionQuery, mentionableFields]);

  // 已映射字段名集合，用于 chip 渲染
  const fieldNameSet = useMemo(() => new Set(mentionableFields.map((f) => f.name)), [mentionableFields]);

  // 消息追加时自动滚到底部
  useEffect(() => {
    aiMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // mention 下拉键盘选中项滚入可视区
  useEffect(() => {
    if (!mentionActive || !mentionListRef.current) return;
    const node = mentionListRef.current.querySelector<HTMLElement>(`[data-mention-idx="${mentionSelectedIdx}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [mentionActive, mentionSelectedIdx]);

  // input 变化时检测 # mention
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const cursor = e.target.selectionStart ?? value.length;
    setInput(value);

    // 从光标位置往前找最近的 # 且之间无空格
    const textBeforeCursor = value.slice(0, cursor);
    const hashIdx = textBeforeCursor.lastIndexOf('#');
    if (hashIdx !== -1) {
      const afterHash = textBeforeCursor.slice(hashIdx + 1);
      // 如果 # 后的文字中没有空格，则激活 mention
      if (!afterHash.includes(' ') && !afterHash.includes('\n')) {
        setMentionActive(true);
        setMentionQuery(afterHash);
        setMentionStartIdx(hashIdx);
        setMentionSelectedIdx(0);
        return;
      }
    }
    setMentionActive(false);
  };

  // 选中 mention 候选字段：插入 `{{字段名}}` 显式模板语法，变量映射延迟到发送时同步
  const selectMention = (field: { id: string; name: string; type: string }) => {
    const before = input.slice(0, mentionStartIdx);
    const after = input.slice(mentionStartIdx + 1 + mentionQuery.length);
    const insert = `{{${field.name}}}`;
    const newText = before + insert + after;
    setInput(newText);
    setMentionActive(false);
    const newCursorPos = mentionStartIdx + insert.length;
    setTimeout(() => {
      if (aiInputRef.current) {
        aiInputRef.current.focus();
        aiInputRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  const handleSend = () => {
    if (!input.trim()) return;

    // 扫描 `{{字段名}}` 模板语法：
    // - 字段场景（onInputVarsChange 已传）：合并到变量表 + 把 {{字段名}} 替换为对应变量名发给 AI
    // - 工作流场景（onInputVarsChange 未传）：
    //   1. 优先按 fieldId 命中已声明变量 → 替换为变量名
    //   2. fieldId 未命中则按变量名与字段名相同做 fallback → 替换为变量名
    //   3. 以上都未命中（该字段未在代码中声明为 input.get 变量）→
    //      转为拼音安全标识符发给 AI，让 AI 知道这是字段引用，
    //      并据此提示用户补充 input.get() 声明
    const merged = [...inputVars];
    const usedNames = new Set(merged.map((v) => v.name));

    const promptText = input.replace(/\{\{([^{}]+)\}\}/g, (_full, name: string) => {
      const field = mentionableFields.find((f) => f.name === name);
      if (!field) return name; // 未知字段：原样输出字段名（去掉花括号）

      let binding = merged.find((v) => v.fieldId === field.id);
      if (!binding && onInputVarsChange) {
        const base = toSafeIdentifier(field.name);
        const varName = uniqueIdentifier(base, usedNames);
        usedNames.add(varName);
        binding = { name: varName, fieldId: field.id };
        merged.push(binding);
      }
      if (!binding) {
        binding = merged.find((v) => v.name === field.name);
      }
      return binding ? binding.name : toSafeIdentifier(field.name);
    });

    if (onInputVarsChange && merged.length !== inputVars.length) {
      onInputVarsChange(merged);
    }

    sendMessage(promptText.trim(), input.trim());
  };

  return (
    <div className="w-full h-full flex flex-col bg-white overflow-hidden">
      {/* 面板头部：紧凑单行 + 可展开详情 */}
      <div className="border-b border-gray-100 bg-gradient-to-r from-purple-50 to-white">
        <div className="flex items-center gap-1.5 pl-3 pr-10 py-2">
          <Sparkles className="w-3.5 h-3.5 text-purple-600 shrink-0" />
          <span className="text-xs font-semibold text-purple-700 shrink-0">AI 编程助手</span>
          <span className="text-[10px] text-gray-400 shrink-0">·</span>
          <span className="text-[10px] text-gray-500 truncate flex-1" title={subjectName}>
            {subjectName}
          </span>
          {inputVars.filter((v) => v.name).length > 0 && (
            <span className="text-[10px] text-purple-500 shrink-0 px-1.5 py-0.5 bg-purple-50 rounded-full border border-purple-200">
              {inputVars.filter((v) => v.name).length} 变量
            </span>
          )}
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setHeaderExpanded((v) => !v);
            }}
            className="text-gray-400 hover:text-purple-600 shrink-0"
            title={headerExpanded ? '收起详情' : '展开详情'}
          >
            <Info className="w-3 h-3" />
          </button>
          {messages.length > 0 && (
            <button
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setMessages([]);
              }}
              className="text-gray-400 hover:text-gray-600 shrink-0"
              title="清空对话"
            >
              <Eraser className="w-3 h-3" />
            </button>
          )}
        </div>
        {headerExpanded && (
          <div className="pl-3 pr-10 pb-2 text-[10px] text-gray-500 leading-relaxed space-y-0.5">
            <div>
              <span className="text-gray-400">场景：</span>
              {scene === 'workflow' ? '工作流脚本' : '字段计算'}
            </div>
            {subjectDescription && (
              <div>
                <span className="text-gray-400">详情：</span>
                {subjectDescription}
              </div>
            )}
            {inputVars.filter((v) => v.name).length > 0 && (
              <div>
                <span className="text-gray-400">变量：</span>
                {inputVars
                  .filter((v) => v.name)
                  .map((v) => v.name)
                  .join('、')}
              </div>
            )}
            <div className="text-gray-400 pt-1">
              输入 <code className="bg-purple-50 text-purple-600 px-1 rounded">#</code> 引用字段（插入为{' '}
              <code className="bg-purple-50 text-purple-600 px-1 rounded">{'{{字段名}}'}</code>），
              <code className="bg-gray-100 px-1 rounded">Enter</code> 发送，
              <code className="bg-gray-100 px-1 rounded">Shift+Enter</code> 换行
            </div>
          </div>
        )}
      </div>

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="text-[11px] text-gray-400 text-center mt-4 leading-relaxed">
            <div className="text-2xl mb-2">🤖</div>
            <div>描述你的处理逻辑，例如：</div>
            <div className="mt-1 text-gray-500">
              "合并 {'{{A模型}}'} 和 {'{{B模型}}'} 两个下拉多选字段的标签值，去掉重复的"
            </div>
          </div>
        )}
        {messages.map((msg, i) => {
          const elapsed = msg.startedAt ? ((msg.endedAt ?? Date.now()) - msg.startedAt) / 1000 : 0;
          const elapsedLabel = elapsed >= 60 ? `${(elapsed / 60).toFixed(1)}m` : `${elapsed.toFixed(1)}s`;
          const isLastAssistant = msg.role === 'assistant' && i === messages.length - 1;
          return (
            <div key={i} className={`flex flex-col gap-1 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
              {msg.role === 'user' ? (
                <div className="max-w-[85%] bg-gray-100 text-gray-800 text-[11px] rounded-lg rounded-tr-sm px-3 py-2 leading-relaxed">
                  {renderMentionSegments(
                    msg.content,
                    fieldNameSet,
                    'bg-purple-100 text-purple-700 border border-purple-200 rounded px-1 text-[11px] font-medium not-italic',
                  )}
                </div>
              ) : (
                <div className="max-w-full w-full">
                  {msg.loading && msg.content === '' ? (
                    <div className="flex items-center gap-2 text-[11px] text-gray-500 py-1">
                      <div className="flex items-center gap-1">
                        <div
                          className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce"
                          style={{ animationDelay: '0ms' }}
                        />
                        <div
                          className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce"
                          style={{ animationDelay: '150ms' }}
                        />
                        <div
                          className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce"
                          style={{ animationDelay: '300ms' }}
                        />
                      </div>
                      <span className="text-gray-400">
                        {elapsed < 5
                          ? '连接中…'
                          : elapsed < 30
                            ? `思考中… ${elapsedLabel}`
                            : `深度思考中… ${elapsedLabel}（复杂问题可能耗时较长）`}
                      </span>
                    </div>
                  ) : (
                    <>
                      <AiMessageContent content={msg.content} isStreaming={!!msg.loading} onInsertCode={onInsertCode} />
                      {/* 气泡 footer：耗时 + 操作 */}
                      {!msg.loading && (
                        <div className="flex items-center gap-2 mt-1.5 text-[10px] text-gray-400">
                          {msg.startedAt && msg.endedAt && (
                            <span title={`总耗时 ${elapsedLabel}`}>
                              {msg.aborted ? '已停止' : msg.errored ? '失败' : '完成'} · {elapsedLabel}
                            </span>
                          )}
                          {/* 复制 */}
                          {!msg.errored && msg.content && <CopyButton content={msg.content} />}
                          {/* 重试 / 重新生成 — 仅最后一条 assistant */}
                          {isLastAssistant && msg.prompt && !isLoading && (msg.errored || msg.aborted) && (
                            <button
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                retryLast();
                              }}
                              className="flex items-center gap-0.5 text-purple-500 hover:text-purple-700 font-medium transition-colors"
                              title="使用相同 prompt 重新生成"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              重试
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={aiMessagesEndRef} />
      </div>

      {/* 输入区（含 #mention 下拉） */}
      <div className="border-t border-gray-100 p-2 relative">
        {/* #mention 候选下拉列表（显示在输入框上方） */}
        {mentionActive && mentionResults.length > 0 && (
          <div className="absolute bottom-full left-2 right-2 mb-1 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-20">
            <div className="px-2 py-0.5 text-[10px] text-gray-400 border-b border-gray-100 flex items-center justify-between">
              <span>字段引用·共 {mentionResults.length} 个</span>
              <span>↑↓ 选择 / Enter 确认</span>
            </div>
            <div className="max-h-[240px] overflow-y-auto" ref={mentionListRef}>
              {mentionResults.map((field, idx) => (
                <div
                  key={field.id}
                  data-mention-idx={idx}
                  className={`px-3 py-1.5 text-[11px] cursor-pointer flex items-center gap-2 ${
                    idx === mentionSelectedIdx ? 'bg-purple-50 text-purple-700' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                  // onMouseDown 阻止 blur，保持焦点在 textarea
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectMention(field)}
                >
                  <span className="font-medium">{field.name}</span>
                  <span className="text-[10px] text-gray-400">{field.type}</span>
                  {inputVars.find((v) => v.fieldId === field.id) && (
                    <span className="ml-auto text-[10px] text-purple-500">已映射</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 代码关联开关 */}
        <div className="flex items-center gap-1 px-0.5 pb-1">
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setIncludeCode((v) => !v);
            }}
            className={`flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full transition-colors ${
              includeCode
                ? 'bg-purple-50 text-purple-600 border border-purple-200 hover:bg-purple-100'
                : 'bg-gray-50 text-gray-400 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <Code2 className="w-3 h-3" />
            <span className={includeCode ? '' : 'line-through'}>关联代码与变量</span>
            {!includeCode && <span className="text-[9px] text-gray-400 ml-0.5">（0-1 写脚本）</span>}
          </button>
        </div>

        <div className="flex gap-1.5 items-stretch">
          {/* 输入框：单层 textarea，#mention 插入为 {{字段名}} 显式语法 */}
          <div className="relative flex-1">
            <textarea
              ref={aiInputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                // Backspace：若光标前紧跟完整 {{字段名}}，整体删除
                if (e.key === 'Backspace' && !mentionActive) {
                  const ta = e.currentTarget;
                  const cursor = ta.selectionStart ?? 0;
                  if (cursor === (ta.selectionEnd ?? 0) && cursor >= 4) {
                    const textBefore = input.slice(0, cursor);
                    if (textBefore.endsWith('}}')) {
                      const openIdx = textBefore.lastIndexOf('{{', cursor - 2);
                      if (openIdx !== -1) {
                        const name = textBefore.slice(openIdx + 2, cursor - 2);
                        if (fieldNameSet.has(name)) {
                          e.preventDefault();
                          const newText = input.slice(0, openIdx) + input.slice(cursor);
                          setInput(newText);
                          setTimeout(() => {
                            aiInputRef.current?.setSelectionRange(openIdx, openIdx);
                          }, 0);
                          return;
                        }
                      }
                    }
                  }
                }
                // mention 下拉键盘导航
                if (mentionActive && mentionResults.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setMentionSelectedIdx((prev) => (prev + 1) % mentionResults.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setMentionSelectedIdx((prev) => (prev - 1 + mentionResults.length) % mentionResults.length);
                    return;
                  }
                  if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                    e.preventDefault();
                    selectMention(mentionResults[mentionSelectedIdx]);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setMentionActive(false);
                    return;
                  }
                }
                // 正常发送
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              onBlur={() => {
                // 延迟关闭，给 selectMention click 留出时间
                setTimeout(() => setMentionActive(false), 150);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              placeholder="描述需求；输入 # 引用字段（插入为 {{字段名}}）；Enter 发送，Shift+Enter 换行"
              className="w-full text-[12px] text-gray-800 px-2 py-1.5 leading-relaxed border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-purple-400 resize-y min-h-[60px] max-h-[300px] block"
              rows={2}
              disabled={isLoading}
            />
          </div>
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              isLoading ? stopGeneration() : handleSend();
            }}
            disabled={!isLoading && !input.trim()}
            className={`w-8 flex-shrink-0 flex items-center justify-center text-white rounded-md transition-colors ${
              isLoading ? 'bg-red-500 hover:bg-red-600' : 'bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300'
            }`}
          >
            {isLoading ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
