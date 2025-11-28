/**
 * KPI 数字卡片 Widget
 */

'use client';

import { useMemo } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { computeAggregation, formatNumber, applyFilters } from '@/lib/aggregation';
import type { Widget } from '@/types/visualize';

interface KpiWidgetProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
}

export function KpiWidget({ widget, onDrillDown }: KpiWidgetProps) {
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const fields = useAppStore((state) => state.currentProject?.fields || []);

  const data = useMemo(() => {
    if (!widget.config.fieldId) return null;
    return computeAggregation(rows, fields, widget.config);
  }, [rows, fields, widget.config]);

  const field = useMemo(() => {
    return fields.find((f) => f.id === widget.config.fieldId);
  }, [fields, widget.config.fieldId]);

  const handleClick = () => {
    if (!onDrillDown) return;
    const filtered = applyFilters(rows, widget.config);
    onDrillDown(widget.title || field?.name || 'KPI', filtered);
  };

  if (!data || !field) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <p className="text-sm">请配置数据字段</p>
      </div>
    );
  }

  const { prefix = '', suffix = '' } = widget.config;
  const displayValue = formatNumber(data.total, { prefix, suffix });

  return (
    <div 
      className="h-full flex flex-col justify-center px-4 cursor-pointer hover:bg-gray-50 transition-colors"
      onClick={handleClick}
    >
      <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">
        {displayValue}
      </div>
      <div className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {widget.title || field.name}
      </div>
    </div>
  );
}
