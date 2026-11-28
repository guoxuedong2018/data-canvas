/**
 * Widget 配置面板
 * 右侧抽屉，配置 Widget 的数据源和显示选项
 */

'use client';

import { FilterConditionList, createNewFilter } from '@/components/FilterConditionList';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { getAggregationLabel, isNumericAggregationValid } from '@/lib/aggregation';
import { useAppStore } from '@/lib/store';
import { useUnsavedDraft } from '@/lib/unsavedDrafts';
import type {
  AggregationRule,
  AggregationRuleType,
  AggregationType,
  DashboardConfig,
  Widget,
  WidgetConfig,
  WidgetFilter,
} from '@/types/visualize';
import { Info, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// 聚合规则类型选项
const AGGREGATION_RULE_TYPES: { value: AggregationRuleType; label: string; hint: string; example: string }[] = [
  { value: 'exact', label: '精确匹配', hint: '手动选择要聚合的具体值', example: '选择 "3分"、"2分" 聚合为 "高分"' },
  {
    value: 'prefix',
    label: '前缀匹配',
    hint: '匹配以指定文本开头的所有值',
    example: '前缀 "需求" 匹配 "需求-其他" 等',
  },
  {
    value: 'suffix',
    label: '后缀匹配',
    hint: '匹配以指定文本结尾的所有值',
    example: '后缀 "-错误" 匹配 "逻辑-错误" 等',
  },
  {
    value: 'contains',
    label: '包含匹配',
    hint: '匹配包含指定文本的所有值',
    example: '包含 "满足度" 匹配 "需求满足度" 等',
  },
  { value: 'regex', label: '正则匹配', hint: '使用正则表达式灵活匹配', example: '正则 "^问题.*错误$" 匹配对应值' },
  { value: 'range', label: '数值范围', hint: '匹配数值在指定范围内的值', example: '范围 80~100 匹配 "85"、"90" 等' },
];

interface WidgetConfigPanelProps {
  widget: Widget | null;
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig, immediate?: boolean) => void;
  onClose: () => void;
}

const AGGREGATION_OPTIONS: AggregationType[] = ['count', 'distinct', 'sum', 'avg', 'min', 'max'];

