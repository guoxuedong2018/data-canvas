import ClientBody from '@/app/ClientBody';
import { useAppStore } from '@/lib/store';
import type { DashboardConfig, MultiTabDashboardConfig, Widget } from '@/types/visualize';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { VisualizeView } from './VisualizeView';

vi.mock('@/components/OfflineIndicator', () => ({ OfflineIndicator: () => null }));
vi.mock('@/lib/offlineQueue', () => ({ offlineQueue: { hasPendingEdits: () => false } }));
vi.mock('./visualize/WidgetToolbar', () => ({
  WidgetToolbar: ({ config, onEditWidget }: { config: DashboardConfig; onEditWidget: (widget: Widget) => void }) => (
    <button type="button" onClick={() => onEditWidget(config.widgets[0])}>
      编辑图表
    </button>
  ),
}));
vi.mock('./visualize/DashboardCanvas', () => ({ DashboardCanvas: () => null }));
vi.mock('./visualize/GlobalFilterBar', () => ({ GlobalFilterBar: () => null }));
vi.mock('./visualize/DrillDownDrawer', () => ({ DrillDownDrawer: () => null }));
vi.mock('./visualize/ContainerConfigPanel', () => ({ ContainerConfigPanel: () => null }));
vi.mock('./visualize/TemplateLibraryDialog', () => ({ TemplateLibraryDialog: () => null }));

const originalTitle = '原始标题';
const widget: Widget = {
  id: 'kpi-1',
  type: 'kpi',
  title: originalTitle,
  config: { fieldId: '', aggregation: 'count' },
};
const initialConfig: MultiTabDashboardConfig = {
  activeTab: 'business',
  tabs: [
    { id: 'business', label: '业务分析', widgets: [widget], layout: [] },
    { id: 'personnel', label: '人员分析', widgets: [], layout: [] },
  ],
};
const puts: Array<{ url: string; config: MultiTabDashboardConfig; resolve: (response: Response) => void }> = [];
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  vi.useFakeTimers();
  puts.length = 0;
  useAppStore.setState({
    currentProject: {
      id: 'original-project',
      name: '项目',
      data: [{ id: 'r1' }],
      fields: [],
      members: [],
      views: [],
      currentView: '',
    },
    currentProjectId: 'original-project',
    currentUser: { id: 'user-1', name: '用户', email: 'user@example.test' },
    restoreSession: vi.fn().mockResolvedValue(undefined),
    viewMode: 'visualize',
    isLoading: false,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, options?: RequestInit) => {
      if (options?.method === 'PUT') {
        return new Promise<Response>((resolve) => {
          puts.push({ url, config: JSON.parse(String(options.body)).config, resolve });
        });
      }
      if (url.endsWith('/rows')) return Promise.resolve(json({ rows: [], total: 0 }));
      if (url === '/api/projects/next-project') {
        return Promise.resolve(
          json({ id: 'next-project', name: '下一个项目', fields: [], views: [], currentView: '' }),
        );
      }
      return Promise.resolve(json({ config: initialConfig }));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openChart() {
  const view = render(
    <ClientBody>
      <VisualizeView />
    </ClientBody>,
  );
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: '编辑图表' }));
  return view;
}

test('an unchanged chart does not write or block unload when navigating back', async () => {
  await openChart();
  fireEvent.popState(window);
  const unload = new Event('beforeunload', { cancelable: true });
  fireEvent(window, unload);
  expect(unload.defaultPrevented).toBe(false);
  expect(puts).toHaveLength(0);
});

test('back within the first 300ms sends the actual new chart value before router listeners', async () => {
  await openChart();
  fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '最新标题' } });
  const observeNavigation = vi.fn(() => {
    expect(puts).toHaveLength(1);
    expect(puts[0].config.tabs[0].widgets[0].title).toBe('最新标题');
  });
  window.addEventListener('popstate', observeNavigation);
  fireEvent.popState(window);
  window.removeEventListener('popstate', observeNavigation);
  expect(observeNavigation).toHaveBeenCalledOnce();
  expect(puts[0].url).toBe('/api/projects/original-project/visualize');
  await act(async () => {
    puts[0].resolve(json({ success: true }));
  });
  await act(async () => {
    vi.advanceTimersByTime(2_000);
  });
  expect(puts).toHaveLength(1);
});

test.each(['第二次修改', originalTitle])(
  'in-flight A is followed by navigation save B (%s), even after unmount',
  async (latestTitle) => {
    const view = await openChart();
    fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '请求A' } });
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(puts).toHaveLength(1);
    expect(puts[0].config.tabs[0].widgets[0].title).toBe('请求A');
    fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: latestTitle } });
    fireEvent.popState(window);
    expect(puts).toHaveLength(1);
    view.unmount();
    await act(async () => {
      puts[0].resolve(json({ success: true }));
    });
    expect(puts).toHaveLength(2);
    expect(puts[1].url).toBe('/api/projects/original-project/visualize');
    expect(puts[1].config.tabs[0].widgets[0].title).toBe(latestTitle);
    await act(async () => {
      puts[1].resolve(json({ success: true }));
    });
  },
);

test('clicking Done and immediately switching to Build flushes the second debounce before unmount', async () => {
  const view = await openChart();
  fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '切换前完成' } });
  fireEvent.click(screen.getByRole('button', { name: /^完成$/ }));
  expect(puts).toHaveLength(0);
  act(() => useAppStore.getState().setViewMode('build'));
  expect(puts).toHaveLength(1);
  expect(puts[0].config.tabs[0].widgets[0].title).toBe('切换前完成');
  view.unmount();
  await act(async () => {
    puts[0].resolve(json({ success: true }));
  });
  await act(async () => {
    vi.advanceTimersByTime(2_000);
  });
  expect(puts).toHaveLength(1);
});

test('switching projects saves the completed chart to its original project before replacing store state', async () => {
  const view = await openChart();
  fireEvent.change(screen.getByPlaceholderText('输入图表标题'), { target: { value: '旧项目最终值' } });
  fireEvent.click(screen.getByRole('button', { name: /^完成$/ }));
  await act(async () => {
    const switching = useAppStore.getState().switchProject('next-project');
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toBe('/api/projects/original-project/visualize');
    expect(puts[0].config.tabs[0].widgets[0].title).toBe('旧项目最终值');
    await switching;
  });
  expect(useAppStore.getState().currentProjectId).toBe('next-project');
  view.unmount();
  await act(async () => {
    puts[0].resolve(json({ success: true }));
  });
});
