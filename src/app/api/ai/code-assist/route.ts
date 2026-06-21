// AI 编程助手统一端点（开源版）
// 设计：前端按 scene 装填上下文，本端通过 buildAiPrompt 组装最终 prompt，
//       再走「通用 OpenAI 兼容 Chat Completions」流式接口（SSE）。
//
// 环境变量（任选其一即可启用真实 AI）：
//   - OPENAI_API_KEY / OPENAI_BASE_URL / OPENAI_MODEL   （优先）
//   - DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_MODEL（兼容 loki 既有配置）
// 未配置任何 key 时：返回确定性 mock 代码片段（HTTP 200），保证离线也能跑通 UI 流程。
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import { buildAiPrompt } from '@/lib/ai/buildPrompt';
import type { AiCodeAssistRequest } from '@/lib/ai/types';
import OpenAI from 'openai';

// Next.js：允许最长 240s
export const maxDuration = 240;

interface AiProviderConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

/**
 * 解析 AI 提供方配置：优先 OPENAI_*，回退 DEEPSEEK_*。
 * 任一组缺少 apiKey 都视为「未配置」，返回 null → 走 mock 兜底。
 */
function resolveProvider(): AiProviderConfig | null {
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    };
  }

  const deepseekKey = process.env.DEEPSEEK_API_KEY;
  if (deepseekKey) {
    return {
      apiKey: deepseekKey,
      baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    };
  }

  return null;
}

const SYSTEM_PROMPT =
  '你是一名资深 Python 工程师，专为数据表格字段计算与工作流脚本生成代码。' +
  '请根据用户提供的上下文（输入变量、输出契约、当前代码）与意图，' +
  '输出可直接运行的 Python `main` 函数。先用简洁中文说明思路，再给出完整代码块（```python```）。' +
  '字段场景返回 `{"result": ...}`，工作流场景返回 `{"outputs": {...}}`。';

/** SSE 帧编码：与前端 useAiChat 约定一致（fullContent 累积全文 / [DONE] 结束 / error）。 */
function sseFrame(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

/** 一次性 SSE 响应（用于 mock / 错误 / 非流式兜底）。 */
function sseOnce(frames: string[]): Response {
  const enc = new TextEncoder();
  return new Response(enc.encode(frames.join('')), {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
}

/**
 * 离线 mock：根据 scene 给出确定性占位代码片段。
 * 让前端「填入编辑器」「测试」等流程在没有 AI key 时也能闭环。
 */
function buildMockCompletion(body: AiCodeAssistRequest): string {
  const scene = body.context.scene;
  const intent = body.userIntent.trim();
  if (scene === 'workflow') {
    return [
      '> 本回复由内置 **mock** 生成（未配置 `OPENAI_API_KEY` / `DEEPSEEK_API_KEY`）。',
      `已根据你的意图「${intent}」生成示例工作流脚本：`,
      '',
      '```python',
      'from typing import Dict, Any',
      '',
      '',
      'def main(input: Dict[str, Any]) -> Dict[str, Any]:',
      '    # TODO: 在此实现你的处理逻辑',
      '    text = str(input.get("text", ""))',
      '    return {',
      '        "outputs": {',
      '            "result": text,',
      '        }',
      '    }',
      '```',
    ].join('\n');
  }
  return [
    '> 本回复由内置 **mock** 生成（未配置 `OPENAI_API_KEY` / `DEEPSEEK_API_KEY`）。',
    `已根据你的意图「${intent}」生成示例字段脚本：`,
    '',
    '```python',
    'from typing import Dict, Any',
    '',
    '',
    'def main(input: Dict[str, Any]) -> Dict[str, Any]:',
    '    # TODO: 在此实现你的处理逻辑',
    '    text = str(input.get("text", ""))',
    '    return {"result": text}',
    '```',
  ].join('\n');
}

export async function POST(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = (await request.json()) as AiCodeAssistRequest;
    const { context, userIntent, sessionId } = body;

    if (!userIntent?.trim()) return NextResponse.json({ error: '请输入需求描述' }, { status: 400 });
    if (!context || (context.scene !== 'field' && context.scene !== 'workflow')) {
      return NextResponse.json({ error: '上下文 scene 非法' }, { status: 400 });
    }
    if (!sessionId) return NextResponse.json({ error: 'sessionId 必填' }, { status: 400 });

    const fullQuestion = buildAiPrompt(context, userIntent);
    const provider = resolveProvider();

    // ── Mock 兜底：未配置任何 AI key 时返回确定性占位代码（HTTP 200，SSE）。 ──
    if (!provider) {
      getLogger().info('[AI] No provider configured, returning mock completion.');
      const mock = buildMockCompletion(body);
      return sseOnce([sseFrame({ fullContent: mock }), 'data: [DONE]\n\n']);
    }

    // ── 真实路径：通用 OpenAI 兼容 Chat Completions 流式调用。 ──
    const client = new OpenAI({ apiKey: provider.apiKey, baseURL: provider.baseURL });

    const completionStream = await client.chat.completions.create({
      model: provider.model,
      stream: true,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: fullQuestion },
      ],
    });

    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    // 心跳：每 20s 发一次 ping，防代理空闲超时切断
    let heartbeatTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
      writer.write(encoder.encode(sseFrame({ ping: 1 }))).catch(() => {});
    }, 20000);
    const stopHeartbeat = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    (async () => {
      let accumulated = '';
      let hasContent = false;
      try {
        for await (const chunk of completionStream) {
          const delta = chunk.choices?.[0]?.delta;
          // 兼容部分供应商（如 DeepSeek-R1）返回的 reasoning_content 思考字段
          const reasoning = (delta as { reasoning_content?: string } | undefined)?.reasoning_content;
          const piece = delta?.content ?? '';
          if (reasoning) {
            // 思考内容包进 <think> 标签，前端 AiMessageContent 会折叠展示
            accumulated += `<think>${reasoning}</think>`;
          }
          if (piece) {
            accumulated += piece;
            hasContent = true;
          }
          if (reasoning || piece) {
            await writer.write(encoder.encode(sseFrame({ fullContent: accumulated })));
          }
        }

        if (!hasContent && !accumulated) {
          await writer.write(encoder.encode(sseFrame({ error: '未获得有效回复，请稍后重试' })));
        }
        await writer.write(encoder.encode('data: [DONE]\n\n'));
        stopHeartbeat();
        await writer.close();
      } catch (e) {
        stopHeartbeat();
        const isAbort = e instanceof Error && e.name === 'AbortError';
        if (!isAbort) {
          getLogger().error('[AI] Stream error:', e);
        }
        try {
          if (!isAbort) {
            const isTimeout =
              e instanceof Error && (e.message?.includes('timed out') || e.message?.includes('timeout'));
            const errMsg = isTimeout
              ? 'AI 响应超时，请重试（当前问题较复杂，可尝试简化需求描述）'
              : 'AI 服务调用失败';
            await writer.write(encoder.encode(sseFrame({ error: errMsg }) + 'data: [DONE]\n\n'));
          }
          await writer.close();
        } catch {}
      }
    })();

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (e) {
    getLogger().error('[AI] Error:', e);
    return NextResponse.json({ error: '服务异常' }, { status: 500 });
  }
}