export function WidgetConfigPanel({ widget, config, onConfigChange, onClose }: WidgetConfigPanelProps) {
  const fields = useAppStore((state) => state.currentProject?.fields || []);
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const members = useAppStore((state) => state.currentProject?.members || []);

  const [localTitle, setLocalTitle] = useState('');
  const [localConfig, setLocalConfig] = useState<WidgetConfig | null>(null);
  const savedWidget = config.widgets.find((w) => w.id === widget?.id);
  const clearDraft = useUnsavedDraft(
    Boolean(
      savedWidget &&
        localConfig &&
        (savedWidget.title !== localTitle || JSON.stringify(savedWidget.config) !== JSON.stringify(localConfig)),
    ),
    () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      performAutoSave(true);
    },
  );
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (widget) {
      setLocalTitle(widget.title);
      setLocalConfig({ ...widget.config });
    }

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [widget]);

  const performAutoSave = useCallback(
    (immediate = false) => {
      if (!widget || !localConfig) return;
      if (
        !savedWidget ||
        (savedWidget.title === localTitle && JSON.stringify(savedWidget.config) === JSON.stringify(localConfig))
      )
        return;

      const updatedWidgets = config.widgets.map((w) =>
        w.id === widget.id ? { ...w, title: localTitle, config: localConfig } : w,
      );
      if (immediate) onConfigChange({ ...config, widgets: updatedWidgets }, true);
      else onConfigChange({ ...config, widgets: updatedWidgets });
      clearDraft();
    },
    [widget, localTitle, localConfig, config, onConfigChange, savedWidget, clearDraft],
  );

  useEffect(() => {
    if (!widget || !localConfig) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      performAutoSave();
    }, 300);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [localTitle, localConfig, performAutoSave, widget]);

  const aggregationSourceFieldId = localConfig?.aggregationSourceFieldId;
  const aggregationSourceField = aggregationSourceFieldId
    ? fields.find((f) => f.id === aggregationSourceFieldId)
    : null;
  const aggregationSourceFieldValues = useMemo(() => {
    // 优先使用字段配置的 options（这是规则匹配的基准）
    if (aggregationSourceField?.config?.options && aggregationSourceField.config.options.length > 0) {
      return [...aggregationSourceField.config.options].sort((a: string, b: string) => {
        const na = Number.parseFloat(a);
        const nb = Number.parseFloat(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
        return a.localeCompare(b);
      });
    }

    // 回退：从实际数据中获取唯一值（拆分多选）
    if (!aggregationSourceFieldId) return [];

    const splitCellValue = (cellValue: unknown): string[] => {
      if (cellValue === undefined || cellValue === null || cellValue === '') {
        return [];
      }
      const strValue = String(cellValue);
      const parts = strValue
        .split(/[,;，；\n]+/)
        .map((s) => s.trim())
        .filter((s) => s !== '');
      return parts.length > 0 ? parts : [strValue];
    };

    const allValuesSet = new Set<string>();
    for (const row of rows) {
      const cellValue = row[aggregationSourceFieldId];
      const options = splitCellValue(cellValue);
      for (const option of options) {
        allValuesSet.add(option);
      }
    }

    return Array.from(allValuesSet).sort((a, b) => {
      const na = Number.parseFloat(a);
      const nb = Number.parseFloat(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return nb - na;
      return a.localeCompare(b);
    });
  }, [aggregationSourceFieldId, rows]);

  if (!widget || !localConfig) {
    return null;
  }

  const handleSave = () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    performAutoSave();
    clearDraft();
    onClose();
  };

  // 更新本地配置
  const updateLocalConfig = (updates: Partial<WidgetConfig>) => {
    setLocalConfig((prev) => (prev ? { ...prev, ...updates } : null));
  };

  // Filter handlers - 使用 FilterConditionList 组件
  const addFilter = () => {
    if (!localConfig) return;
    updateLocalConfig({
      filters: [...(localConfig.filters || []), createNewFilter(fields)],
    });
  };

  const handleFiltersChange = (newFilters: WidgetFilter[]) => {
    updateLocalConfig({ filters: newFilters });
  };

  // Render Filters - 使用共享的 FilterConditionList 组件
  const renderFilterConfig = () => {
    if (!localConfig) return null;

    return (
      <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">数据筛选</label>
          <Button variant="outline" size="sm" onClick={addFilter} className="h-7 px-2">
            <Plus className="w-3 h-3 mr-1" />
            添加条件
          </Button>
        </div>

        <FilterConditionList
          fields={fields}
          rows={rows}
          filters={localConfig.filters || []}
          members={members}
          onFiltersChange={handleFiltersChange}
        />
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
      case 'comparison-table':
        return renderComparisonTableConfig();
      case 'aggregation-table':
        return renderAggregationTableConfig();
      default:
        return null;
    }
  };

  // KPI 卡片配置
  const renderKpiConfig = () => (
    <>
      {/* 统计字段 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">统计字段</label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">对此字段进行聚合统计</p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">聚合方式</label>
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
                <SelectItem key={agg} value={agg} disabled={!isValid && agg !== 'count' && agg !== 'distinct'}>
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
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">前缀</label>
          <Input
            value={localConfig.prefix || ''}
            onChange={(e) => updateLocalConfig({ prefix: e.target.value })}
            placeholder="如 ¥"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">后缀</label>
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
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">X 轴（维度）</label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) =>
            updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分类字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择分类字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
                <span className="text-xs text-gray-400 ml-2">({field.type})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">按此字段分组，作为图表的分类轴</p>
      </div>

      {/* Y 轴 - 度量 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Y 轴（度量）</label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择数值字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择数值字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
                <span className="text-xs text-gray-400 ml-2">({field.type})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">对此字段进行聚合计算，作为图表的数值轴</p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">聚合方式</label>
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
                <SelectItem key={agg} value={agg} disabled={!isValid && agg !== 'count' && agg !== 'distinct'}>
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
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">显示图例</label>
          <Switch
            checked={localConfig.showLegend !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLegend: checked })}
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">显示数据标签</label>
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
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">分类维度</label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) =>
            updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分类字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择分类字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">按此字段分类，每个值对应一个扇区</p>
      </div>

      {/* 数值度量 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">数值度量</label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择数值字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择数值字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">对此字段聚合计算，决定扇区大小</p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">聚合方式</label>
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
                <SelectItem key={agg} value={agg} disabled={!isValid && agg !== 'count' && agg !== 'distinct'}>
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
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">显示图例</label>
          <Switch
            checked={localConfig.showLegend !== false}
            onCheckedChange={(checked) => updateLocalConfig({ showLegend: checked })}
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">显示百分比标签</label>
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
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">分组字段（行）</label>
        <Select
          value={localConfig.groupByFieldId || '__placeholder__'}
          onValueChange={(value) =>
            updateLocalConfig({ groupByFieldId: value === '__placeholder__' ? undefined : value })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="选择分组字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择分组字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">按此字段分组，每个值对应一行</p>
      </div>

      {/* 统计字段 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">统计字段（值）</label>
        <Select
          value={localConfig.fieldId || '__placeholder__'}
          onValueChange={(value) => updateLocalConfig({ fieldId: value === '__placeholder__' ? '' : value })}
        >
          <SelectTrigger>
            <SelectValue placeholder="选择统计字段" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__placeholder__" disabled>
              选择统计字段
            </SelectItem>
            {fields.map((field) => (
              <SelectItem key={field.id} value={field.id}>
                {field.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-gray-400 mt-1">对此字段进行聚合计算</p>
      </div>

      {/* 聚合方式 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">聚合方式</label>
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
                <SelectItem key={agg} value={agg} disabled={!isValid && agg !== 'count' && agg !== 'distinct'}>
                  {getAggregationLabel(agg)}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>
    </>
  );

  // ============= 多列对比表配置 =============
  const renderComparisonTableConfig = () => {
    const comparisonColumns = localConfig.comparisonColumns || [];

    const addComparisonColumn = () => {
      const newCol = {
        fieldId: fields[0]?.id || '',
        label: '',
        showPercentage: true,
      };
      updateLocalConfig({
        comparisonColumns: [...comparisonColumns, newCol],
      });
    };

    const removeComparisonColumn = (index: number) => {
      const newCols = [...comparisonColumns];
      newCols.splice(index, 1);
      updateLocalConfig({ comparisonColumns: newCols });
    };

    const updateComparisonColumn = (index: number, updates: Partial<(typeof comparisonColumns)[0]>) => {
      const newCols = [...comparisonColumns];
      newCols[index] = { ...newCols[index], ...updates };
      updateLocalConfig({ comparisonColumns: newCols });
    };

    return (
      <>
        {/* 对比列配置 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">对比列配置</label>
            <Button variant="outline" size="sm" onClick={addComparisonColumn} className="h-7 px-2">
              <Plus className="w-3 h-3 mr-1" />
              添加列
            </Button>
          </div>
          <p className="text-xs text-gray-400 mb-3">选择要对比的字段，行维度将自动提取所有枚举值</p>

          <div className="space-y-3">
            {comparisonColumns.map((col, index) => (
              <div key={index} className="bg-gray-50 dark:bg-gray-800 p-3 rounded-md space-y-2 relative group">
                <button
                  type="button"
                  aria-label="移除对比列"
                  onClick={() => removeComparisonColumn(index)}
                  className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <div className="text-xs font-medium text-gray-500 mb-1">列 {index + 1}</div>

                {/* 字段选择 */}
                <Select
                  value={col.fieldId || '__placeholder__'}
                  onValueChange={(val) =>
                    updateComparisonColumn(index, {
                      fieldId: val === '__placeholder__' ? '' : val,
                      label: fields.find((f) => f.id === val)?.name || '',
                    })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="选择字段" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__placeholder__" disabled>
                      选择字段
                    </SelectItem>
                    {fields.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* 自定义列名 */}
                <Input
                  className="h-8 text-xs"
                  placeholder="自定义列名（可选）"
                  value={col.label || ''}
                  onChange={(e) => updateComparisonColumn(index, { label: e.target.value })}
                />

                {/* 显示占比开关 */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-gray-600 dark:text-gray-400">显示占比</span>
                  <Switch
                    checked={col.showPercentage !== false}
                    onCheckedChange={(checked) => updateComparisonColumn(index, { showPercentage: checked })}
                  />
                </div>
              </div>
            ))}

            {comparisonColumns.length === 0 && (
              <div className="text-center py-6 text-xs text-gray-400 border border-dashed rounded">
                暂无对比列，点击上方按钮添加
              </div>
            )}
          </div>
        </div>

        {/* 显示选项 */}
        {comparisonColumns.length >= 1 && (
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-4">
            {/* 显示平均值 */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-700 dark:text-gray-300">显示平均值行</span>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-gray-100 dark:bg-gray-700 cursor-help">
                        <Info className="w-3 h-3 text-gray-500 dark:text-gray-400" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-xs">
                      <div className="text-xs">在表格底部显示各列的平均值（总计/行数）</div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Switch
                checked={localConfig.showRowAverage || false}
                onCheckedChange={(checked) => updateLocalConfig({ showRowAverage: checked })}
              />
            </div>

            {/* 差值计算 */}
            {comparisonColumns.length >= 2 && (
              <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-md">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-purple-700 dark:text-purple-300">显示差值</span>
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-purple-100 dark:bg-purple-900/50 cursor-help">
                            <Info className="w-3 h-3 text-purple-500 dark:text-purple-400" />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-xs">
                          <div className="text-xs">计算每列与参考列的数值差异，正数为绿色，负数为红色</div>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <Switch
                    checked={localConfig.showComparisonDiff || false}
                    onCheckedChange={(checked) =>
                      updateLocalConfig({
                        showComparisonDiff: checked,
                        comparisonReferenceColumnId: checked
                          ? localConfig.comparisonReferenceColumnId || comparisonColumns[0]?.fieldId
                          : undefined,
                      })
                    }
                  />
                </div>

                {localConfig.showComparisonDiff && (
                  <div className="mt-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-purple-600 dark:text-purple-400">参考列：</span>
                      <Select
                        value={
                          localConfig.comparisonReferenceColumnId || comparisonColumns[0]?.fieldId || '__placeholder__'
                        }
                        onValueChange={(val) =>
                          updateLocalConfig({
                            comparisonReferenceColumnId: val === '__placeholder__' ? undefined : val,
                          })
                        }
                      >
                        <SelectTrigger className="h-7 text-xs flex-1">
                          <SelectValue placeholder="选择参考列" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__placeholder__" disabled>
                            选择参考列
                          </SelectItem>
                          {comparisonColumns
                            .filter((col) => col.fieldId)
                            .map((col) => (
                              <SelectItem key={col.fieldId} value={col.fieldId}>
                                {col.label || fields.find((f) => f.id === col.fieldId)?.name || col.fieldId}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <p className="text-xs text-purple-500 dark:text-purple-400 mt-1">其他列将显示与参考列的差值</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </>
    );
  };

  // ============= 自定义聚合表配置 =============
  const renderAggregationTableConfig = () => {
    const aggregationColumns = localConfig.aggregationColumns || [];
    // 优先使用新格式 aggregationRulesV2，向后兼容旧格式
    // 将旧格式转换为新格式以保持类型一致
    const aggregationRules: AggregationRule[] =
      localConfig.aggregationRulesV2 ||
      localConfig.aggregationRules?.map((r) => ({
        label: r.label,
        type: 'exact' as AggregationRuleType,
        values: r.values,
      })) ||
      [];
    const summaryMetrics = localConfig.summaryMetrics || [];

    // 对比列操作
    const addAggregationColumn = () => {
      const newCol = {
        fieldId: fields[0]?.id || '',
        label: '',
        showPercentage: true,
      };
      updateLocalConfig({
        aggregationColumns: [...aggregationColumns, newCol],
      });
    };

    const removeAggregationColumn = (index: number) => {
      const newCols = [...aggregationColumns];
      newCols.splice(index, 1);
      updateLocalConfig({ aggregationColumns: newCols });
    };

    const updateAggregationColumn = (index: number, updates: Partial<(typeof aggregationColumns)[0]>) => {
      const newCols = [...aggregationColumns];
      newCols[index] = { ...newCols[index], ...updates };
      updateLocalConfig({ aggregationColumns: newCols });
    };

    // 聚合规则操作 - 使用新格式 aggregationRulesV2
    const addAggregationRule = () => {
      const newRule = {
        label: '',
        type: 'exact' as AggregationRuleType, // 默认精确匹配
        values: [] as string[],
        pattern: '',
        range: { min: undefined, max: undefined } as { min?: number; max?: number },
      };
      updateLocalConfig({
        aggregationRulesV2: [...aggregationRules, newRule],
      });
    };

    const removeAggregationRule = (index: number) => {
      const newRules = [...aggregationRules];
      newRules.splice(index, 1);
      updateLocalConfig({ aggregationRulesV2: newRules });
    };

    const updateAggregationRule = (index: number, updates: Partial<(typeof aggregationRules)[0]>) => {
      const newRules = [...aggregationRules];
      newRules[index] = { ...newRules[index], ...updates };
      updateLocalConfig({ aggregationRulesV2: newRules });
    };

    // 汇总指标操作
    const addSummaryMetric = () => {
      const newMetric = {
        label: '',
        type: 'percentage' as const,
        includeValues: [] as string[],
      };
      updateLocalConfig({
        summaryMetrics: [...summaryMetrics, newMetric],
      });
    };

    const removeSummaryMetric = (index: number) => {
      const newMetrics = [...summaryMetrics];
      newMetrics.splice(index, 1);
      updateLocalConfig({ summaryMetrics: newMetrics });
    };

    const updateSummaryMetric = (index: number, updates: Partial<(typeof summaryMetrics)[0]>) => {
      const newMetrics = [...summaryMetrics];
      newMetrics[index] = { ...newMetrics[index], ...updates };
      updateLocalConfig({ summaryMetrics: newMetrics });
    };

    // 使用组件顶层计算的 sourceFieldValues
    const sourceFieldValues = aggregationSourceFieldValues;

    return (
      <>
        {/* 展示模式切换 */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">展示模式</label>
          <div className="flex gap-2">
            <button
              onClick={() => updateLocalConfig({ aggregationDisplayMode: 'table' })}
              className={`flex-1 px-3 py-2 text-sm rounded-md border transition-colors ${
                (localConfig.aggregationDisplayMode || 'table') === 'table'
                  ? 'bg-blue-500 text-white border-blue-500'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-300'
              }`}
            >
              📊 表格
            </button>
            <button
              onClick={() => updateLocalConfig({ aggregationDisplayMode: 'stacked-bar' })}
              className={`flex-1 px-3 py-2 text-sm rounded-md border transition-colors ${
                localConfig.aggregationDisplayMode === 'stacked-bar'
                  ? 'bg-blue-500 text-white border-blue-500'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-300'
              }`}
            >
              📈 堆叠柱状图
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            {localConfig.aggregationDisplayMode === 'stacked-bar' ? '按百分比堆叠展示各列分布' : '表格形式展示详细数据'}
          </p>
        </div>

        {/* 行维度来源字段 */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">行维度来源字段</label>
          <Select
            value={localConfig.aggregationSourceFieldId || '__placeholder__'}
            onValueChange={(val) =>
              updateLocalConfig({
                aggregationSourceFieldId: val === '__placeholder__' ? undefined : val,
                aggregationRulesV2: [], // 清空规则（使用新格式字段名）
                aggregationRules: [], // 同时清空旧格式（兼容）
              })
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="选择字段" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__placeholder__" disabled>
                选择字段
              </SelectItem>
              {fields.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-gray-400 mt-1">该字段的值将作为行维度，可配置聚合规则</p>
        </div>

        {/* 聚合规则 */}
        {aggregationSourceFieldId && (
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
            {/* 自动聚合开关 */}
            <div className="mb-4 p-3 bg-purple-50 dark:bg-purple-900/20 rounded-md">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-purple-700 dark:text-purple-300">自动前缀聚合</span>
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-purple-100 dark:bg-purple-900/50 cursor-help">
                          <Info className="w-3 h-3 text-purple-500 dark:text-purple-400" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="max-w-xs">
                        <div className="text-xs">
                          <div className="font-medium mb-1">自动前缀聚合</div>
                          <div className="text-gray-300">
                            根据分隔符自动将选项值分组。例如"需求满足度-好"和"需求满足度-差"会自动聚合为"需求满足度"组。
                          </div>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Switch
                  checked={localConfig.autoAggregation?.enabled || false}
                  onCheckedChange={(checked) =>
                    updateLocalConfig({
                      autoAggregation: {
                        ...localConfig.autoAggregation,
                        enabled: checked,
                        delimiter: localConfig.autoAggregation?.delimiter || '-',
                      },
                    })
                  }
                />
              </div>

              {localConfig.autoAggregation?.enabled && (
                <div className="mt-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-purple-600 dark:text-purple-400">分隔符：</span>
                    <Input
                      className="h-7 text-xs w-16"
                      value={localConfig.autoAggregation?.delimiter || '-'}
                      onChange={(e) =>
                        updateLocalConfig({
                          autoAggregation: {
                            ...localConfig.autoAggregation,
                            enabled: true,
                            delimiter: e.target.value || '-',
                          },
                        })
                      }
                      placeholder="-"
                    />
                  </div>
                  <p className="text-xs text-purple-500 dark:text-purple-400 mt-1">启用后将忽略下方手动配置的规则</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">行聚合规则</label>
              <Button
                variant="outline"
                size="sm"
                onClick={addAggregationRule}
                className="h-7 px-2"
                disabled={localConfig.autoAggregation?.enabled}
              >
                <Plus className="w-3 h-3 mr-1" />
                添加规则
              </Button>
            </div>
            <p className="text-xs text-gray-400 mb-3">将多个值合并为一行显示，未覆盖的值将单独显示</p>

            <div className="space-y-3">
              {aggregationRules.map((rule, index) => {
                const ruleType = rule.type || 'exact';
                const typeConfig = AGGREGATION_RULE_TYPES.find((t) => t.value === ruleType);

                return (
                  <div key={index} className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-md space-y-2 relative group">
                    <button
                      type="button"
                      aria-label="移除聚合规则"
                      onClick={() => removeAggregationRule(index)}
                      className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {/* 聚合后的标签名 */}
                    <Input
                      className="h-8 text-xs"
                      placeholder="聚合后的标签名（如：高分）"
                      value={rule.label}
                      onChange={(e) => updateAggregationRule(index, { label: e.target.value })}
                    />

                    {/* 规则类型选择器 */}
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Select
                          value={ruleType}
                          onValueChange={(val: AggregationRuleType) =>
                            updateAggregationRule(index, {
                              type: val,
                              // 切换类型时清空不相关的配置
                              values: val === 'exact' ? rule.values : [],
                              pattern: ['prefix', 'suffix', 'contains', 'regex'].includes(val)
                                ? rule.pattern || ''
                                : '',
                              range: val === 'range' ? rule.range || { min: undefined, max: undefined } : undefined,
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs flex-1">
                            <SelectValue placeholder="选择匹配类型" />
                          </SelectTrigger>
                          <SelectContent>
                            {AGGREGATION_RULE_TYPES.map((t) => (
                              <SelectItem key={t.value} value={t.value}>
                                <div className="flex flex-col">
                                  <span>{t.label}</span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-flex items-center justify-center flex-shrink-0 w-5 h-5 rounded-full bg-gray-100 dark:bg-gray-700 cursor-help">
                                <Info className="w-3 h-3 text-gray-500 dark:text-gray-400" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="right" className="max-w-xs">
                              <div className="text-xs space-y-1">
                                <div className="font-medium">{typeConfig?.label}</div>
                                <div className="text-gray-300">{typeConfig?.hint}</div>
                                <div className="text-blue-300 italic">示例：{typeConfig?.example}</div>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                    </div>

                    {/* 根据类型显示不同的配置输入 */}
                    {ruleType === 'exact' && (
                      <div>
                        <div className="text-xs text-gray-500 mb-1">选择要聚合的值：</div>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-auto">
                          {sourceFieldValues.map((val: string) => {
                            const isSelected = rule.values?.includes(val);
                            return (
                              <button
                                key={val}
                                onClick={() => {
                                  const currentValues = rule.values || [];
                                  const newValues = isSelected
                                    ? currentValues.filter((v: string) => v !== val)
                                    : [...currentValues, val];
                                  updateAggregationRule(index, { values: newValues });
                                }}
                                className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                                  isSelected
                                    ? 'bg-blue-500 text-white border-blue-500'
                                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-blue-300'
                                }`}
                              >
                                {val}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(ruleType === 'prefix' || ruleType === 'suffix' || ruleType === 'contains') && (
                      <div>
                        <div className="text-xs text-gray-500 mb-1">
                          {ruleType === 'prefix' && '匹配前缀：'}
                          {ruleType === 'suffix' && '匹配后缀：'}
                          {ruleType === 'contains' && '包含文本：'}
                        </div>
                        <Input
                          className="h-8 text-xs"
                          placeholder={`输入要${ruleType === 'prefix' ? '以此开头' : ruleType === 'suffix' ? '以此结尾' : '包含'}的文本`}
                          value={rule.pattern || ''}
                          onChange={(e) => updateAggregationRule(index, { pattern: e.target.value })}
                        />
                        {/* 显示匹配预览 */}
                        {rule.pattern &&
                          (() => {
                            const matchedValues = sourceFieldValues.filter((v: string) => {
                              if (ruleType === 'prefix') return v.startsWith(rule.pattern || '');
                              if (ruleType === 'suffix') return v.endsWith(rule.pattern || '');
                              return v.includes(rule.pattern || '');
                            });
                            return (
                              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                                <span>匹配到 {matchedValues.length} 个值</span>
                                {matchedValues.length > 0 && (
                                  <TooltipProvider delayDuration={200}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-green-100 dark:bg-green-900/50 cursor-help">
                                          <Info className="w-2.5 h-2.5 text-green-600 dark:text-green-400" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="right" className="max-w-xs">
                                        <div className="text-xs">
                                          <div className="font-medium mb-1">匹配的值：</div>
                                          <div className="text-gray-300 max-h-32 overflow-auto">
                                            {matchedValues.join('、')}
                                          </div>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            );
                          })()}
                      </div>
                    )}

                    {ruleType === 'regex' && (
                      <div>
                        <div className="text-xs text-gray-500 mb-1">正则表达式：</div>
                        <Input
                          className="h-8 text-xs font-mono"
                          placeholder="如：^(问题|故障).*$"
                          value={rule.pattern || ''}
                          onChange={(e) => updateAggregationRule(index, { pattern: e.target.value })}
                        />
                        {/* 显示匹配预览 */}
                        {rule.pattern &&
                          (() => {
                            try {
                              const regex = new RegExp(rule.pattern);
                              const matchedValues = sourceFieldValues.filter((v: string) => regex.test(v));
                              return (
                                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                                  <span>匹配到 {matchedValues.length} 个值</span>
                                  {matchedValues.length > 0 && (
                                    <TooltipProvider delayDuration={200}>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-green-100 dark:bg-green-900/50 cursor-help">
                                            <Info className="w-2.5 h-2.5 text-green-600 dark:text-green-400" />
                                          </span>
                                        </TooltipTrigger>
                                        <TooltipContent side="right" className="max-w-xs">
                                          <div className="text-xs">
                                            <div className="font-medium mb-1">匹配的值：</div>
                                            <div className="text-gray-300 max-h-32 overflow-auto">
                                              {matchedValues.join('、')}
                                            </div>
                                          </div>
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  )}
                                </div>
                              );
                            } catch {
                              return <div className="mt-1.5 text-xs text-red-400">正则表达式无效</div>;
                            }
                          })()}
                      </div>
                    )}

                    {ruleType === 'range' && (
                      <div>
                        <div className="text-xs text-gray-500 mb-1">数值范围（闭区间）：</div>
                        <div className="flex items-center gap-2">
                          <Input
                            className="h-8 text-xs w-24"
                            type="number"
                            placeholder="最小值"
                            value={rule.range?.min ?? ''}
                            onChange={(e) =>
                              updateAggregationRule(index, {
                                range: {
                                  ...rule.range,
                                  min: e.target.value ? Number.parseFloat(e.target.value) : undefined,
                                },
                              })
                            }
                          />
                          <span className="text-gray-400">~</span>
                          <Input
                            className="h-8 text-xs w-24"
                            type="number"
                            placeholder="最大值"
                            value={rule.range?.max ?? ''}
                            onChange={(e) =>
                              updateAggregationRule(index, {
                                range: {
                                  ...rule.range,
                                  max: e.target.value ? Number.parseFloat(e.target.value) : undefined,
                                },
                              })
                            }
                          />
                        </div>
                        {/* 显示匹配预览 */}
                        {(rule.range?.min !== undefined || rule.range?.max !== undefined) &&
                          (() => {
                            const matchedValues = sourceFieldValues.filter((v: string) => {
                              const num = Number.parseFloat(v);
                              if (Number.isNaN(num)) return false;
                              if (rule.range?.min !== undefined && num < rule.range.min) return false;
                              if (rule.range?.max !== undefined && num > rule.range.max) return false;
                              return true;
                            });
                            return (
                              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                                <span>匹配到 {matchedValues.length} 个值</span>
                                {matchedValues.length > 0 && (
                                  <TooltipProvider delayDuration={200}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-green-100 dark:bg-green-900/50 cursor-help">
                                          <Info className="w-2.5 h-2.5 text-green-600 dark:text-green-400" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="right" className="max-w-xs">
                                        <div className="text-xs">
                                          <div className="font-medium mb-1">匹配的值：</div>
                                          <div className="text-gray-300 max-h-32 overflow-auto">
                                            {matchedValues.join('、')}
                                          </div>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            );
                          })()}
                      </div>
                    )}
                  </div>
                );
              })}

              {aggregationRules.length === 0 && (
                <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded">
                  无聚合规则，所有值将单独显示
                </div>
              )}
            </div>
          </div>
        )}

        {/* 对比列配置 */}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">对比列配置</label>
            <Button variant="outline" size="sm" onClick={addAggregationColumn} className="h-7 px-2">
              <Plus className="w-3 h-3 mr-1" />
              添加列
            </Button>
          </div>

          <div className="space-y-3">
            {aggregationColumns.map((col, index) => (
              <div key={index} className="bg-gray-50 dark:bg-gray-800 p-3 rounded-md space-y-2 relative group">
                <button
                  type="button"
                  aria-label="移除对比列"
                  onClick={() => removeAggregationColumn(index)}
                  className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <div className="text-xs font-medium text-gray-500 mb-1">列 {index + 1}</div>

                <Select
                  value={col.fieldId || '__placeholder__'}
                  onValueChange={(val) =>
                    updateAggregationColumn(index, {
                      fieldId: val === '__placeholder__' ? '' : val,
                      label: fields.find((f) => f.id === val)?.name || '',
                    })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="选择字段" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__placeholder__" disabled>
                      选择字段
                    </SelectItem>
                    {fields.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  className="h-8 text-xs"
                  placeholder="自定义列名（可选）"
                  value={col.label || ''}
                  onChange={(e) => updateAggregationColumn(index, { label: e.target.value })}
                />

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-gray-600 dark:text-gray-400">显示占比</span>
                  <Switch
                    checked={col.showPercentage !== false}
                    onCheckedChange={(checked) => updateAggregationColumn(index, { showPercentage: checked })}
                  />
                </div>
              </div>
            ))}

            {aggregationColumns.length === 0 && (
              <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded">
                暂无对比列，点击上方按钮添加
              </div>
            )}
          </div>
        </div>

        {/* 汇总指标 */}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">汇总指标</label>
            <Button variant="outline" size="sm" onClick={addSummaryMetric} className="h-7 px-2">
              <Plus className="w-3 h-3 mr-1" />
              添加指标
            </Button>
          </div>
          <p className="text-xs text-gray-400 mb-3">在表格底部显示汇总统计，如"3分+2分比例"</p>

          <div className="space-y-3">
            {summaryMetrics.map((metric, index) => (
              <div key={index} className="bg-amber-50 dark:bg-amber-900/20 p-3 rounded-md space-y-2 relative group">
                <button
                  type="button"
                  aria-label="移除汇总指标"
                  onClick={() => removeSummaryMetric(index)}
                  className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                {/* 指标名称 */}
                <Input
                  className="h-8 text-xs"
                  placeholder="指标名称（如：3分+2分比例）"
                  value={metric.label}
                  onChange={(e) => updateSummaryMetric(index, { label: e.target.value })}
                />

                {/* 指标类型 */}
                <Select
                  value={metric.type}
                  onValueChange={(val) => updateSummaryMetric(index, { type: val as 'sum' | 'percentage' })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">占比（%）</SelectItem>
                    <SelectItem value="sum">求和</SelectItem>
                  </SelectContent>
                </Select>

                {/* 选择包含的值（从聚合规则的标签或原始值中选择） */}
                <div>
                  <div className="text-xs text-gray-500 mb-1">包含的行：</div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-auto">
                    {/* 聚合规则的标签 */}
                    {aggregationRules
                      .filter((r) => r.label)
                      .map((rule) => {
                        const isSelected = metric.includeValues?.includes(rule.label);
                        return (
                          <button
                            key={`rule-${rule.label}`}
                            onClick={() => {
                              const newValues = isSelected
                                ? (metric.includeValues || []).filter((v) => v !== rule.label)
                                : [...(metric.includeValues || []), rule.label];
                              updateSummaryMetric(index, { includeValues: newValues });
                            }}
                            className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                              isSelected
                                ? 'bg-amber-500 text-white border-amber-500'
                                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-amber-300'
                            }`}
                          >
                            {rule.label}
                          </button>
                        );
                      })}
                    {/* 未被覆盖的原始值 */}
                    {sourceFieldValues
                      .filter((v: string) => !aggregationRules.some((r) => r.values?.includes(v)))
                      .map((val: string) => {
                        const isSelected = metric.includeValues?.includes(val);
                        return (
                          <button
                            key={`val-${val}`}
                            onClick={() => {
                              const newValues = isSelected
                                ? (metric.includeValues || []).filter((v: string) => v !== val)
                                : [...(metric.includeValues || []), val];
                              updateSummaryMetric(index, { includeValues: newValues });
                            }}
                            className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                              isSelected
                                ? 'bg-amber-500 text-white border-amber-500'
                                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-amber-300'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            ))}

            {summaryMetrics.length === 0 && (
              <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded">无汇总指标</div>
            )}
          </div>
        </div>

        {/* 显示合计行开关 */}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
          <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">显示合计行</span>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-gray-200 dark:bg-gray-700 cursor-help">
                        <Info className="w-3 h-3 text-gray-500 dark:text-gray-400" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-xs">
                      <div className="text-xs">
                        <p>显示各聚合行量级的简单求和（未去重）。</p>
                        <p className="mt-1 text-gray-400">
                          注：表格默认显示"有效总计"行（去重后的有效数据量），占比基于有效总计计算。
                        </p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Switch
                checked={localConfig.showRawSumRow || false}
                onCheckedChange={(checked) => updateLocalConfig({ showRawSumRow: checked })}
              />
            </div>
          </div>
        </div>

        {/* 差值计算配置 */}
        {aggregationColumns.length >= 2 && (
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
            <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-md">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-purple-700 dark:text-purple-300">显示差值</span>
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-purple-100 dark:bg-purple-900/50 cursor-help">
                          <Info className="w-3 h-3 text-purple-500 dark:text-purple-400" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="max-w-xs">
                        <div className="text-xs">计算每列与参考列的数值差异，正数为绿色，负数为红色</div>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Switch
                  checked={localConfig.showAggregationDiff || false}
                  onCheckedChange={(checked) =>
                    updateLocalConfig({
                      showAggregationDiff: checked,
                      aggregationReferenceColumnId: checked
                        ? localConfig.aggregationReferenceColumnId || aggregationColumns[0]?.fieldId
                        : undefined,
                    })
                  }
                />
              </div>

              {localConfig.showAggregationDiff && (
                <div className="mt-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-purple-600 dark:text-purple-400">参考列：</span>
                    <Select
                      value={
                        localConfig.aggregationReferenceColumnId || aggregationColumns[0]?.fieldId || '__placeholder__'
                      }
                      onValueChange={(val) =>
                        updateLocalConfig({
                          aggregationReferenceColumnId: val === '__placeholder__' ? undefined : val,
                        })
                      }
                    >
                      <SelectTrigger className="h-7 text-xs flex-1">
                        <SelectValue placeholder="选择参考列" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__placeholder__" disabled>
                          选择参考列
                        </SelectItem>
                        {aggregationColumns
                          .filter((col) => col.fieldId)
                          .map((col, idx) => (
                            <SelectItem key={`ref-col-${idx}`} value={col.fieldId}>
                              {col.label || fields.find((f) => f.id === col.fieldId)?.name || col.fieldId}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-xs text-purple-500 dark:text-purple-400 mt-1">其他列将显示与参考列的差值</p>
                </div>
              )}
            </div>
          </div>
        )}
      </>
    );
  };

  // 获取图表类型名称
  const getWidgetTypeName = () => {
    const names: Record<string, string> = {
      kpi: 'KPI 卡片',
      bar: '柱状图',
      line: '折线图',
      pie: '饼图',
      table: '数据表',
      'comparison-table': '多列对比表',
      'aggregation-table': '自定义聚合表',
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
          onClick={handleSave}
          aria-label="关闭图表配置"
          className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4 space-y-5">
        {/* 标题 */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">图表标题</label>
          <Input value={localTitle} onChange={(e) => setLocalTitle(e.target.value)} placeholder="输入图表标题" />
        </div>

        {/* 根据图表类型渲染不同配置 */}
        {renderChartConfig()}

        {/* 筛选条件 */}
        {renderFilterConfig()}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <span className="text-xs text-gray-400">配置已自动保存</span>
        <Button onClick={handleSave}>完成</Button>
      </div>
    </div>
  );
}
