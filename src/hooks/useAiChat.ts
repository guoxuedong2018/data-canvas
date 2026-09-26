'use client';

import type { AiCodeAssistRequest, AiContextPayload } from '@/lib/ai/types';
import { tokenManager } from '@/lib/api';
import { useRef, useState } from 'react';

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
  loading?: boolean;
  /** 触发本条 assistant 回复的用户 intent（已替换 #mention → 变量名），用于失败/中止后重试 */
  prompt?: string;
  /** 触发本条 assistant 回复的用户原文（含 #fieldName），用于在用户气泡里 retry 时复原 */
  promptDisplay?: string;
  /** 开始时间戳 ms */
  startedAt?: number;
  /** 结束时间戳 ms（done/error/abort 后写入） */
  endedAt?: number;
  /** 是否被用户中止 */
  aborted?: boolean;
  /** 是否出错（content 形如 ❌ ...） */
  errored?: boolean;
}

export interface UseAiChatParams {
  /** 上下文构造器：调用方负责把当前编辑器状态映射成 AiContextPayload */
  buildContext: () => AiContextPayload;
}

/**
 * 通用 AI 编程助手 hook，按 scene 驱动。
 * 与字段/工作流场景解耦：调用方传入 buildContext()，本 hook 负责发请求 + 流式渲染。
 */
export function useAiChat({ buildContext }: UseAiChatParams) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId] = useState(() => crypto.randomUUID());
  const abortRef = useRef<AbortController | null>(null);

  /** 中断当前流式请求 */
  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  /**
   * 发送消息
   * @param userIntent 已替换 #字段名 → 变量名后的纯文本意图（送给 AI）
   * @param displayText 在对话框中向用户显示的原文（默认与 userIntent 相同）
   */
  const sendMessage = async (userIntent: string, displayText?: string) => {
    if (!userIntent || isLoading) return;

    // 调试模式：localStorage.setItem('qianji.ai.debug', '1') 后刷新即可看到完整请求体
    if (typeof window !== 'undefined' && localStorage.getItem('qianji.ai.debug') === '1') {
      const ctx = buildContext();
      console.group('[AI Debug] sendMessage');
      console.log('userIntent (sent to model):', userIntent);
      console.log('displayText (shown to user):', displayText ?? userIntent);
      console.log('context:', ctx);
      console.groupEnd();
    }

    setInput('');
    setIsLoading(true);

    const context = buildContext();
    const startedAt = Date.now();

    const userMsg: AiMessage = { role: 'user', content: displayText ?? userIntent };
    const assistantMsg: AiMessage = {
      role: 'assistant',
      content: '',
      loading: true,
      prompt: userIntent,
      promptDisplay: displayText ?? userIntent,
      startedAt,
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    try {
      const abortController = new AbortController();
      abortRef.current = abortController;
      const token = tokenManager.getAccessToken();

      const payload: AiCodeAssistRequest = {
        context,
        userIntent,
        sessionId,
      };

      const response = await fetch('/api/ai/code-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: '请求失败' }));
        setMessages((prev) => {
          const msgs = [...prev];
          const last = msgs[msgs.length - 1];
          msgs[msgs.length - 1] = {
            ...last,
            content: `❌ ${err.error || '请求失败'}`,
            loading: false,
            endedAt: Date.now(),
            errored: true,
          };
          return msgs;
        });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      const decoder = new TextDecoder();
      let accumulated = '';
      let buffer = '';
      let errored = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const parsed = JSON.parse(raw) as { fullContent?: string; content?: string; error?: string; ping?: number };
            if (parsed.ping) continue; // 心跳，忽略
            if (parsed.error) {
              accumulated = `❌ ${parsed.error}`;
              errored = true;
            } else if (parsed.fullContent) {
              accumulated = parsed.fullContent;
            } else if (parsed.content) {
              accumulated += parsed.content;
            }
          } catch {
            // 忽略解析异常
          }
        }
        if (accumulated) {
          setMessages((prev) => {
            const msgs = [...prev];
            const last = msgs[msgs.length - 1];
            msgs[msgs.length - 1] = { ...last, content: accumulated, loading: true };
            return msgs;
          });
        }
      }

      setMessages((prev) => {
        const msgs = [...prev];
        const last = msgs[msgs.length - 1];
        const finalContent = accumulated.trim() || '❌ 未获得有效返回，请稍后重试';
        msgs[msgs.length - 1] = {
          ...last,
          content: finalContent,
          loading: false,
          endedAt: Date.now(),
          errored: errored || finalContent.startsWith('❌'),
        };
        return msgs;
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setMessages((prev) => {
          const msgs = [...prev];
          const last = msgs[msgs.length - 1];
          if (last?.role === 'assistant') {
            msgs[msgs.length - 1] = {
              ...last,
              loading: false,
              content: last.content || '（已停止生成）',
              endedAt: Date.now(),
              aborted: true,
            };
          }
          return msgs;
        });
      } else {
        setMessages((prev) => {
          const msgs = [...prev];
          const last = msgs[msgs.length - 1];
          msgs[msgs.length - 1] = {
            ...last,
            content: `❌ ${e instanceof Error ? e.message : '请求异常'}`,
            loading: false,
            endedAt: Date.now(),
            errored: true,
          };
          return msgs;
        });
      }
    } finally {
      abortRef.current = null;
      setIsLoading(false);
    }
  };

  /** 重试：移除最后一条 assistant + user，复用 prompt 重新发送 */
  const retryLast = () => {
    if (isLoading) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant' || !last.prompt) return;
    setMessages((prev) => prev.slice(0, -2));
    void sendMessage(last.prompt, last.promptDisplay);
  };

  return { messages, setMessages, input, setInput, isLoading, sendMessage, stopGeneration, retryLast };
}
