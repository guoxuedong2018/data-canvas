/**
 * 饼图 Widget
 */

'use client';

import { useMemo } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useAppStore } from '@/lib/store';
import { computeAggregation, applyFilters, toLabel } from '@/lib/aggregation';
import type { Widget, WidgetFilter } from '@/types/visualize';

interface PieWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
}

export function PieWidget({ widget, onDrillDown, externalFilters }: PieWidgetProps) {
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

  const handlePieClick = (entry: any) => {
    if (!onDrillDown || !entry) return;
    
    const label = entry.name;
    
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

  const chartData = data.values.map((v) => ({
    name: v.label,
    value: v.value,
    color: v.color,
  }));

  const showLegend = widget.config.showLegend !== false;

  return (
    <div className="h-full w-full p-2">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
                    <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={showLegend ? '40%' : '30%'}
            outerRadius={showLegend ? '70%' : '80%'}
            paddingAngle={2}
            dataKey="value"
            label={widget.config.showLabel !== false ? ({ name, percent }: { name?: string; percent?: number }) => {
              const displayName = name || '';
              const displayPercent = percent ?? 0;
              return `${displayName.length > 8 ? displayName.slice(0, 8) + '..' : displayName} ${(displayPercent * 100).toFixed(0)}%`;
            } : false}
            labelLine={widget.config.showLabel !== false}
            onClick={handlePieClick}
            cursor="pointer"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value: number, name: string) => [value, name]}
            contentStyle={{
              backgroundColor: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              fontSize: '12px',
            }}
          />
          {showLegend && (
            <Legend
              layout="vertical"
              align="right"
              verticalAlign="middle"
              wrapperStyle={{ fontSize: '11px' }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
