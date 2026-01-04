/**
 * 多列枚举值对比表 Widget
 * 支持多列字段对比，自动提取枚举值，显示数量和占比
 */

'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { Info } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { applyFilters } from '@/lib/aggregation';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { Widget, WidgetFilter } from '@/types/visualize';

/**
 * 根据百分比值计算单元格背景色
 * 低值蓝色（冷色）→ 高值橙色（暖色）
 */
function getPercentageColor(percentage: number, isDark: boolean): string {
  if (percentage <= 0) return 'transparent';
  
  const normalized = Math.min(percentage, 100) / 100;
  const t = Math.pow(normalized, 0.6);
  const hue = 220 - t * 190; // 220° to 30°
  
  if (isDark) {
    const saturation = 70 + t * 20;
    const lightness = 30 + t * 10;
    const alpha = 0.25 + t * 0.45;
    return `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`;
  } else {
    const saturation = 75 + t * 20;
    const lightness = 92 - t * 25;
    const alpha = 0.5 + t * 0.4;
    return `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`;
  }
}

/**
 * 根据百分比值决定文字颜色
 */
function getPercentageTextColor(percentage: number, isDark: boolean): string {
  if (percentage >= 50) {
    return isDark ? 'rgb(255, 237, 213)' : 'rgb(124, 45, 18)';
  }
  if (percentage >= 25) {
    return isDark ? 'rgb(254, 249, 195)' : 'rgb(113, 63, 18)';
  }
  if (percentage >= 10) {
    return isDark ? 'rgb(207, 250, 254)' : 'rgb(21, 94, 117)';
  }
  return isDark ? 'rgb(191, 219, 254)' : 'rgb(30, 64, 175)';
}

interface ComparisonTableWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
}

interface ColumnData {
  fieldId: string;
  label: string;
  showPercentage: boolean;
  total: number;       // 有效数据行数（用于百分比分母）
  sumCount: number;    // 所有选项出现次数的总和（用于合计行显示）
  values: Map<string, number>; // enumValue -> count
}

