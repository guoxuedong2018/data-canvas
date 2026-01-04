/**
 * 数据表格 Widget
 */

'use client';

import { useMemo } from 'react';
import { useAppStore } from '@/lib/store';
import { computeAggregation, applyFilters, toLabel } from '@/lib/aggregation';
import type { Widget, WidgetFilter } from '@/types/visualize';

interface TableWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
}

export function TableWidget({ widget, onDrillDown, externalFilters }: TableWidgetProps) {
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const fields = useAppStore((state) => state.currentProject?.fields || []);

  const data = useMemo(() => {
    if (!widget.config.fieldId) return null;
    // 合并外部筛选条件
    const configWithFilters = externalFilters?.length 
      ? { ...widget.config, filters: [...(widget.config.filters || []), ...externalFilters] }
      : widget.config;
    return computeAggregation(rows, fields, configWithFilters);
  }, [rows, fields, widget.config, externalFilters]);

  const groupByField = useMemo(() => {
    return fields.find((f) => f.id === widget.config.groupByFieldId);
  }, [fields, widget.config.groupByFieldId]);

  const valueField = useMemo(() => {
    return fields.find((f) => f.id === widget.config.fieldId);
  }, [fields, widget.config.fieldId]);

  const handleRowClick = (label: string) => {
    if (!onDrillDown) return;
    
    let filtered = applyFilters(rows, widget.config, externalFilters);
    
    if (widget.config.groupByFieldId) {
      filtered = filtered.filter(row => {
        const rowValue = row[widget.config.groupByFieldId!];
        return toLabel(rowValue) === label;
      });
    }
    
    onDrillDown(`${widget.title} - ${label}`, filtered);
  };

  if (!data || data.values.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <p className="text-sm">请配置数据字段</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-auto p-2">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700">
            <th className="text-left py-2 px-3 font-medium text-gray-600 dark:text-gray-300">
              {groupByField?.name || '分组'}
            </th>
            <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-gray-300">
              {valueField?.name || '数值'}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.values.map((row, index) => (
            <tr 
              key={index} 
              className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900 cursor-pointer"
              onClick={() => handleRowClick(row.label)}
            >
              <td className="py-2 px-3 text-gray-900 dark:text-gray-100">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  {row.label}
                </div>
              </td>
              <td className="py-2 px-3 text-right font-mono text-gray-900 dark:text-gray-100">
                {row.value.toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-gray-50 dark:bg-gray-800">
            <td className="py-2 px-3 font-medium text-gray-600 dark:text-gray-300">
              总计
            </td>
            <td className="py-2 px-3 text-right font-mono font-medium text-gray-900 dark:text-gray-100">
              {data.total.toLocaleString()}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
