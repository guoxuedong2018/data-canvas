import { getAuthenticatedUserId } from '@/lib/auth';
import { type NextRequest, NextResponse } from 'next/server';

// 未配置 PYTHON_EXECUTOR_URL（或执行器不可达）时回退到内置 mock。
const PYTHON_EXECUTOR_CONFIGURED = Boolean(process.env.PYTHON_EXECUTOR_URL);
const PYTHON_EXECUTOR_URL = process.env.PYTHON_EXECUTOR_URL || 'http://localhost:8000';

interface DebugRequest {
  code: string;
  inputs: Record<string, string>;
  timeout?: number;
}

/** Mock：回显输入作为 outputs，使本地无 Python 服务时调试面板也能闭环。 */
function buildMockOutputs(inputs: Record<string, string>): Record<string, unknown> {
  const entries = Object.entries(inputs);
  if (entries.length === 0) return { result: '[mock] 无输入' };
  return Object.fromEntries(entries.map(([k, v]) => [k, `[mock] ${String(v)}`]));
}

/**
 * POST /api/execute/python/debug
 * 工作流调试接口：接受原始 key-value 输入，直接调用 Python 执行器，返回 outputs。
 * 用于 WorkflowPanel 调试面板的独立测试，无需关联表行数据。
 * 未配置 PYTHON_EXECUTOR_URL 时回退到内置 mock（回显输入）。
 */
export async function POST(request: NextRequest) {
  const userId = getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: DebugRequest;
  try {
    body = (await request.json()) as DebugRequest;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { code, inputs = {}, timeout: rawTimeout = 30 } = body;
  const timeout = Math.max(1, Math.min(Number(rawTimeout) || 30, 300));
  if (!code?.trim()) {
    return NextResponse.json({ error: 'code is required' }, { status: 400 });
  }

  const startTime = Date.now();

  // ── Mock 兜底：未配置执行器时回显输入。 ──
  if (!PYTHON_EXECUTOR_CONFIGURED) {
    return NextResponse.json({
      success: true,
      outputs: buildMockOutputs(inputs),
      duration: Date.now() - startTime,
    });
  }

  // 构造 inputVariables（name 与 fieldId 相同，executor 按 fieldId 查 row_data）
  const inputVariables = Object.keys(inputs).map((k) => ({ name: k, fieldId: k }));
  const rowsData = [{ id: 'debug', data: inputs }];

  try {
    const res = await fetch(`${PYTHON_EXECUTOR_URL}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, inputVariables, rowsData, timeout, stream: false }),
      signal: AbortSignal.timeout((timeout + 30) * 1000),
    });

    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({
        success: false,
        error: `Python 服务返回错误: ${text}`,
        duration: Date.now() - startTime,
      });
    }

    const data = (await res.json()) as {
      results: Array<{ rowId: string; success: boolean; output?: string; error?: string }>;
    };
    const row = data.results?.[0];

    if (!row?.success) {
      return NextResponse.json({
        success: false,
        error: row?.error ?? '执行失败',
        duration: Date.now() - startTime,
      });
    }

    let outputs: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(row.output ?? '{}') as Record<string, unknown>;
      outputs = (parsed.outputs as Record<string, unknown>) ?? parsed;
    } catch {
      outputs = { result: row.output };
    }

    return NextResponse.json({
      success: true,
      outputs,
      duration: Date.now() - startTime,
    });
  } catch (err) {
    // 执行器不可达（ECONNREFUSED 等）时回退到 mock，而非 500。
    if (
      err instanceof Error &&
      (err.name === 'TypeError' || /ECONNREFUSED|fetch failed|timed out/i.test(err.message))
    ) {
      return NextResponse.json({
        success: true,
        outputs: buildMockOutputs(inputs),
        duration: Date.now() - startTime,
      });
    }
    return NextResponse.json({
      success: false,
      error: err instanceof Error ? err.message : '执行失败',
      duration: Date.now() - startTime,
    });
  }
}
