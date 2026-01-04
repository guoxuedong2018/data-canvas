/**
 * ContainerConfigPanel - 容器配置面板
 * 
 * 配置容器的筛选条件和关联的 Widget
 */

'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Plus, Filter, Box, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import { FilterConditionList, createNewFilter } from '@/components/FilterConditionList';
import type { Widget, WidgetConfig, DashboardConfig, WidgetFilter } from '@/types/visualize';

interface ContainerConfigPanelProps {
  widget: Widget | null;
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onClose: () => void;
}

// Widget 类型标签映射
const WIDGET_TYPE_LABELS: Record<string, string> = {
  kpi: 'KPI',
  bar: '柱状图',
  line: '折线图',
  pie: '饼图',
  table: '数据表',
  'comparison-table': '对比表',
  'aggregation-table': '聚合表',
  container: '容器',
};

export function ContainerConfigPanel({
  widget,
  config,
  onConfigChange,
  onClose,
}: ContainerConfigPanelProps) {
  const fields = useAppStore((state) => state.currentProject?.fields || []);
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const members = useAppStore((state) => state.currentProject?.members || []);

  // 本地编辑状态
  const [localTitle, setLocalTitle] = useState('');
  const [localConfig, setLocalConfig] = useState<WidgetConfig | null>(null);

  // 同步 widget 到本地状态
  useEffect(() => {
    if (widget) {
      setLocalTitle(widget.title);
      setLocalConfig({ ...widget.config });
    }
  }, [widget]);

  // 获取可关联的 Widget 列表（排除自身和其他容器）
  const availableWidgets = useMemo(() => {
    return config.widgets.filter(w => 
      w.id !== widget?.id && 
      w.type !== 'container'
    );
  }, [config.widgets, widget?.id]);

  // 获取已关联的 Widget ID 集合
  const selectedWidgetIds = useMemo(() => {
    return new Set(localConfig?.containerWidgetIds || []);
  }, [localConfig?.containerWidgetIds]);

  // 更新本地配置
  const updateLocalConfig = (updates: Partial<WidgetConfig>) => {
    if (!localConfig) return;
    const newConfig = { ...localConfig, ...updates };
    setLocalConfig(newConfig);
  };

  // 保存配置
  const handleSave = () => {
    if (!widget || !localConfig) return;
    
    const updatedWidgets = config.widgets.map(w =>
      w.id === widget.id 
        ? { ...w, title: localTitle, config: localConfig } 
        : w
    );
    onConfigChange({ ...config, widgets: updatedWidgets });
    onClose();
  };

  // 更新筛选条件
  const handleFiltersChange = (filters: WidgetFilter[]) => {
    updateLocalConfig({ containerFilters: filters });
  };

  // 添加筛选条件
  const handleAddFilter = () => {
    const newFilter = createNewFilter(fields);
    const currentFilters = localConfig?.containerFilters || [];
    updateLocalConfig({ containerFilters: [...currentFilters, newFilter] });
  };

  // 切换 Widget 关联状态
  const toggleWidgetSelection = (widgetId: string) => {
    const currentIds = localConfig?.containerWidgetIds || [];
    const newIds = selectedWidgetIds.has(widgetId)
      ? currentIds.filter((id: string) => id !== widgetId)
      : [...currentIds, widgetId];
    
    updateLocalConfig({ containerWidgetIds: newIds });
  };

  // 全选/取消全选
  const toggleSelectAll = () => {
    const allSelected = availableWidgets.every(w => selectedWidgetIds.has(w.id));
    const newIds = allSelected ? [] : availableWidgets.map(w => w.id);
    updateLocalConfig({ containerWidgetIds: newIds });
  };

  if (!widget || !localConfig) return null;

  const containerFilters = localConfig.containerFilters || [];

  return (
    <div className="fixed right-0 top-0 h-full w-96 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 shadow-xl z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-2">
          <Box className="w-5 h-5 text-purple-500" />
          <span className="font-semibold">容器配置</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-5 h-5" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-6">
          {/* 容器标题 */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              容器名称
            </label>
            <Input
              value={localTitle}
              onChange={(e) => setLocalTitle(e.target.value)}
              placeholder="输入容器名称"
            />
          </div>

          {/* 筛选条件 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <Filter className="w-4 h-4" />
                筛选条件
              </label>
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddFilter}
                className="h-7 text-xs"
              >
                <Plus className="w-3 h-3 mr-1" />
                添加条件
              </Button>
            </div>
            
            <p className="text-xs text-gray-500">
              关联的图表将自动继承这些筛选条件
            </p>

            <FilterConditionList
              fields={fields}
              rows={rows}
              filters={containerFilters}
              members={members}
              onFiltersChange={handleFiltersChange}
              showEmptyState={true}
            />
          </div>

          {/* 关联 Widget */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                <Box className="w-4 h-4" />
                关联图表
                <Badge variant="secondary" className="text-xs">
                  {selectedWidgetIds.size}/{availableWidgets.length}
                </Badge>
              </label>
              {availableWidgets.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={toggleSelectAll}
                  className="h-7 text-xs"
                >
                  {availableWidgets.every(w => selectedWidgetIds.has(w.id)) ? '取消全选' : '全选'}
                </Button>
              )}
            </div>

            <p className="text-xs text-gray-500">
              选择要应用筛选条件的图表
            </p>

            {availableWidgets.length === 0 ? (
              <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded-md">
                暂无可关联的图表
              </div>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {availableWidgets.map((w) => (
                  <div
                    key={w.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      selectedWidgetIds.has(w.id)
                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                        : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                    }`}
                    onClick={() => toggleWidgetSelection(w.id)}
                  >
                    {/* 自定义复选框 */}
                    <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                      selectedWidgetIds.has(w.id)
                        ? 'border-purple-500 bg-purple-500'
                        : 'border-gray-300 dark:border-gray-600'
                    }`}>
                      {selectedWidgetIds.has(w.id) && (
                        <Check className="w-3 h-3 text-white" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {w.title || '未命名图表'}
                      </div>
                      <div className="text-xs text-gray-500">
                        {WIDGET_TYPE_LABELS[w.type] || w.type}
                        {w.config.filters && w.config.filters.length > 0 && (
                          <span className="ml-2 text-blue-500">
                            +{w.config.filters.length} 筛选
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          取消
        </Button>
        <Button onClick={handleSave}>
          保存
        </Button>
      </div>
    </div>
  );
}
