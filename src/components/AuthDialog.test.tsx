import { tokenManager } from '@/lib/api';
import { collaborationManager } from '@/lib/collaborationManager';
import { useAppStore } from '@/lib/store';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AuthDialog } from './AuthDialog';

vi.mock('@/lib/collaborationManager', () => ({
  collaborationManager: { startSession: vi.fn() },
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  useAppStore.setState({ currentUser: null, projects: [], isLoading: false });
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function openAndSubmit() {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  render(<AuthDialog open onOpenChange={onOpenChange} onSuccess={onSuccess} />);
  fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'user@example.test' } });
  fireEvent.change(screen.getByPlaceholderText('输入密码'), { target: { value: 'example-password' } });
  fireEvent.click(screen.getByRole('button', { name: '登录' }));
  return { onOpenChange, onSuccess };
}

test.each([
  { status: 500, message: '登录服务暂时不可用，请稍后重试' },
  { status: 401, message: '邮箱或密码错误' },
])('login HTTP $status stays in the dialog and preserves the server message', async ({ status, message }) => {
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: message }, status)));
  const { onOpenChange, onSuccess } = openAndSubmit();

  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.getByRole('button', { name: '登录' })).toBeEnabled();
  expect(screen.getByRole('dialog')).toBeVisible();
  if (status === 500) expect(screen.queryByText('邮箱或密码错误')).not.toBeInTheDocument();
  expect(useAppStore.getState().currentUser).toBeNull();
  expect(tokenManager.getAccessToken()).toBeNull();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(onSuccess).not.toHaveBeenCalled();
  expect(collaborationManager.startSession).not.toHaveBeenCalled();
  expect(logError).not.toHaveBeenCalled();
});

test('network failures allow retry without reporting an invalid password or logging a console error', async () => {
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('网络连接失败')));
  openAndSubmit();

  expect(await screen.findByText('网络连接失败')).toBeVisible();
  expect(screen.getByRole('button', { name: '登录' })).toBeEnabled();
  expect(screen.queryByText('邮箱或密码错误')).not.toBeInTheDocument();
  expect(useAppStore.getState().currentUser).toBeNull();
  expect(logError).not.toHaveBeenCalled();
});

test('retrying after a service failure clears the error and completes login', async () => {
  const user = {
    id: 'user-1',
    name: 'User',
    email: 'user@example.test',
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
  };
  let completeLogin: (response: Response) => void = () => {};
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json({ error: '登录服务暂时不可用，请稍后重试' }, 500))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          completeLogin = resolve;
        }),
    )
    .mockResolvedValueOnce(json([]));
  vi.stubGlobal('fetch', fetch);
  const { onOpenChange, onSuccess } = openAndSubmit();
  expect(await screen.findByText('登录服务暂时不可用，请稍后重试')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '登录' }));
  expect(screen.queryByText('登录服务暂时不可用，请稍后重试')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '处理中...' })).toBeDisabled();
  completeLogin(json(user));

  await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(user));
  expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(useAppStore.getState().currentUser?.id).toBe(user.id);
  expect(tokenManager.getAccessToken()).toBe(user.accessToken);
  expect(tokenManager.getRefreshToken()).toBe(user.refreshToken);
  expect(collaborationManager.startSession).toHaveBeenCalledWith(user.id, user.name, undefined);
  expect(fetch).toHaveBeenLastCalledWith('/api/projects?minimal=true', expect.any(Object));
});
