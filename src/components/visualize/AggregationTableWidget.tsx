/**
 * 自定义聚合对比表 Widget
 * 支持自定义行聚合规则，多列对比，汇总指标
 * 
 * 支持两种规则格式：
 * - aggregationRulesV2: 新格式，支持多种匹配方式（prefix/suffix/contains/regex/range）
 * - aggregationRules: 旧格式，仅支持精确匹配（兼容）
 * - autoAggregation: 自动前缀聚合（根据分隔符自动分组）
 * 
 * 支持两种展示模式：
 * - table: 表格模式（默认）
 * - stacked-bar: 堆叠百分比柱状图
 */

'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { Info } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { applyFilters } from '@/lib/aggregation';
import { aggregateByRules, convertLegacyRules, generateAutoPrefixRules } from '@/lib/aggregationRules';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AggregationStackedChart } from './AggregationStackedChart';
import type { Widget, AggregationRule, WidgetFilter } from '@/types/visualize';

/**
 * 根据百分比值计算单元格背景色
 * 低值蓝色（冷色）→ 高值橙色（暖色）
 */
function getPercentageColor(percentage: number, isDark: boolean): string {
  if (percentage <= 0) return 'transparent';
  
  // 将百分比映射到 0-1，使用开方缩放让小值差异更明显
  const normalized = Math.min(percentage, 100) / 100;
  const t = Math.pow(normalized, 0.6);
  
  // 色相从蓝色(220°)渐变到橙色(30°)
  // 低值蓝色 -> 中值青/绿 -> 高值黄/橙
  const hue = 220 - t * 190; // 220° to 30°
  
  if (isDark) {
    const saturation = 70 + t * 20; // 70% to 90%
    const lightness = 30 + t * 10; // 30% to 40%
    const alpha = 0.25 + t * 0.45; // 0.25 to 0.7
    return `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`;
  } else {
    const saturation = 75 + t * 20; // 75% to 95%
    const lightness = 92 - t * 25; // 92% to 67%
    const alpha = 0.5 + t * 0.4; // 0.5 to 0.9
    return `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`;
  }
}

/**
 * 根据百分比值决定文字颜色
 * 确保在不同背景色上都有足够对比度
 */
function getPercentageTextColor(percentage: number, isDark: boolean): string {
  if (percentage >= 50) {
    // 高占比：橙色背景
    return isDark ? 'rgb(255, 237, 213)' : 'rgb(124, 45, 18)';
  }
  if (percentage >= 25) {
    // 中等占比：黄/绿背景
    return isDark ? 'rgb(254, 249, 195)' : 'rgb(113, 63, 18)';
  }
  if (percentage >= 10) {
    // 较低占比：青色背景
    return isDark ? 'rgb(207, 250, 254)' : 'rgb(21, 94, 117)';
  }
  // 低占比：蓝色背景
  return isDark ? 'rgb(191, 219, 254)' : 'rgb(30, 64, 175)';
}

interface AggregationTableWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
}

interface ColumnData {
  fieldId: string;
  label: string;
  showPercentage: boolean;
  total: number;                   // 未去重的合计（聚合行量级之和）
  effectiveTotal: number;          // 有效总计（去重后的有效行数）
  values: Map<string, number>;     // aggregated label -> count
  rawValues: Map<string, number>;  // original value -> count
}

interface AggregatedRow {
  label: string;
  originalValues: string[]; // 原始值列表
  isAggregated: boolean; // 是否为聚合行
}

