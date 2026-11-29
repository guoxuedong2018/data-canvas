/**
 * Visualize 视图 - BI 分析看板
 * 支持用户自定义配置统计指标和图表
 * 支持业务分析和人员分析两个 Tab
 */

'use client';

import { Button } from '@/components/ui/button';
import { request, tokenManager } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { useUnsavedDraft } from '@/lib/unsavedDrafts';
import type { DashboardConfig, DashboardTabType, MultiTabDashboardConfig, Widget } from '@/types/visualize';
import { DEFAULT_MULTI_TAB_CONFIG } from '@/types/visualize';
import { BookTemplate, Check, Cloud, LayoutDashboard, Loader2, RotateCcw } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DashboardCanvas } from './visualize/DashboardCanvas';
import { GlobalFilterBar } from './visualize/GlobalFilterBar';
import { WidgetConfigPanel } from './visualize/WidgetConfigPanel';
import { WidgetToolbar } from './visualize/WidgetToolbar';

const ContainerConfigPanel = dynamic(() =>
  import('./visualize/ContainerConfigPanel').then((mod) => mod.ContainerConfigPanel),
);
const DrillDownDrawer = dynamic(() => import('./visualize/DrillDownDrawer').then((mod) => mod.DrillDownDrawer));
const TemplateLibraryDialog = dynamic(() =>
  import('./visualize/TemplateLibraryDialog').then((mod) => mod.TemplateLibraryDialog),
);

// Tab 配置
const TABS: Array<{ id: DashboardTabType; label: string }> = [
  { id: 'business', label: '业务分析' },
  { id: 'personnel', label: '人员分析' },
];

