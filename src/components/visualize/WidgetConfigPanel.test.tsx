import type { DashboardConfig, Widget } from '@/types/visualize';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetConfigPanel } from './WidgetConfigPanel';

vi.mock('@/lib/store', () => ({
  useAppStore: (
    selector: (state: { restoreSession: () => void; currentProject: { fields: []; data: []; members: [] } }) => unknown,
  ) => selector({ restoreSession: () => {}, currentProject: { fields: [], data: [], members: [] } }),
}));
vi.mock('@/components/OfflineIndicator', () => ({ OfflineIndicator: () => null }));
vi.mock('@/lib/api', () => ({ hasPendingWrites: () => false }));
vi.mock('@/lib/offlineQueue', () => ({ offlineQueue: { hasPendingEdits: () => false } }));

const widget: Widget = {
  id: 'kpi-1',
  type: 'kpi',
  title: '原始标题',
  config: { fieldId: '', aggregation: 'count' },
};
const config: DashboardConfig = { widgets: [widget], layout: [] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('WidgetConfigPanel pending changes', () => {
  it.each(['完成', '关闭图表配置'])('saves immediately when clicking %s before autosave runs', (buttonName) => {
    const onConfigChange = vi.fn();
    const onClose = vi.fn();
    render(<WidgetConfigPanel widget={widget} config={config} onConfigChange={onConfigChange} onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '已修改' } });
    expect(hasUnsavedDrafts()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: buttonName }));
    expect(onConfigChange).toHaveBeenCalledExactlyOnceWith({
      ...config,
      widgets: [{ ...widget, title: '已修改' }],
    });
    expect(onConfigChange.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0]);
    act(() => vi.advanceTimersByTime(350));
    expect(onConfigChange).toHaveBeenCalledTimes(1);
    expect(hasUnsavedDrafts()).toBe(false);
  });

  it('does not autosave an unchanged configuration', () => {
    const onConfigChange = vi.fn();
    render(<WidgetConfigPanel widget={widget} config={config} onConfigChange={onConfigChange} onClose={vi.fn()} />);
    act(() => vi.advanceTimersByTime(350));
    expect(onConfigChange).not.toHaveBeenCalled();
  });

  it('autosaves edits made immediately after opening the panel', () => {
    const onConfigChange = vi.fn();
    render(<WidgetConfigPanel widget={widget} config={config} onConfigChange={onConfigChange} onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '快速修改' } });
    act(() => vi.advanceTimersByTime(350));
    expect(onConfigChange).toHaveBeenCalledExactlyOnceWith({
      ...config,
      widgets: [{ ...widget, title: '快速修改' }],
    });
    expect(hasUnsavedDrafts()).toBe(false);
  });

  it('warns before a pending local autosave and clears the warning on unmount', () => {
    const onConfigChange = vi.fn();
    const view = render(
      <ClientBody>
        <WidgetConfigPanel widget={widget} config={config} onConfigChange={onConfigChange} onClose={vi.fn()} />
      </ClientBody>,
    );
    fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '尚未保存' } });
    const event = new Event('beforeunload', { cancelable: true });
    fireEvent(window, event);
    expect(event.defaultPrevented).toBe(true);
    expect(onConfigChange).not.toHaveBeenCalled();
    view.unmount();
    expect(hasUnsavedDrafts()).toBe(false);
    act(() => vi.advanceTimersByTime(350));
    expect(onConfigChange).not.toHaveBeenCalled();
  });
});
import ClientBody from '@/app/ClientBody';
import { hasUnsavedDrafts } from '@/lib/unsavedDrafts';
