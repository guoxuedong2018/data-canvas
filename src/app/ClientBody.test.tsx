import { fireEvent, render } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ClientBody from './ClientBody';

const state = vi.hoisted(() => ({
  pendingWrites: false,
  offlineEdits: false,
  restoreSession: vi.fn(),
}));

vi.mock('@/components/OfflineIndicator', () => ({ OfflineIndicator: () => null }));
vi.mock('@/lib/api', () => ({ hasPendingWrites: () => state.pendingWrites }));
vi.mock('@/lib/offlineQueue', () => ({ offlineQueue: { hasPendingEdits: () => state.offlineEdits } }));
vi.mock('@/lib/store', () => ({
  useAppStore: (selector: (value: { restoreSession: () => void }) => unknown) => selector(state),
}));

beforeEach(() => {
  state.pendingWrites = false;
  state.offlineEdits = false;
  vi.clearAllMocks();
});

test('已保存的项目不会拦截刷新、后退或向历史中插入重复页面', () => {
  const pushState = vi.spyOn(window.history, 'pushState');
  const confirm = vi.spyOn(window, 'confirm');
  const view = render(<ClientBody>项目内容</ClientBody>);
  view.rerender(<ClientBody>单元格更新后的项目</ClientBody>);
  const unload = new Event('beforeunload', { cancelable: true });
  fireEvent(window, unload);
  fireEvent.popState(window);
  expect(unload.defaultPrevented).toBe(false);
  expect(pushState).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  pushState.mockRestore();
  confirm.mockRestore();
});

test.each(['pendingWrites', 'offlineEdits'] as const)('仅有 %s 时提示离开，保存后立即放行', (key) => {
  render(<ClientBody>项目内容</ClientBody>);
  state[key] = true;
  const pendingUnload = new Event('beforeunload', { cancelable: true });
  fireEvent(window, pendingUnload);
  expect(pendingUnload.defaultPrevented).toBe(true);
  state[key] = false;
  const savedUnload = new Event('beforeunload', { cancelable: true });
  fireEvent(window, savedUnload);
  expect(savedUnload.defaultPrevented).toBe(false);
});
