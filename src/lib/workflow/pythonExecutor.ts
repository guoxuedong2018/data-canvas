/**
 * 工作流 worker 侧的 Python 执行器调用。
 *
 * 与 /api/execute/python 路由一致：配置了 PYTHON_EXECUTOR_URL 时调用真实执行器，
 * 否则回退内置 mock（回显输入 + 按输出变量名填充 mock 值），
 * 使本地无 Python 服务时也能跑通整条按钮工作流链路。
 */

const PYTHON_EXECUTOR_CONFIGURED = Boolean(process.env.PYTHON_EXECUTOR_URL);
const PYTHON_EXECUTOR_URL = process.env.PYTHON_EXECUTOR_URL || 'http://localhost:8000';

export interface ExecRowResult {
  rowId: string;
  success: boolean;
  output?: string;
  error?: string;
}

export interface ExecuteRowParams {
  code: string;
  inputVariables: Array<{ name: string; fieldId: string }>;
  rowId: string;
  data: Record<string, string>;
  /** 输出变量名 —— 仅 mock 路径用来构造可被 outputMapping 解析的回显结果。 */
  outputNames: string[];
  timeout: number;
}

export function isPythonExecutorConfigured(): boolean {
  return PYTHON_EXECUTOR_CONFIGURED;
}

/** 构造 mock 执行结果：output 为 { outputs: { 输出名: "[mock] 输入摘要" } } 的 JSON。 */
function buildMockResult(params: ExecuteRowParams): ExecRowResult {
  const preview = Object.entries(params.data)
    .map(([k, v]) => `${k}=${String(v).slice(0, 40)}`)
    .join('; ');
  const mockValue = `[mock] ${preview || '无输入'}`;
  const outputs: Record<string, string> =
    params.outputNames.length > 0
      ? Object.fromEntries(params.outputNames.map((n) => [n, mockValue]))
      : { result: mockValue };
  return {
    rowId: params.rowId,
    success: true,
    output: JSON.stringify({ outputs }),
  };
}

export async function executePythonRow(params: ExecuteRowParams): Promise<ExecRowResult> {
  if (!PYTHON_EXECUTOR_CONFIGURED) {
    return buildMockResult(params);
  }

  const timeout = Math.max(params.timeout, 1);
  const response = await fetch(`${PYTHON_EXECUTOR_URL}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: params.code,
      inputVariables: params.inputVariables,
      rowsData: [{ id: params.rowId, data: params.data }],
      timeout,
      stream: false,
    }),
    signal: AbortSignal.timeout(timeout * 1000 + 5000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Python executor error: ${errText || response.status}`);
  }

  const json = (await response.json()) as { results?: ExecRowResult[] };
  return json.results?.[0] ?? { rowId: params.rowId, success: false, error: 'No result returned' };
}
