/**
 * 柱状图 Widget
 */

'use client';

import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { useAppStore } from '@/lib/store';
import { computeAggregation, applyFilters, toLabel } from '@/lib/aggregation';
import type { Widget, WidgetFilter } from '@/types/visualize';

interface BarWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
}

export function BarWidget({ widget, onDrillDown, externalFilters }: BarWidgetProps) {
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

  const handleBarClick = (entry: any) => {
    if (!onDrillDown || !entry) return;
    
    const label = entry.fullName;
    
    // 1. 应用过滤条件（包含外部筛选）
    let filtered = applyFilters(rows, widget.config, externalFilters);
    
    // 2. 应用分组过滤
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
    name: v.label.length > 10 ? v.label.slice(0, 10) + '...' : v.label,
    fullName: v.label,
    value: v.value,
    color: v.color,
  }));

  return (
    <div className="h-full w-full p-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis 
            dataKey="name" 
            tick={{ fontSize: 11 }} 
            angle={-30}
            textAnchor="end"
            height={50}
          />
          <YAxis tick={{ fontSize: 11 }} width={40} />
          <Tooltip
            formatter={(value: number) => [value, '数值']}
            labelFormatter={(label, payload) => {
              if (payload && payload[0]) {
                return payload[0].payload.fullName;
              }
              return label;
            }}
            contentStyle={{
              backgroundColor: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              fontSize: '12px',
            }}
          />
          <Bar
            dataKey="value"
            radius={[4, 4, 0, 0]}
            onClick={handleBarClick}
            cursor="pointer"
          >
            {chartData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
