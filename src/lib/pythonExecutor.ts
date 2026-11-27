/** Shared authenticated transport for field execution, workflow jobs and debugging. */
export function pythonTimeout(timeout: number): number {
  return Number.isFinite(timeout) ? Math.max(1, Math.min(Math.floor(timeout), 120)) : 30;
}

export async function callPythonExecutor(
  code: string,
  inputVariables: Array<{ name: string; fieldId: string }>,
  rowsData: Array<{ id: string; data: Record<string, string> }>,
  requestedTimeout: number,
  stream: boolean,
): Promise<Response> {
  const token = process.env.PYTHON_EXECUTOR_TOKEN?.trim();
  if (!token) throw new Error('PYTHON_EXECUTOR_TOKEN is required for the configured Python executor');
  const url = process.env.PYTHON_EXECUTOR_URL;
  if (!url) throw new Error('PYTHON_EXECUTOR_URL is not configured');
  const timeout = pythonTimeout(requestedTimeout);
  const response = await fetch(`${url}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ code, inputVariables, rowsData, timeout, stream }),
    signal: AbortSignal.timeout(Math.min(timeout * Math.max(rowsData.length, 1) * 1000 + 5000, 2_147_483_647)),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Python executor error (${response.status}): ${detail || response.statusText}`);
  }
  return response;
}
