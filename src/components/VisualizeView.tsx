/**
 * Visualize 视图 - BI 分析看板
 * 支持用户自定义配置统计指标和图表
 */

'use client';

import { useState, useEffect, useCallback } from 'react';
import { LayoutDashboard, Save, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import { DashboardCanvas } from './visualize/DashboardCanvas';
import { WidgetToolbar } from './visualize/WidgetToolbar';
import { WidgetConfigPanel } from './visualize/WidgetConfigPanel';
import { DrillDownDrawer } from './visualize/DrillDownDrawer';
import type { DashboardConfig, Widget } from '@/types/visualize';

// 默认看板配置
const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  widgets: [],
  layout: [],
};

export function VisualizeView() {
  const { currentProject, currentUser, rowsPagination, loadAllRows } = useAppStore();
  
  // 看板配置状态
  const [dashboardConfig, setDashboardConfig] = useState<DashboardConfig>(DEFAULT_DASHBOARD_CONFIG);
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
  const [hasChanges, setHasChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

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
      const response = await fetch(`/api/projects/${currentProject.id}/visualize`, {
        headers: { 'x-user-id': currentUser.id },
      });
      
      if (response.ok) {
        const data = await response.json();
        if (data.config && data.config.widgets) {
          setDashboardConfig(data.config);
        } else {
          setDashboardConfig(DEFAULT_DASHBOARD_CONFIG);
        }
      }
    } catch (error) {
      console.error('Failed to load dashboard config:', error);
    } finally {
      setIsLoading(false);
      setHasChanges(false);
    }
  }, [currentProject?.id, currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 组件挂载或项目切换时加载配置
  useEffect(() => {
    loadDashboardConfig();
  }, [loadDashboardConfig]);

  // P0: 可视化视图需要完整数据，自动加载剩余行
  useEffect(() => {
    if (rowsPagination.hasMore && !rowsPagination.isLoadingMore) {
      loadAllRows();
    }
  }, [rowsPagination.hasMore, rowsPagination.isLoadingMore, loadAllRows]);

  // 处理配置变化
  const handleConfigChange = useCallback((newConfig: DashboardConfig) => {
    setDashboardConfig(newConfig);
    setHasChanges(true);
  }, []);

  // 保存看板配置
  const handleSave = async () => {
    if (!currentProject || !currentUser) return;
    
    setIsSaving(true);
    try {
      // 调用 API 保存配置
      const response = await fetch(`/api/projects/${currentProject.id}/visualize`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser.id,
          config: dashboardConfig,
        }),
      });

      if (response.ok) {
        setHasChanges(false);
        // 显示成功通知
        try {
          const { notify } = await import('@/lib/notify');
          notify.success('看板配置已保存');
        } catch {}
      } else {
        throw new Error('保存失败');
      }
    } catch (error) {
      console.error('Failed to save dashboard config:', error);
      try {
        const { notify } = await import('@/lib/notify');
        notify.error('保存失败，请重试');
      } catch {}
    } finally {
      setIsSaving(false);
    }
  };

  // 重置看板
  const handleReset = () => {
    setDashboardConfig(DEFAULT_DASHBOARD_CONFIG);
    setHasChanges(true);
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
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              分析看板
            </h2>
            <WidgetToolbar
              config={dashboardConfig}
              onConfigChange={handleConfigChange}
              onEditWidget={handleEditWidget}
            />
          </div>

          <div className="flex items-center gap-2">
            {hasChanges && (
              <span className="text-sm text-amber-600 dark:text-amber-400 mr-2">
                有未保存的更改
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              className="gap-2"
              disabled={dashboardConfig.widgets.length === 0}
            >
              <RotateCcw className="w-4 h-4" />
              重置
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              className="gap-2"
              disabled={!hasChanges || isSaving}
            >
              <Save className="w-4 h-4" />
              {isSaving ? '保存中...' : '保存'}
            </Button>
          </div>
        </div>
      </div>

      {/* 看板画布 */}
      <div className="flex-1 overflow-hidden">
        <DashboardCanvas
          config={dashboardConfig}
          onConfigChange={handleConfigChange}
          onEditWidget={handleEditWidget}
          onDrillDown={handleDrillDown}
          isEditing={true}
        />
      </div>

      {/* Widget 配置面板 */}
      <WidgetConfigPanel
        widget={editingWidget}
        config={dashboardConfig}
        onConfigChange={handleConfigChange}
        onClose={handleClosePanel}
      />

      {/* 钻取详情抽屉 */}
      <DrillDownDrawer
        isOpen={drillDownState.isOpen}
        onClose={() => setDrillDownState(prev => ({ ...prev, isOpen: false }))}
        title={drillDownState.title}
        rows={drillDownState.rows}
        fields={currentProject?.fields || []}
      />
    </div>
  );
}