export function AggregationTableWidget({ widget, onDrillDown, externalFilters }: AggregationTableWidgetProps) {
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const fields = useAppStore((state) => state.currentProject?.fields || []);

  // 检测深色模式
  const [isDarkMode, setIsDarkMode] = useState(false);
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };
    checkDarkMode();
    // 监听 class 变化
    const observer = new MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, { 
      attributes: true, 
      attributeFilter: ['class'] 
    });
    return () => observer.disconnect();
  }, []);

  // 获取行维度来源字段的配置选项值（需要在 rules 之前定义）
  const sourceFieldOptions = useMemo((): string[] => {
    const sourceFieldId = widget.config.aggregationSourceFieldId;
    if (!sourceFieldId) return [];
    
    const sourceField = fields.find(f => f.id === sourceFieldId);
    // 优先使用字段配置的 options
    if (sourceField?.config?.options && sourceField.config.options.length > 0) {
      return sourceField.config.options;
    }
    
    // 回退：从实际数据中收集（拆分多选）
    const splitCellValue = (cellValue: unknown): string[] => {
      if (cellValue === undefined || cellValue === null || cellValue === '') {
        return [];
      }
      const strValue = String(cellValue);
      const parts = strValue.split(/[,;，；\n]+/).map(s => s.trim()).filter(s => s !== '');
      return parts.length > 0 ? parts : [strValue];
    };
    
    const filteredRows = applyFilters(rows, widget.config, externalFilters);
    const allValuesSet = new Set<string>();
    for (const row of filteredRows) {
      const cellValue = row[sourceFieldId];
      const options = splitCellValue(cellValue);
      for (const option of options) {
        allValuesSet.add(option);
      }
    }
    return Array.from(allValuesSet);
  }, [fields, rows, widget.config, externalFilters]);

  // 获取聚合规则（优先使用新格式，向后兼容旧格式，支持自动聚合）
  const rules: AggregationRule[] = useMemo(() => {
    // 如果启用了自动前缀聚合
    if (widget.config.autoAggregation?.enabled) {
      const delimiter = widget.config.autoAggregation.delimiter || '-';
      return generateAutoPrefixRules(sourceFieldOptions, delimiter);
    }
    
    if (widget.config.aggregationRulesV2?.length) {
      return widget.config.aggregationRulesV2;
    }
    if (widget.config.aggregationRules?.length) {
      return convertLegacyRules(widget.config.aggregationRules);
    }
    return [];
  }, [widget.config.aggregationRulesV2, widget.config.aggregationRules, widget.config.autoAggregation, sourceFieldOptions]);

  // 构建聚合行配置（使用新的规则引擎）
  const aggregatedRows = useMemo((): AggregatedRow[] => {
    const sourceFieldId = widget.config.aggregationSourceFieldId;
    
    if (!sourceFieldId) return [];

    // 使用字段配置的选项值作为规则匹配的基准
    const allValues = sourceFieldOptions;

    // 使用规则引擎进行聚合
    const aggregationMap = aggregateByRules(allValues, rules);
    
    // 转换为 AggregatedRow 格式
    const result: AggregatedRow[] = [];
    
    // 先按规则顺序添加有规则的行
    for (const rule of rules) {
      const originalValues = aggregationMap.get(rule.label);
      if (originalValues && originalValues.length > 0) {
        result.push({
          label: rule.label,
          originalValues,
          isAggregated: originalValues.length > 1 || rule.type !== 'exact',
        });
      }
    }
    
    // 再添加未匹配规则的独立值（按数字降序或字母排序）
    // 注意：如果已配置了聚合规则，则只显示规则覆盖的值，跳过未覆盖的独立值
    if (rules.length === 0) {
      const ruleLabels = new Set(rules.map(r => r.label));
      const independentValues: AggregatedRow[] = [];
      
      for (const [label, originalValues] of aggregationMap) {
        if (!ruleLabels.has(label)) {
          independentValues.push({
            label,
            originalValues,
            isAggregated: false,
          });
        }
      }
      
      // 排序独立值
      independentValues.sort((a, b) => {
        const na = parseFloat(a.label);
        const nb = parseFloat(b.label);
        if (!isNaN(na) && !isNaN(nb)) return nb - na; // 数字降序
        return a.label.localeCompare(b.label);
      });
      
      result.push(...independentValues);
    }

    return result;
  }, [rows, widget.config, rules]);

  // 计算列数据
  const columns = useMemo((): ColumnData[] => {
    const aggColumns = widget.config.aggregationColumns || [];
    const sourceFieldId = widget.config.aggregationSourceFieldId;
    
    if (aggColumns.length === 0 || !sourceFieldId) return [];

    // 应用过滤条件（包含外部筛选）
    const filteredRows = applyFilters(rows, widget.config, externalFilters);

    // 辅助函数：将单元格值拆分为多个选项
    const splitCellValue = (cellValue: unknown): string[] => {
      if (cellValue === undefined || cellValue === null || cellValue === '') {
        return [];
      }
      const strValue = String(cellValue);
      // 支持常见的多选分隔符：逗号、分号、换行
      const parts = strValue.split(/[,;，；\n]+/).map(s => s.trim()).filter(s => s !== '');
      return parts.length > 0 ? parts : [strValue];
    };

    // 收集需要统计的所有选项值
    // 包括：sourceFieldOptions + 所有聚合规则中配置的精确匹配值
    const allOptionValues = new Set<string>(sourceFieldOptions);
    for (const aggRow of aggregatedRows) {
      for (const v of aggRow.originalValues) {
        allOptionValues.add(v);
      }
    }

    const columnsData: ColumnData[] = [];

    for (const colConfig of aggColumns) {
      const field = fields.find(f => f.id === colConfig.fieldId);
      const aggregatedValues = new Map<string, number>();
      // rawValues 记录每个选项值在该列中匹配的行数（用于钻取和显示）
      const rawValues = new Map<string, number>();
      let total = 0;

      // 核心逻辑：
      // 单元格(聚合行X, 列Y) = 聚合行X匹配的去重行数
      // 匹配条件：列Y字段的值**包含**聚合行X的任一原始选项值
      // 注意：一行只计数一次，即使同时匹配多个原始选项值
      
      // 为每个选项值统计：该选项值在该列中出现的行数
      for (const optionValue of allOptionValues) {
        let count = 0;
        for (const row of filteredRows) {
          const colValue = row[colConfig.fieldId];
          
          // 列字段必须有值
          if (colValue === undefined || colValue === null || colValue === '') {
            continue;
          }
          
          // 检查列字段值是否包含该选项值
          const colOptions = splitCellValue(colValue);
          if (colOptions.includes(optionValue)) {
            count++;
          }
        }
        rawValues.set(optionValue.trim(), count);
        // 注意：total 不在这里累加，改为按聚合行计算去重行数
      }
      
      // 根据聚合规则计算聚合后的值
      // 聚合行的值 = 匹配其任一原始选项值的**去重行数**（与钻取逻辑一致）
      for (const aggRow of aggregatedRows) {
        // 统计匹配该聚合行的行数（一行只计一次）
        let matchedRowCount = 0;
        for (const row of filteredRows) {
          const colValue = row[colConfig.fieldId];
          if (colValue === undefined || colValue === null || colValue === '') {
            continue;
          }
          const colOptions = splitCellValue(colValue);
          // 只要匹配任一原始选项值，就计数（每行最多计一次）
          if (aggRow.originalValues.some(origValue => colOptions.includes(origValue) || colOptions.includes(origValue.trim()))) {
            matchedRowCount++;
          }
        }
        aggregatedValues.set(aggRow.label, matchedRowCount);
        total += matchedRowCount;
      }

      // 计算有效总计（去重后的行数）：匹配任一聚合规则的所有行（每行最多计一次）
      // 收集所有聚合行覆盖的原始选项值
      const allOriginalValues = new Set<string>();
      for (const aggRow of aggregatedRows) {
        for (const v of aggRow.originalValues) {
          allOriginalValues.add(v);
          allOriginalValues.add(v.trim());
        }
      }
      
      let effectiveTotal = 0;
      for (const row of filteredRows) {
        const colValue = row[colConfig.fieldId];
        if (colValue === undefined || colValue === null || colValue === '') {
          continue;
        }
        const colOptions = splitCellValue(colValue);
        // 只要列值包含任一有效选项值，就计入有效总计（每行最多计一次）
        if (colOptions.some(opt => allOriginalValues.has(opt))) {
          effectiveTotal++;
        }
      }

      columnsData.push({
        fieldId: colConfig.fieldId,
        label: colConfig.label || field?.name || colConfig.fieldId,
        showPercentage: colConfig.showPercentage !== false,
        total,
        effectiveTotal,
        values: aggregatedValues,
        rawValues,
      });
    }

    return columnsData;
  }, [rows, fields, widget.config, aggregatedRows, sourceFieldOptions, externalFilters]);

  // 差值计算：参考列数据
  const diffReferenceColumn = useMemo(() => {
    const refFieldId = widget.config.aggregationReferenceColumnId;
    if (!widget.config.showAggregationDiff || !refFieldId) return null;
    return columns.find(col => col.fieldId === refFieldId) || null;
  }, [columns, widget.config.showAggregationDiff, widget.config.aggregationReferenceColumnId]);

  // 计算汇总指标
  const summaryMetrics = useMemo(() => {
    const metrics = widget.config.summaryMetrics || [];
    if (metrics.length === 0 || columns.length === 0) return [];

    return metrics.map(metric => {
      const columnValues: Array<{ label: string; value: string }> = [];

      for (const col of columns) {
        let value = '';
        if (metric.type === 'sum') {
          // 计算指定值的总和
          let sum = 0;
          for (const v of metric.includeValues || []) {
            // 在 aggregatedRows 中查找对应的行
            const aggRow = aggregatedRows.find(r => r.label === v);
            if (aggRow) {
              sum += col.values.get(aggRow.label) || 0;
            } else {
              sum += col.rawValues.get(v) || 0;
            }
          }
          value = sum.toLocaleString();
        } else if (metric.type === 'percentage') {
          // 计算指定值占总数的比例（基于有效行数 effectiveTotal）
          let sum = 0;
          for (const v of metric.includeValues || []) {
            const aggRow = aggregatedRows.find(r => r.label === v);
            if (aggRow) {
              sum += col.values.get(aggRow.label) || 0;
            } else {
              sum += col.rawValues.get(v) || 0;
            }
          }
          const pct = col.effectiveTotal > 0 ? (sum / col.effectiveTotal * 100) : 0;
          value = `${pct.toFixed(2)}%`;
        }
        columnValues.push({ label: col.label, value });
      }

      return { label: metric.label, columnValues };
    });
  }, [widget.config.summaryMetrics, columns, aggregatedRows]);

  // 辅助函数：将单元格值拆分为多个选项（与统计逻辑一致）
  const splitCellValueForDrill = (cellValue: unknown): string[] => {
    if (cellValue === undefined || cellValue === null || cellValue === '') {
      return [];
    }
    const strValue = String(cellValue);
    const parts = strValue.split(/[,;，；\n]+/).map(s => s.trim()).filter(s => s !== '');
    return parts.length > 0 ? parts : [strValue];
  };

  // 处理行点击钻取
  const handleRowClick = (aggRow: AggregatedRow, column: ColumnData) => {
    if (!onDrillDown) return;
    
    const sourceFieldId = widget.config.aggregationSourceFieldId;
    if (!sourceFieldId) return;

    const filteredRows = applyFilters(rows, widget.config, externalFilters);
    const drillRows = filteredRows.filter(row => {
      const colValue = row[column.fieldId];
      
      // 列字段必须有值
      if (colValue === undefined || colValue === null || colValue === '') {
        return false;
      }
      
      // 检查列字段值是否包含聚合行的任一原始选项值
      const colOptions = splitCellValueForDrill(colValue);
      return aggRow.originalValues.some(origValue => colOptions.includes(origValue));
    });
    
    onDrillDown(`${column.label} - ${aggRow.label}`, drillRows);
  };

  // 处理图表点击（用于堆叠图模式）
  const handleChartSegmentClick = (columnLabel: string, rowLabel: string) => {
    if (!onDrillDown) return;
    
    const column = columns.find(col => col.label === columnLabel);
    const aggRow = aggregatedRows.find(row => row.label === rowLabel);
    
    if (column && aggRow) {
      handleRowClick(aggRow, column);
    }
  };

  if (columns.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <div className="text-center">
          <p className="text-sm">请配置对比列和聚合来源字段</p>
          <p className="text-xs mt-1 text-gray-500">在配置面板中设置 aggregationColumns 和 aggregationSourceFieldId</p>
        </div>
      </div>
    );
  }

  // 获取展示模式
  const displayMode = widget.config.aggregationDisplayMode || 'table';

  // 堆叠百分比柱状图模式
  if (displayMode === 'stacked-bar') {
    return (
      <AggregationStackedChart
        aggregatedRows={aggregatedRows}
        columns={columns}
        onSegmentClick={onDrillDown ? handleChartSegmentClick : undefined}
      />
    );
  }

  // 计算每列的 colSpan（考虑差值列）
  const getColSpan = (col: ColumnData): number => {
    let span = 1; // 量级列
    if (col.showPercentage) span += 1;
    if (diffReferenceColumn && col.fieldId !== diffReferenceColumn.fieldId) span += 1;
    return span;
  };

  return (
    <div className="h-full w-full overflow-auto p-2">
      <table className="w-full text-sm border-collapse">
        <thead>
          {/* 第一行：列标题 */}
          <tr className="border-b-2 border-gray-300 dark:border-gray-600">
            <th className="text-left py-2 px-3 font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 sticky left-0 w-[140px] min-w-[140px] max-w-[140px]">
              <span className="break-words whitespace-normal">
                {fields.find(f => f.id === widget.config.aggregationSourceFieldId)?.name || '分组'}
              </span>
            </th>
            {columns.map((col, colIdx) => (
              <th
                key={`col-${colIdx}`}
                colSpan={getColSpan(col)}
                className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700"
              >
                {col.label}
              </th>
            ))}
          </tr>
          {/* 第二行：子标题 */}
          <tr className="border-b border-gray-200 dark:border-gray-700">
            <th className="text-left py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 sticky left-0">
              
            </th>
            {columns.map((col, colIdx) => (
              <React.Fragment key={`header-${colIdx}`}>
                <th
                  key={`count-${colIdx}`}
                  className="text-right py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700"
                >
                  量级
                </th>
                {col.showPercentage && (
                  <th
                    key={`pct-${colIdx}`}
                    className="text-right py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800"
                  >
                    占比
                  </th>
                )}
                {diffReferenceColumn && col.fieldId !== diffReferenceColumn.fieldId && (
                  <th
                    key={`diff-${colIdx}`}
                    className="text-right py-1 px-3 text-xs font-medium text-purple-600 dark:text-purple-400 bg-gray-50 dark:bg-gray-800"
                  >
                    差值
                  </th>
                )}
              </React.Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {aggregatedRows.map((aggRow) => (
            <tr
              key={aggRow.label}
              className={`border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900 ${
                aggRow.isAggregated ? 'bg-blue-50/30 dark:bg-blue-900/10' : ''
              }`}
            >
              <td className="py-2 px-3 font-medium text-gray-900 dark:text-gray-100 sticky left-0 bg-white dark:bg-gray-950 w-[140px] min-w-[140px] max-w-[140px]">
                <div className="flex items-center gap-1.5">
                  <span className="break-words whitespace-normal text-sm leading-snug">
                    {aggRow.label}
                  </span>
                  {aggRow.isAggregated && (
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-blue-100 dark:bg-blue-900/50 cursor-help">
                            <Info className="w-3 h-3 text-blue-500 dark:text-blue-400" />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="right" className="max-w-xs">
                          <div className="text-xs">
                            <div className="font-medium mb-1">聚合了 {aggRow.originalValues.length} 个值：</div>
                            <div className="text-gray-300 dark:text-gray-400 max-h-32 overflow-auto">
                              {aggRow.originalValues.join('、')}
                            </div>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  )}
                </div>
              </td>
              {columns.map((col, colIdx) => {
                const count = col.values.get(aggRow.label) || 0;
                // 占比按有效行数（effectiveTotal）计算，更具严谨性
                const percentage = col.effectiveTotal > 0 ? (count / col.effectiveTotal * 100) : 0;
                const bgColor = getPercentageColor(percentage, isDarkMode);
                const textColor = getPercentageTextColor(percentage, isDarkMode);
                
                // 差值计算
                const refCount = diffReferenceColumn ? (diffReferenceColumn.values.get(aggRow.label) || 0) : 0;
                const diff = count - refCount;
                const showDiffCol = diffReferenceColumn && col.fieldId !== diffReferenceColumn.fieldId;
                
                return (
                  <React.Fragment key={`${colIdx}-${aggRow.label}`}>
                    <td
                      className="py-2 px-3 text-right font-mono border-l border-gray-100 dark:border-gray-800 cursor-pointer hover:brightness-110 transition-all"
                      style={{ backgroundColor: bgColor, color: textColor }}
                      onClick={() => handleRowClick(aggRow, col)}
                      title={`${count.toLocaleString()} (${percentage.toFixed(2)}%)`}
                    >
                      {count.toLocaleString()}
                    </td>
                    {col.showPercentage && (
                      <td
                        className="py-2 px-3 text-right font-mono"
                        style={{ backgroundColor: bgColor, color: textColor }}
                      >
                        {percentage.toFixed(2)}%
                      </td>
                    )}
                    {showDiffCol && (
                      <td
                        className={`py-2 px-3 text-right font-mono text-xs ${
                          diff > 0 
                            ? 'text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20' 
                            : diff < 0 
                            ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20' 
                            : 'text-gray-400'
                        }`}
                      >
                        {diff > 0 ? '+' : ''}{diff.toLocaleString()}
                      </td>
                    )}
                  </React.Fragment>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {/* 有效总计行（去重后的有效数据量） */}
          <tr className="bg-emerald-50 dark:bg-emerald-900/20 font-semibold border-t-2 border-emerald-300 dark:border-emerald-700">
            <td className="py-2 px-3 text-emerald-700 dark:text-emerald-300 sticky left-0 bg-emerald-50 dark:bg-emerald-900/20">
              <div className="flex items-center gap-1.5">
                <span>有效总计</span>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-800/50 cursor-help">
                        <Info className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-xs">
                      <div className="text-xs">
                        去重后的有效数据行数，占比基于此值计算
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </td>
            {columns.map((col, colIdx) => {
              const effectiveDiff = diffReferenceColumn ? col.effectiveTotal - diffReferenceColumn.effectiveTotal : 0;
              const showDiffCol = diffReferenceColumn && col.fieldId !== diffReferenceColumn.fieldId;
              
              return (
              <React.Fragment key={`effective-${colIdx}`}>
                <td
                  className="py-2 px-3 text-right font-mono text-emerald-900 dark:text-emerald-100 border-l border-emerald-200 dark:border-emerald-700"
                >
                  {col.effectiveTotal.toLocaleString()}
                </td>
                {col.showPercentage && (
                  <td
                    className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400"
                  >
                    100%
                  </td>
                )}
                {showDiffCol && (
                  <td
                    className={`py-2 px-3 text-right font-mono text-xs ${
                      effectiveDiff > 0 
                        ? 'text-green-600 dark:text-green-400' 
                        : effectiveDiff < 0 
                        ? 'text-red-600 dark:text-red-400' 
                        : 'text-gray-400'
                    }`}
                  >
                    {effectiveDiff > 0 ? '+' : ''}{effectiveDiff.toLocaleString()}
                  </td>
                )}
              </React.Fragment>
            );})}
          </tr>
          
          {/* 合计行（未去重，可选显示） */}
          {widget.config.showRawSumRow && (
          <tr className="bg-gray-100 dark:bg-gray-800 font-semibold border-t border-gray-300 dark:border-gray-600">
            <td className="py-2 px-3 text-gray-700 dark:text-gray-200 sticky left-0 bg-gray-100 dark:bg-gray-800">
              <div className="flex items-center gap-1.5">
                <span>合计</span>
                <TooltipProvider delayDuration={200}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex items-center justify-center flex-shrink-0 w-4 h-4 rounded-full bg-gray-200 dark:bg-gray-700 cursor-help">
                        <Info className="w-3 h-3 text-gray-500 dark:text-gray-400" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-xs">
                      <div className="text-xs">
                        各聚合行量级的简单求和（未去重，同一行可能被多次计入）
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
            </td>
            {columns.map((col, colIdx) => {
              const totalDiff = diffReferenceColumn ? col.total - diffReferenceColumn.total : 0;
              const showDiffCol = diffReferenceColumn && col.fieldId !== diffReferenceColumn.fieldId;
              
              return (
              <React.Fragment key={`total-${colIdx}`}>
                <td
                  className="py-2 px-3 text-right font-mono text-gray-900 dark:text-gray-100 border-l border-gray-200 dark:border-gray-700"
                >
                  {col.total.toLocaleString()}
                </td>
                {col.showPercentage && (
                  <td
                    className="py-2 px-3 text-right font-mono text-gray-600 dark:text-gray-400"
                  >
                    -
                  </td>
                )}
                {showDiffCol && (
                  <td
                    className={`py-2 px-3 text-right font-mono text-xs ${
                      totalDiff > 0 
                        ? 'text-green-600 dark:text-green-400' 
                        : totalDiff < 0 
                        ? 'text-red-600 dark:text-red-400' 
                        : 'text-gray-400'
                    }`}
                  >
                    {totalDiff > 0 ? '+' : ''}{totalDiff.toLocaleString()}
                  </td>
                )}
              </React.Fragment>
            );})}
          </tr>
          )}
          
          {/* 汇总指标行 */}
          {summaryMetrics.map((metric, idx) => (
            <tr
              key={idx}
              className="bg-amber-50 dark:bg-amber-900/20 border-t border-amber-200 dark:border-amber-800"
            >
              <td className="py-2 px-3 text-amber-800 dark:text-amber-200 font-medium sticky left-0 bg-amber-50 dark:bg-amber-900/20">
                {metric.label}
              </td>
              {metric.columnValues.map((cv, cvIdx) => (
                <td
                  key={cvIdx}
                  colSpan={getColSpan(columns[cvIdx])}
                  className="py-2 px-3 text-center font-mono font-semibold text-amber-900 dark:text-amber-100 border-l border-amber-200 dark:border-amber-800"
                >
                  {cv.value}
                </td>
              ))}
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}
