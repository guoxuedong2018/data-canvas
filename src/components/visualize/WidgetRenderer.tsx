/**
 * Widget 渲染分发器
 */

'use client';

import { KpiWidget } from './KpiWidget';
import { BarWidget } from './BarWidget';
import { LineWidget } from './LineWidget';
import { PieWidget } from './PieWidget';
import { TableWidget } from './TableWidget';
import { ComparisonTableWidget } from './ComparisonTableWidget';
import { AggregationTableWidget } from './AggregationTableWidget';
import { ContainerWidget } from './ContainerWidget';
import type { Widget, WidgetFilter, DashboardConfig } from '@/types/visualize';

interface WidgetRendererProps {
  widget: Widget;
  onDrillDown?: (title: string, rows: any[]) => void;
  /** 外部传入的筛选条件（来自容器） */
  externalFilters?: WidgetFilter[];
  /** Tab 级全局筛选条件 */
  globalFilters?: WidgetFilter[];
  /** 当前看板配置（容器组件需要用来查找子组件） */
  dashboardConfig?: DashboardConfig;
  /** 编辑组件回调（容器需要透传） */
  onEditWidget?: (widget: Widget) => void;
  /** 配置变更回调（容器更新筛选条件时使用） */
  onConfigChange?: (config: DashboardConfig) => void;
}

export function WidgetRenderer({
  widget,
  onDrillDown,
  externalFilters,
  globalFilters,
  dashboardConfig,
  onEditWidget,
  onConfigChange,
}: WidgetRendererProps) {
  // 合并全局筛选 + 容器/外部筛选，统一作为 externalFilters 传给各 Widget
  const mergedFilters: WidgetFilter[] = [
    ...(globalFilters || []),
    ...(externalFilters || []),
  ];

  switch (widget.type) {
    case 'kpi':
      return <KpiWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'bar':
      return <BarWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'line':
      return <LineWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'pie':
      return <PieWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'table':
      return <TableWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'comparison-table':
      return <ComparisonTableWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'aggregation-table':
      return <AggregationTableWidget widget={widget} onDrillDown={onDrillDown} externalFilters={mergedFilters} />;
    case 'container':
      return (
        <ContainerWidget
          widget={widget}
          allWidgets={dashboardConfig?.widgets || []}
          onDrillDown={onDrillDown}
          onEditWidget={onEditWidget}
          dashboardConfig={dashboardConfig}
          onConfigChange={onConfigChange}
          globalFilters={globalFilters}
        />
      );
    default:
      return (
        <div className="h-full flex items-center justify-center text-gray-400">
          <p className="text-sm">未知的图表类型</p>
        </div>
      );
  }
}