export function VisualizeView() {
  const { currentProject, currentUser } = useAppStore();

  // 多 Tab 看板配置状态
  const [multiTabConfig, setMultiTabConfig] = useState<MultiTabDashboardConfig>(DEFAULT_MULTI_TAB_CONFIG);
  const [activeTab, setActiveTab] = useState<DashboardTabType>('business');
  const [editingWidget, setEditingWidget] = useState<Widget | null>(null);
  const [drillDownState, setDrillDownState] = useState<{
    isOpen: boolean;
    title: string;
    rows: any[];
  }>({
    isOpen: false,
    title: '',
    rows: [],
  });
  // 保存状态：'idle' | 'saving' | 'saved' | 'error'
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isLoading, setIsLoading] = useState(false);
  const [templateLibraryOpen, setTemplateLibraryOpen] = useState(false);

  // 自动保存相关
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isInitializedRef = useRef(false);
  const lastSavedConfigRef = useRef(JSON.stringify(DEFAULT_MULTI_TAB_CONFIG));
  const saveQueuesRef = useRef(new Map<string, { promise: Promise<unknown>; configJson: string }>());
  const projectIdRef = useRef(currentProject?.id);
  projectIdRef.current = currentProject?.id;
  const latestConfigRef = useRef(multiTabConfig);
  latestConfigRef.current = multiTabConfig;
  const currentConfigJson = JSON.stringify(multiTabConfig);
  const queuedSave = saveQueuesRef.current.get(currentProject?.id || '');
  const clearDraft = useUnsavedDraft(
    !isLoading &&
      isInitializedRef.current &&
      (currentConfigJson !== lastSavedConfigRef.current ||
        Boolean(queuedSave && queuedSave.configJson !== currentConfigJson)),
    () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      void performSave(latestConfigRef.current);
    },
  );

  // 获取当前 Tab 的配置
  const getCurrentTabConfig = useCallback((): DashboardConfig => {
    const tab = multiTabConfig.tabs.find((t) => t.id === activeTab);
    return tab
      ? { widgets: tab.widgets, layout: tab.layout, globalFilters: tab.globalFilters }
      : { widgets: [], layout: [] };
  }, [multiTabConfig, activeTab]);

  // 处理钻取
  const handleDrillDown = (title: string, rows: any[]) => {
    setDrillDownState({
      isOpen: true,
      title,
      rows,
    });
  };

  // 从 API 加载看板配置
  const loadDashboardConfig = useCallback(async () => {
    if (!currentProject || !currentUser) return;

    setIsLoading(true);
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(`/api/projects/${currentProject.id}/visualize`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (response.ok) {
        const data = await response.json();
        let loadedConfig: MultiTabDashboardConfig = DEFAULT_MULTI_TAB_CONFIG;
        // 兼容旧格式（单 Tab）和新格式（多 Tab）
        if (data.config) {
          if (data.config.tabs) {
            // 新的多 Tab 格式
            loadedConfig = data.config;
            setActiveTab(data.config.activeTab || 'business');
          } else if (data.config.widgets) {
            // 旧格式，迁移到业务分析 Tab
            loadedConfig = {
              activeTab: 'business',
              tabs: [
                { id: 'business', label: '业务分析', widgets: data.config.widgets, layout: data.config.layout },
                { id: 'personnel', label: '人员分析', widgets: [], layout: [] },
              ],
            };
            setActiveTab('business');
          }
        }
        latestConfigRef.current = loadedConfig;
        lastSavedConfigRef.current = JSON.stringify(loadedConfig);
        setMultiTabConfig(loadedConfig);
      }
    } catch (error) {
      console.error('Failed to load dashboard config:', error);
    } finally {
      setIsLoading(false);
      isInitializedRef.current = true;
    }
  }, [currentProject?.id, currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 组件挂载或项目切换时加载配置
  useEffect(() => {
    loadDashboardConfig();
  }, [loadDashboardConfig]);

  // 处理多 Tab 配置变化（用于模板导入）
  const handleMultiTabConfigChange = useCallback((newConfig: MultiTabDashboardConfig) => {
    setMultiTabConfig(newConfig);
  }, []);

  // 切换 Tab
  const handleTabChange = (tabId: DashboardTabType) => {
    setActiveTab(tabId);
    setMultiTabConfig((prev) => ({
      ...prev,
      activeTab: tabId,
    }));
  };

  // 执行保存操作
  const performSave = useCallback(
    async (configToSave: MultiTabDashboardConfig) => {
      if (!currentProject || !currentUser) return;

      const projectId = currentProject.id;
      const configJson = JSON.stringify(configToSave);
      const previous = saveQueuesRef.current.get(projectId);
      if ((!previous && configJson === lastSavedConfigRef.current) || previous?.configJson === configJson) return;

      clearDraft();
      setSaveStatus('saving');
      const write = () =>
        request(`/projects/${projectId}/visualize`, {
          method: 'PUT',
          body: JSON.stringify({
            config: configToSave,
          }),
        });
      const promise = previous ? previous.promise.catch(() => undefined).then(write) : write();
      saveQueuesRef.current.set(projectId, { promise, configJson });
      try {
        await promise;
        if (projectIdRef.current !== projectId || saveQueuesRef.current.get(projectId)?.promise !== promise) return;
        lastSavedConfigRef.current = configJson;
        setSaveStatus('saved');
        // 3秒后恢复为 idle 状态
        setTimeout(() => setSaveStatus('idle'), 3000);
      } catch (error) {
        if (projectIdRef.current !== projectId || saveQueuesRef.current.get(projectId)?.promise !== promise) return;
        console.error('Failed to save dashboard config:', error);
        setSaveStatus('error');
        // 显示错误通知
        try {
          const { notify } = await import('@/lib/notify');
          notify.error('自动保存失败，请检查网络');
        } catch {}
        // 5秒后恢复为 idle 状态
        setTimeout(() => setSaveStatus('idle'), 5000);
      } finally {
        if (saveQueuesRef.current.get(projectId)?.promise === promise) saveQueuesRef.current.delete(projectId);
      }
    },
    [currentProject, currentUser, clearDraft],
  );

  // The widget's navigation flush must issue its write before the route changes,
  // rather than waiting for React state and the dashboard's second debounce.
  const handleConfigChange = useCallback(
    (newConfig: DashboardConfig, immediate = false) => {
      const next = {
        ...latestConfigRef.current,
        tabs: latestConfigRef.current.tabs.map((tab) =>
          tab.id === activeTab
            ? { ...tab, widgets: newConfig.widgets, layout: newConfig.layout, globalFilters: newConfig.globalFilters }
            : tab,
        ),
      };
      latestConfigRef.current = next;
      setMultiTabConfig(next);
      if (immediate) {
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        void performSave(next);
      }
    },
    [activeTab, performSave],
  );

  // 自动保存：监听配置变化
  useEffect(() => {
    if (!isInitializedRef.current || !currentProject || !currentUser) return;

    // 清除之前的定时器
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    // 设置新的 debounce 定时器（1.5秒后自动保存）
    autoSaveTimerRef.current = setTimeout(() => {
      performSave(multiTabConfig);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [multiTabConfig, performSave, currentProject, currentUser]);

  // 重置看板（重置当前 Tab）
  const handleReset = () => {
    setMultiTabConfig((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) => (tab.id === activeTab ? { ...tab, widgets: [], layout: [] } : tab)),
    }));
  };

  // 编辑 Widget
  const handleEditWidget = useCallback((widget: Widget) => {
    setEditingWidget(widget);
  }, []);

  // 关闭配置面板
  const handleClosePanel = useCallback(() => {
    setEditingWidget(null);
  }, []);

  // 无项目或无数据时的空状态
  if (!currentProject) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="text-center">
          <LayoutDashboard className="w-16 h-16 mx-auto text-gray-400 mb-4" />
          <p className="text-lg text-gray-600 dark:text-gray-400 mb-2">请先选择一个项目</p>
        </div>
      </div>
    );
  }

  if (currentProject.data.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="text-center">
          <LayoutDashboard className="w-16 h-16 mx-auto text-gray-400 mb-4" />
          <p className="text-lg text-gray-600 dark:text-gray-400 mb-2">暂无数据可视化</p>
          <p className="text-sm text-gray-500">在 Build 模式下添加数据后，即可在此配置分析看板</p>
        </div>
      </div>
    );
  }

  // 加载中状态
  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500">加载看板配置...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-950 overflow-hidden">
      {/* 顶部工具栏 */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
        <div className="flex items-center justify-between">
          {/* 左侧：Tab 切换 + 添加图表 + 模板库 + 重置 */}
          <div className="flex items-center gap-3">
            <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                    activeTab === tab.id
                      ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="w-px h-6 bg-gray-200 dark:bg-gray-700" />

            <WidgetToolbar
              config={getCurrentTabConfig()}
              onConfigChange={handleConfigChange}
              onEditWidget={handleEditWidget}
            />

            {/* 模板库入口 */}
            <Button variant="outline" size="sm" onClick={() => setTemplateLibraryOpen(true)} className="gap-1.5">
              <BookTemplate className="h-4 w-4" />
              模板库
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              className="gap-2"
              disabled={getCurrentTabConfig().widgets.length === 0}
            >
              <RotateCcw className="w-4 h-4" />
              重置
            </Button>
          </div>

          {/* 右侧：保存状态 */}
          <div className="flex items-center gap-1.5 text-sm">
            {saveStatus === 'saving' && (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                <span className="text-blue-600 dark:text-blue-400">保存中...</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <>
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-green-600 dark:text-green-400">已保存</span>
              </>
            )}
            {saveStatus === 'error' && (
              <>
                <Cloud className="w-4 h-4 text-red-500" />
                <span className="text-red-600 dark:text-red-400">保存失败</span>
              </>
            )}
            {saveStatus === 'idle' && (
              <>
                <Cloud className="w-4 h-4 text-gray-400" />
                <span className="text-gray-400">自动保存</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 全局筛选器 */}
      <GlobalFilterBar
        filters={getCurrentTabConfig().globalFilters || []}
        onFiltersChange={(newFilters) => {
          const currentConfig = getCurrentTabConfig();
          handleConfigChange({ ...currentConfig, globalFilters: newFilters });
        }}
        fields={currentProject?.fields || []}
        rows={currentProject?.data || []}
        members={currentProject?.members}
      />

      {/* 看板画布 */}
      <div className="flex-1 overflow-hidden">
        <DashboardCanvas
          config={getCurrentTabConfig()}
          onConfigChange={handleConfigChange}
          onEditWidget={handleEditWidget}
          onDrillDown={handleDrillDown}
          isEditing={true}
          globalFilters={getCurrentTabConfig().globalFilters}
        />
      </div>

      {/* Widget 配置面板 - 根据类型显示不同面板 */}
      {editingWidget?.type === 'container' ? (
        <ContainerConfigPanel
          widget={editingWidget}
          config={getCurrentTabConfig()}
          onConfigChange={handleConfigChange}
          onClose={handleClosePanel}
        />
      ) : (
        <WidgetConfigPanel
          widget={editingWidget}
          config={getCurrentTabConfig()}
          onConfigChange={handleConfigChange}
          onClose={handleClosePanel}
        />
      )}

      {/* 钻取详情抽屉 */}
      {drillDownState.isOpen && (
        <DrillDownDrawer
          isOpen={drillDownState.isOpen}
          onClose={() => setDrillDownState((prev) => ({ ...prev, isOpen: false }))}
          title={drillDownState.title}
          rows={drillDownState.rows}
          fields={currentProject?.fields || []}
          projectId={currentProject?.id}
        />
      )}

      {/* 模板库对话框 */}
      {templateLibraryOpen && (
        <TemplateLibraryDialog
          open={templateLibraryOpen}
          onOpenChange={setTemplateLibraryOpen}
          config={multiTabConfig}
          fields={currentProject?.fields || []}
          onConfigChange={handleMultiTabConfigChange}
          projectId={currentProject?.id}
          projectName={currentProject?.name}
        />
      )}
    </div>
  );
}
