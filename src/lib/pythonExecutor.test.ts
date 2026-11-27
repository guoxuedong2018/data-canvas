import { afterEach, describe, expect, it, vi } from 'vitest';
import { callPythonExecutor, pythonTimeout } from './pythonExecutor';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Python executor transport', () => {
  it('requires a service token before sending code to a configured executor', async () => {
    vi.stubEnv('PYTHON_EXECUTOR_URL', 'http://executor.local');
    vi.stubEnv('PYTHON_EXECUTOR_TOKEN', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(callPythonExecutor('code', [], [], 30, false)).rejects.toThrow('PYTHON_EXECUTOR_TOKEN');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('authenticates each request and clamps its per-row timeout', async () => {
    vi.stubEnv('PYTHON_EXECUTOR_URL', 'http://executor.local');
    vi.stubEnv('PYTHON_EXECUTOR_TOKEN', 'service-test-token');
    const fetch = vi.fn().mockResolvedValue(new Response('{"results": []}'));
    vi.stubGlobal('fetch', fetch);
    await callPythonExecutor('code', [], [{ id: 'r1', data: {} }], 300, true);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://executor.local/execute');
    expect(init.headers.Authorization).toBe('Bearer service-test-token');
    expect(JSON.parse(init.body)).toMatchObject({ timeout: 120, stream: true });
    expect(init.signal).toBeDefined();
  });

  it('propagates service failures instead of returning successful mock output', async () => {
    vi.stubEnv('PYTHON_EXECUTOR_URL', 'http://executor.local');
    vi.stubEnv('PYTHON_EXECUTOR_TOKEN', 'service-test-token');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })));
    await expect(callPythonExecutor('code', [], [], 30, false)).rejects.toThrow('401');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(callPythonExecutor('code', [], [], 30, false)).rejects.toThrow('fetch failed');
  });

  it('normalizes non-finite and out-of-range timeouts', () => {
    expect(pythonTimeout(Number.NaN)).toBe(30);
    expect(pythonTimeout(Number.POSITIVE_INFINITY)).toBe(30);
    expect(pythonTimeout(-1)).toBe(1);
    expect(pythonTimeout(300)).toBe(120);
  });
});
