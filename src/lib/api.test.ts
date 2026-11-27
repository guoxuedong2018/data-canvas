import { afterEach, expect, test, vi } from 'vitest';
import { cellApi, hasPendingWrites, request, tokenManager, userApi } from './api';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

test('并发项目写入全部结束前保留未保存状态，失败后也清理', async () => {
  let finishFirst: (response: Response) => void = () => {};
  let finishSecond: (response: Response) => void = () => {};
  const fetch = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishFirst = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishSecond = resolve;
        }),
    );
  vi.stubGlobal('fetch', fetch);
  const first = cellApi.update('p1', 'r1', 'f1', '新值', 'u1');
  const second = request('/projects/p1/fields', { method: 'POST' });
  expect(hasPendingWrites()).toBe(true);
  finishFirst(json({ success: true }));
  await first;
  expect(hasPendingWrites()).toBe(true);
  finishSecond(json({ error: '没有编辑权限' }, 403));
  await expect(second).rejects.toMatchObject({ status: 403 });
  expect(hasPendingWrites()).toBe(false);
});

test('读取项目和申请实时令牌时不提示未保存修改', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      expect(hasPendingWrites()).toBe(false);
      return json({});
    }),
  );
  await request('/projects/p1');
  await request('/projects/p1/realtime-token', { method: 'POST' });
});

test('单格写入在访问令牌过期后自动刷新并使用新令牌重试', async () => {
  tokenManager.setTokens('expired-token', 'refresh-token');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json({ error: 'Expired' }, 401))
    .mockResolvedValueOnce(json({ accessToken: 'fresh-token' }))
    .mockImplementationOnce(async (_url: string, options: RequestInit) => {
      expect(hasPendingWrites()).toBe(true);
      expect(options.headers).toMatchObject({ Authorization: 'Bearer fresh-token' });
      return json({ success: true });
    });
  vi.stubGlobal('fetch', fetch);
  await expect(cellApi.update('p1', 'r1', 'f1', '新值', 'u1')).resolves.toEqual({ success: true });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(hasPendingWrites()).toBe(false);
});

test('网络失败后清理正在保存状态', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('网络已断开')));
  await expect(cellApi.update('p1', 'r1', 'f1', '新值', 'u1')).rejects.toThrow('网络已断开');
  expect(hasPendingWrites()).toBe(false);
});

test('logout 立即清空本地令牌并使用 keepalive 通知服务端，无令牌时不发请求', async () => {
  const fetchMock = vi.fn(async () => {
    expect(tokenManager.getAccessToken()).toBeNull();
    expect(tokenManager.getRefreshToken()).toBeNull();
    return json({ success: true });
  });
  vi.stubGlobal('fetch', fetchMock);

  // 无令牌时不发请求
  await userApi.logout();
  expect(fetchMock).not.toHaveBeenCalled();

  tokenManager.setTokens('acc-1', 'ref-1');
  await userApi.logout();
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/auth/logout',
    expect.objectContaining({
      method: 'POST',
      keepalive: true,
      headers: expect.objectContaining({ Authorization: 'Bearer acc-1' }),
      body: JSON.stringify({ refreshToken: 'ref-1' }),
    }),
  );
});