export function ComparisonTableWidget({ widget, onDrillDown, externalFilters }: ComparisonTableWidgetProps) {
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const fields = useAppStore((state) => state.currentProject?.fields || []);

  // 检测深色模式
  const [isDarkMode, setIsDarkMode] = useState(false);
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };
    checkDarkMode();
    const observer = new MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, { 
      attributes: true, 
      attributeFilter: ['class'] 
    });
    return () => observer.disconnect();
  }, []);

  // 计算对比数据
  const { columns, allEnumValues } = useMemo(() => {
    const comparisonColumns = widget.config.comparisonColumns || [];
    if (comparisonColumns.length === 0) {
      return { columns: [], allEnumValues: [] };
    }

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

    // 优先使用第一列字段配置的 options 作为行维度来源（与聚合表保持一致）
    const firstColConfig = comparisonColumns[0];
    const firstField = firstColConfig ? fields.find(f => f.id === firstColConfig.fieldId) : null;
    const sourceFieldOptions = firstField?.config?.options as string[] | undefined;
    
    // 收集所有枚举值
    let enumSet: Set<string>;
    
    if (sourceFieldOptions && sourceFieldOptions.length > 0) {
      // 使用字段配置的 options 作为行维度来源
      enumSet = new Set(sourceFieldOptions);
    } else {
      // 回退：从数据中收集所有枚举值（平铺多选值）
      enumSet = new Set<string>();
      for (const colConfig of comparisonColumns) {
        for (const row of filteredRows) {
          const cellValue = row[colConfig.fieldId];
          const options = splitCellValue(cellValue);
          for (const option of options) {
            enumSet.add(option);
          }
        }
      }
    }

    const columnsData: ColumnData[] = [];

    for (const colConfig of comparisonColumns) {
      const field = fields.find(f => f.id === colConfig.fieldId);
      const values = new Map<string, number>();
      let total = 0;

      for (const row of filteredRows) {
        const cellValue = row[colConfig.fieldId];
        const options = splitCellValue(cellValue);
        
        // 只有当该行有有效选项时才计入 total（统计有效数据行数）
        if (options.length > 0) {
          total++;
        }
        
        // 每个选项值独立统计：包含该选项的行数
        for (const option of options) {
          // 检查该选项是否在行维度中（使用字段配置时需要检查）
          if (enumSet.has(option)) {
            values.set(option, (values.get(option) || 0) + 1);
          }
        }
      }

      // 计算所有选项出现次数的总和（用于合计行显示）
      let sumCount = 0;
      for (const count of values.values()) {
        sumCount += count;
      }

      columnsData.push({
        fieldId: colConfig.fieldId,
        label: colConfig.label || field?.name || colConfig.fieldId,
        showPercentage: colConfig.showPercentage !== false,
        total,
        sumCount,
        values,
      });
    }

    // 对枚举值排序
    const sortedEnumValues = Array.from(enumSet).sort((a, b) => {
      // 优先级排序：G > S+ > S > S- > B，其他按字母排序
      const priority: Record<string, number> = { 'G': 1, 'S+': 2, 'S': 3, 'S-': 4, 'B': 5 };
      const pa = priority[a] || 100;
      const pb = priority[b] || 100;
      if (pa !== pb) return pa - pb;
      // 尝试数值排序（降序）
      const na = parseFloat(a);
      const nb = parseFloat(b);
      if (!isNaN(na) && !isNaN(nb)) return nb - na;
      return a.localeCompare(b);
    });

    return { columns: columnsData, allEnumValues: sortedEnumValues };
  }, [rows, fields, widget.config, externalFilters]);

  // 获取配置
  const showRowAverage = widget.config.showRowAverage ?? false;
  const showDiff = widget.config.showComparisonDiff ?? false;
  const referenceColumnId = widget.config.comparisonReferenceColumnId;
  const referenceColumn = referenceColumnId ? columns.find(c => c.fieldId === referenceColumnId) : columns[0];

  // 计算每行的平均值（仅对数值型枚举值有效）
  const rowAverages = useMemo(() => {
    if (!showRowAverage) return new Map<string, number | null>();
    
    const averages = new Map<string, number | null>();
    for (const enumValue of allEnumValues) {
      // 尝试将枚举值解析为数字
      const numValue = parseFloat(enumValue);
      if (isNaN(numValue)) {
        averages.set(enumValue, null);
        continue;
      }
      
      // 计算该数值在所有列中出现次数的加权平均
      let totalCount = 0;
      let weightedSum = 0;
      for (const col of columns) {
        const count = col.values.get(enumValue) || 0;
        totalCount += count;
        weightedSum += count * numValue;
      }
      
      averages.set(enumValue, totalCount > 0 ? weightedSum / totalCount : null);
    }
    return averages;
  }, [showRowAverage, allEnumValues, columns]);

  // 计算列平均值（用于底部汇总）
  const columnAverages = useMemo(() => {
    if (!showRowAverage) return new Map<string, number>();
    
    const averages = new Map<string, number>();
    for (const col of columns) {
      let totalCount = 0;
      let weightedSum = 0;
      
      for (const [enumValue, count] of col.values) {
        const numValue = parseFloat(enumValue);
        if (!isNaN(numValue)) {
          totalCount += count;
          weightedSum += count * numValue;
        }
      }
      
      averages.set(col.fieldId, totalCount > 0 ? weightedSum / totalCount : 0);
    }
    return averages;
  }, [showRowAverage, columns]);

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
  const handleRowClick = (enumValue: string, column: ColumnData) => {
    if (!onDrillDown) return;
    
    // 应用过滤条件时，需要包含外部筛选条件
    const filteredRows = applyFilters(rows, widget.config, externalFilters);
    const drillRows = filteredRows.filter(row => {
      // 拆分列字段的值，检查是否有任一值匹配目标枚举值
      const options = splitCellValueForDrill(row[column.fieldId]);
      return options.includes(enumValue);
    });
    
    onDrillDown(`${column.label} - ${enumValue}`, drillRows);
  };

  if (columns.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <p className="text-sm">请配置对比列</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-auto p-2">
      <table className="w-full text-sm border-collapse">
        <thead>
          {/* 第一行：列标题 */}
          <tr className="border-b-2 border-gray-300 dark:border-gray-600">
            <th className="text-left py-2 px-3 font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 sticky left-0 w-[140px] min-w-[140px] max-w-[140px]">
              枚举值
            </th>
            {columns.map((col) => {
              // 计算该列需要的 colSpan：量级 + (占比?) + (差值?)
              const colSpan = 1 + (col.showPercentage ? 1 : 0) + (showDiff && referenceColumn && col.fieldId !== referenceColumn.fieldId ? 1 : 0);
              return (
                <th
                  key={col.fieldId}
                  colSpan={colSpan}
                  className="text-center py-2 px-3 font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700"
                >
                  <TooltipProvider delayDuration={300}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="block truncate max-w-[100px] cursor-help" title={col.label}>
                          {col.label}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        <span className="text-xs">{col.label}</span>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </th>
              );
            })}
          </tr>
          {/* 第二行：子标题（量级/占比/差值） */}
          <tr className="border-b border-gray-200 dark:border-gray-700">
            <th className="text-left py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 sticky left-0">
              
            </th>
            {columns.map((col) => (
              <React.Fragment key={col.fieldId}>
                <th
                  className="text-right py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700"
                >
                  量级
                </th>
                {col.showPercentage && (
                  <th
                    className="text-right py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800"
                  >
                    占比
                  </th>
                )}
                {showDiff && referenceColumn && col.fieldId !== referenceColumn.fieldId && (
                  <th
                    className="text-right py-1 px-3 text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800"
                  >
                    差值
                  </th>
                )}
              </React.Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {allEnumValues.map((enumValue) => (
            <tr
              key={enumValue}
              className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900"
            >
              <td className="py-2 px-3 font-medium text-gray-900 dark:text-gray-100 sticky left-0 bg-white dark:bg-gray-950 w-[140px] min-w-[140px] max-w-[140px]">
                <span className="block break-words whitespace-normal text-sm leading-snug">
                  {enumValue}
                </span>
              </td>
              {columns.map((col) => {
                const count = col.values.get(enumValue) || 0;
                const percentage = col.total > 0 ? (count / col.total * 100) : 0;
                const bgColor = getPercentageColor(percentage, isDarkMode);
                const textColor = getPercentageTextColor(percentage, isDarkMode);
                
                // 计算差值（与参照列对比）
                const refCount = referenceColumn ? (referenceColumn.values.get(enumValue) || 0) : 0;
                const diff = count - refCount;
                const showDiffForCol = showDiff && referenceColumn && col.fieldId !== referenceColumn.fieldId;
                
                return (
                  <React.Fragment key={`${col.fieldId}-${enumValue}`}>
                    <td
                      className="py-2 px-3 text-right font-mono border-l border-gray-100 dark:border-gray-800 cursor-pointer hover:brightness-110 transition-all"
                      style={{ backgroundColor: bgColor, color: textColor }}
                      onClick={() => handleRowClick(enumValue, col)}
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
                    {showDiffForCol && (
                      <td
                        className={`py-2 px-3 text-right font-mono text-xs ${
                          diff > 0 ? 'text-green-600 dark:text-green-400' : 
                          diff < 0 ? 'text-red-600 dark:text-red-400' : 
                          'text-gray-400'
                        }`}
                      >
                        {diff > 0 ? '+' : ''}{diff}
                      </td>
                    )}
                  </React.Fragment>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {/* 合计行 */}
          <tr className="bg-gray-100 dark:bg-gray-800 font-semibold border-t-2 border-gray-300 dark:border-gray-600">
            <td className="py-2 px-3 text-gray-700 dark:text-gray-200 sticky left-0 bg-gray-100 dark:bg-gray-800">
              合计
            </td>
            {columns.map((col) => {
              const showDiffForCol = showDiff && referenceColumn && col.fieldId !== referenceColumn.fieldId;
              const refSumCount = referenceColumn?.sumCount || 0;
              const diff = col.sumCount - refSumCount;
              
              return (
                <React.Fragment key={`${col.fieldId}-total-group`}>
                  <td
                    className="py-2 px-3 text-right font-mono text-gray-900 dark:text-gray-100 border-l border-gray-200 dark:border-gray-700"
                  >
                    {col.sumCount.toLocaleString()}
                  </td>
                  {col.showPercentage && (
                    <td
                      className="py-2 px-3 text-right font-mono text-gray-600 dark:text-gray-400"
                    >
                      -
                    </td>
                  )}
                  {showDiffForCol && (
                    <td
                      className={`py-2 px-3 text-right font-mono text-xs ${
                        diff > 0 ? 'text-green-600 dark:text-green-400' : 
                        diff < 0 ? 'text-red-600 dark:text-red-400' : 
                        'text-gray-400'
                      }`}
                    >
                      {diff > 0 ? '+' : ''}{diff}
                    </td>
                  )}
                </React.Fragment>
              );
            })}
          </tr>
          {/* 平均值行（仅当启用时显示） */}
          {showRowAverage && (
            <tr className="bg-blue-50 dark:bg-blue-900/30 font-semibold">
              <td className="py-2 px-3 text-blue-700 dark:text-blue-300 sticky left-0 bg-blue-50 dark:bg-blue-900/30">
                平均值
              </td>
              {columns.map((col) => {
                const avg = columnAverages.get(col.fieldId) || 0;
                const showDiffForCol = showDiff && referenceColumn && col.fieldId !== referenceColumn.fieldId;
                const refAvg = referenceColumn ? (columnAverages.get(referenceColumn.fieldId) || 0) : 0;
                const avgDiff = avg - refAvg;
                
                return (
                  <React.Fragment key={`${col.fieldId}-avg-group`}>
                    <td
                      className="py-2 px-3 text-right font-mono text-blue-900 dark:text-blue-100 border-l border-blue-200 dark:border-blue-800"
                    >
                      {avg.toFixed(2)}
                    </td>
                    {col.showPercentage && (
                      <td className="py-2 px-3 text-right font-mono text-blue-600 dark:text-blue-400">
                        -
                      </td>
                    )}
                    {showDiffForCol && (
                      <td
                        className={`py-2 px-3 text-right font-mono text-xs ${
                          avgDiff > 0 ? 'text-green-600 dark:text-green-400' : 
                          avgDiff < 0 ? 'text-red-600 dark:text-red-400' : 
                          'text-gray-400'
                        }`}
                      >
                        {avgDiff > 0 ? '+' : ''}{avgDiff.toFixed(2)}
                      </td>
                    )}
                  </React.Fragment>
                );
              })}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}
