/**
 * Widget 配置面板
 * 右侧抽屉，配置 Widget 的数据源和显示选项
 */

'use client';

import { useState, useEffect } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAppStore } from '@/lib/store';
import { getAggregationLabel, isNumericAggregationValid, toLabel } from '@/lib/aggregation';
import { getFilterInputType } from '@/lib/filterRules';
import type { Widget, WidgetConfig, AggregationType, DashboardConfig, WidgetFilter } from '@/types/visualize';

interface WidgetConfigPanelProps {
  widget: Widget | null;
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onClose: () => void;
}

const AGGREGATION_OPTIONS: AggregationType[] = ['count', 'distinct', 'sum', 'avg', 'min', 'max'];

export function WidgetConfigPanel({
  widget,
  config,
  onConfigChange,
  onClose,
}: WidgetConfigPanelProps) {
  const fields = useAppStore((state) => state.currentProject?.fields || []);
  const rows = useAppStore((state) => state.currentProject?.data || []);
  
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

  if (!widget || !localConfig) {
    return null;
  }

  // 更新 Widget 配置
  const updateWidget = (updates: Partial<Widget>) => {
    const updatedWidgets = config.widgets.map((w) =>
      w.id === widget.id ? { ...w, ...updates } : w
    );
    onConfigChange({ ...config, widgets: updatedWidgets });
  };

  // 保存配置
  const handleSave = () => {
    updateWidget({
      title: localTitle,
      config: localConfig,
    });
    onClose();
  };

  // 更新本地配置
  const updateLocalConfig = (updates: Partial<WidgetConfig>) => {
    setLocalConfig((prev) => (prev ? { ...prev, ...updates } : null));
  };

  // Filter handlers
  const addFilter = () => {
    if (!localConfig) return;
    const newFilter: WidgetFilter = {
      id: crypto.randomUUID(),
      fieldId: fields[0]?.id || '',
      operator: 'eq',
      value: '',
      logic: 'and',
    };
    updateLocalConfig({
      filters: [...(localConfig.filters || []), newFilter],
    });
  };

  const removeFilter = (index: number) => {
    if (!localConfig?.filters) return;
    const newFilters = [...localConfig.filters];
    newFilters.splice(index, 1);
    updateLocalConfig({ filters: newFilters });
  };

  const updateFilter = (index: number, updates: Partial<WidgetFilter>) => {
    if (!localConfig?.filters) return;
    const newFilters = [...localConfig.filters];
    newFilters[index] = { ...newFilters[index], ...updates };
    updateLocalConfig({ filters: newFilters });
  };

  // Render Filters
  const renderFilterConfig = () => {
    if (!localConfig) return null;
    
    return (
      <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            数据筛选
          </label>
          <Button variant="outline" size="sm" onClick={addFilter} className="h-7 px-2">
            <Plus className="w-3 h-3 mr-1" />
            添加条件
          </Button>
        </div>
        
        <div className="space-y-3">
          {localConfig.filters?.map((filter, index) => {
             const uniqueValues = Array.from(new Set(rows.map(r => toLabel(r[filter.fieldId])))).sort();
             
             return (
              <div key={filter.id || index} className="bg-gray-50 dark:bg-gray-800 p-3 rounded-md space-y-2 relative group">
                <button
                  onClick={() => removeFilter(index)}
                  className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
  
                {index > 0 && (
                  <div className="flex items-center gap-2 mb-2">
                     <span className="text-xs text-gray-500">关系:</span>
                     <div className="flex bg-white dark:bg-gray-900 rounded border p-0.5">
                       <button
                         className={`px-2 py-0.5 text-xs rounded ${filter.logic === 'and' ? 'bg-blue-100 text-blue-600' : 'text-gray-500'}`}
                         onClick={() => updateFilter(index, { logic: 'and' })}
                       >
                         且 (AND)
                       </button>
                       <button
                         className={`px-2 py-0.5 text-xs rounded ${filter.logic === 'or' ? 'bg-blue-100 text-blue-600' : 'text-gray-500'}`}
                         onClick={() => updateFilter(index, { logic: 'or' })}
                       >
                         或 (OR)
                       </button>
                     </div>
                  </div>
                )}
  
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={filter.fieldId}
                    onValueChange={(val) => updateFilter(index, { fieldId: val, value: '' })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="字段" />
                    </SelectTrigger>
                    <SelectContent>
                      {fields.map(f => (
                        <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
  
                  <Select
                    value={filter.operator}
                    onValueChange={(val) => updateFilter(index, { operator: val as any })}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="操作符" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="eq">等于</SelectItem>
                      <SelectItem value="ne">不等于</SelectItem>
                      <SelectItem value="contains">包含</SelectItem>
                      <SelectItem value="not_contains">不包含</SelectItem>
                      <SelectItem value="gt">大于</SelectItem>
                      <SelectItem value="lt">小于</SelectItem>
                      <SelectItem value="gte">大于等于</SelectItem>
                      <SelectItem value="lte">小于等于</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
  
                <div>
                  {(() => {
                    const field = fields.find(f => f.id === filter.fieldId);
                    const inputType = field ? getFilterInputType(field, rows) : 'text';

                    if (inputType === 'select') {
                      return (
                        <Select
                          value={String(filter.value)}
                          onValueChange={(val) => updateFilter(index, { value: val })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="选择值" />
                          </SelectTrigger>
                          <SelectContent>
                            {uniqueValues.slice(0, 100).map((v, i) => (
                              <SelectItem key={i} value={String(v)}>{String(v)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      );
                    } else if (inputType === 'number') {
                      return (
                        <Input
                          type="number"
                          className="h-8 text-xs"
                          placeholder="输入数值"
                          value={String(filter.value || '')}
                          onChange={(e) => updateFilter(index, { value: e.target.value })}
                        />
                      );
                    } else {
                      return (
                        <Input
                          className="h-8 text-xs"
                          placeholder="输入文本"
                          value={String(filter.value || '')}
                          onChange={(e) => updateFilter(index, { value: e.target.value })}
                        />
                      );
                    }
                  })()}
                </div>
              </div>
             );
          })}
          
          {(!localConfig.filters || localConfig.filters.length === 0) && (
            <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded">
              暂无筛选条件
            </div>
          )}
        </div>
      </div>
    );
  };

  // 获取 Y 轴字段（用于验证聚合方式）
  const yAxisField = fields.find((f) => f.id === localConfig.fieldId);

  // 根据图表类型渲染不同的配置
  const renderChartConfig = () => {
    switch (widget.type) {
      case 'kpi':
        return renderKpiConfig();
      case 'bar':
      case 'line':
        return renderAxisChartConfig();
      case 'pie':
        return renderPieConfig();
      case 'table':
        return renderTableConfig();
      default:
        return null;
    }
  };

  // KPI 卡片配置
  const renderKpiConfig = () => (
    <>
      {/* 统计字段 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          统计字段
        </label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          对此字段进行聚合统计
        </p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          聚合方式
        </label>
        <Select
          value={localConfig.aggregation}
          onValueChange={(value) => updateLocalConfig({ aggregation: value as AggregationType })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AGGREGATION_OPTIONS.map((agg) => {
              const isValid = isNumericAggregationValid(yAxisField, agg);
              return (
                <SelectItem
                  key={agg}
                  value={agg}
                  disabled={!isValid && agg !== 'count' && agg !== 'distinct'}
                >
                  {getAggregationLabel(agg)}
                  {!isValid && agg !== 'count' && agg !== 'distinct' && (
                    <span className="text-xs text-gray-400 ml-2">(需数字字段)</span>
                  )}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* 前缀后缀 */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
            前缀
          </label>
          <Input
            value={localConfig.prefix || ''}
            onChange={(e) => updateLocalConfig({ prefix: e.target.value })}
            placeholder="如 ¥"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
            后缀
          </label>
          <Input
            value={localConfig.suffix || ''}
            onChange={(e) => updateLocalConfig({ suffix: e.target.value })}
            placeholder="如 %"
          />
        </div>
      </div>
    </>
  );

  // 柱状图/折线图配置（X轴 + Y轴）
  const renderAxisChartConfig = () => (
    <>
      {/* X 轴 - 维度 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          X 轴（维度）
        </label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分类字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择分类字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
                <span className="text-xs text-gray-400 ml-2">({field.type})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          按此字段分组，作为图表的分类轴
        </p>
      </div>

      {/* Y 轴 - 度量 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          Y 轴（度量）
        </label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择数值字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择数值字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
                <span className="text-xs text-gray-400 ml-2">({field.type})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          对此字段进行聚合计算，作为图表的数值轴
        </p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          聚合方式
        </label>
        <Select
          value={localConfig.aggregation}
          onValueChange={(value) => updateLocalConfig({ aggregation: value as AggregationType })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AGGREGATION_OPTIONS.map((agg) => {
              const isValid = isNumericAggregationValid(yAxisField, agg);
              return (
                <SelectItem
                  key={agg}
                  value={agg}
                  disabled={!isValid && agg !== 'count' && agg !== 'distinct'}
                >
                  {getAggregationLabel(agg)}
                  {!isValid && agg !== 'count' && agg !== 'distinct' && (
                    <span className="text-xs text-gray-400 ml-2">(需数字字段)</span>
                  )}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* 显示选项 */}
      <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            显示图例
          </label>
          <Switch
            checked={localConfig.showLegend !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLegend: checked })}
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            显示数据标签
          </label>
          <Switch
            checked={localConfig.showLabel !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLabel: checked })}
          />
        </div>
      </div>
    </>
  );

  // 饼图配置
  const renderPieConfig = () => (
    <>
      {/* 分类维度 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          分类维度
        </label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分类字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择分类字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          按此字段分类，每个值对应一个扇区
        </p>
      </div>

      {/* 数值度量 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          数值度量
        </label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择数值字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择数值字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          对此字段聚合计算，决定扇区大小
        </p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          聚合方式
        </label>
        <Select
          value={localConfig.aggregation}
          onValueChange={(value) => updateLocalConfig({ aggregation: value as AggregationType })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AGGREGATION_OPTIONS.map((agg) => {
              const isValid = isNumericAggregationValid(yAxisField, agg);
              return (
                <SelectItem
                  key={agg}
                  value={agg}
                  disabled={!isValid && agg !== 'count' && agg !== 'distinct'}
                >
                  {getAggregationLabel(agg)}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* 显示选项 */}
      <div className="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            显示图例
          </label>
          <Switch
            checked={localConfig.showLegend !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLegend: checked })}
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
            显示百分比标签
          </label>
          <Switch
            checked={localConfig.showLabel !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLabel: checked })}
          />
        </div>
      </div>
    </>
  );

  // 表格配置
  const renderTableConfig = () => (
    <>
      {/* 分组字段 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          分组字段（行）
        </label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分组字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择分组字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          按此字段分组，每个值对应一行
        </p>
      </div>

      {/* 统计字段 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          统计字段（值）
        </label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择统计字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>选择统计字段</SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">
          对此字段进行聚合计算
        </p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          聚合方式
        </label>
        <Select
          value={localConfig.aggregation}
          onValueChange={(value) => updateLocalConfig({ aggregation: value as AggregationType })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AGGREGATION_OPTIONS.map((agg) => {
              const isValid = isNumericAggregationValid(yAxisField, agg);
              return (
                <SelectItem
                  key={agg}
                  value={agg}
                  disabled={!isValid && agg !== 'count' && agg !== 'distinct'}
                >
                  {getAggregationLabel(agg)}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>
    </>
  );

  // 获取图表类型名称
  const getWidgetTypeName = () => {
    const names: Record<string, string> = {
      kpi: 'KPI 卡片',
      bar: '柱状图',
      line: '折线图',
      pie: '饼图',
      table: '数据表',
    };
    return names[widget.type] || widget.type;
  };

  return (
    <div className="fixed right-0 top-0 h-full w-80 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 shadow-xl z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <div>
          <h3 className="font-medium text-gray-900 dark:text-gray-100">配置图表</h3>
          <p className="text-xs text-gray-500">{getWidgetTypeName()}</p>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4 space-y-5">
        {/* 标题 */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
            图表标题
          </label>
          <Input
            value={localTitle}
            onChange={(e) => setLocalTitle(e.target.value)}
            placeholder="输入图表标题"
          />
        </div>

        {/* 根据图表类型渲染不同配置 */}
        {renderChartConfig()}

        {/* 筛选条件 */}
        {renderFilterConfig()}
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
