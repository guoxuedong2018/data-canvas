/**
 * Widget 渲染分发器
 */

'use client';

import { KpiWidget } from './KpiWidget';
import { BarWidget } from './BarWidget';
import { LineWidget } from './LineWidget';
import { PieWidget } from './PieWidget';
import { TableWidget } from './TableWidget';
import type { Widget } from '@/types/visualize';

interface WidgetRendererProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
}

export function WidgetRenderer({ widget, onDrillDown }: WidgetRendererProps) {
  switch (widget.type) {
    case 'kpi':
      return <KpiWidget widget={widget} onDrillDown={onDrillDown} />;
    case 'bar':
      return <BarWidget widget={widget} onDrillDown={onDrillDown} />;
    case 'line':
      return <LineWidget widget={widget} onDrillDown={onDrillDown} />;
    case 'pie':
      return <PieWidget widget={widget} onDrillDown={onDrillDown} />;
    case 'table':
      return <TableWidget widget={widget} onDrillDown={onDrillDown} />;
    default:
      return (
        <div className="h-full flex items-center justify-center text-gray-400">
          <p className="text-sm">未知的图表类型</p>
        </div>
      );
  }
}
