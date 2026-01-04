/**
 * Widget 工具栏
 * 添加各类图表 Widget
 */

'use client';

import { Hash, BarChart3, LineChart, PieChart, Table, Plus, Columns, Layers, LayoutGrid } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { WidgetType, Widget, LayoutItem, DashboardConfig } from '@/types/visualize';
import { DEFAULT_LAYOUT_SIZE, DEFAULT_WIDGET_CONFIG } from '@/types/visualize';

interface WidgetToolbarProps {
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onEditWidget: (widget: Widget) => void;
}

const WIDGET_OPTIONS: Array<{
  type: WidgetType;
  label: string;
  icon: React.ReactNode;
  description: string;
  category?: 'basic' | 'advanced' | 'layout';
}> = [
  {
    type: 'kpi',
    label: 'KPI 卡片',
    icon: <Hash className="w-4 h-4" />,
    description: '单一数值指标展示',
    category: 'basic',
  },
  {
    type: 'bar',
    label: '柱状图',
    icon: <BarChart3 className="w-4 h-4" />,
    description: '分类数据对比',
    category: 'basic',
  },
  {
    type: 'line',
    label: '折线图',
    icon: <LineChart className="w-4 h-4" />,
    description: '趋势变化展示',
    category: 'basic',
  },
  {
    type: 'pie',
    label: '饼图',
    icon: <PieChart className="w-4 h-4" />,
    description: '占比分布展示',
    category: 'basic',
  },
  {
    type: 'table',
    label: '数据表',
    icon: <Table className="w-4 h-4" />,
    description: '聚合数据表格',
    category: 'basic',
  },
  {
    type: 'comparison-table',
    label: '多列对比表',
    icon: <Columns className="w-4 h-4" />,
    description: '多字段枚举值分布对比',
    category: 'advanced',
  },
  {
    type: 'aggregation-table',
    label: '自定义聚合表',
    icon: <Layers className="w-4 h-4" />,
    description: '自定义行聚合规则统计',
    category: 'advanced',
  },
  {
    type: 'container',
    label: '图表容器',
    icon: <LayoutGrid className="w-4 h-4" />,
    description: '组合多个图表，共享筛选条件',
    category: 'layout',
  },
];

export function WidgetToolbar({ config, onConfigChange, onEditWidget }: WidgetToolbarProps) {
  // 计算新 Widget 的位置（找到最下方）
  const getNewWidgetPosition = (): { x: number; y: number } => {
    if (config.layout.length === 0) {
      return { x: 0, y: 0 };
    }

    // 找到最下方的 y 坐标
    let maxY = 0;
    for (const item of config.layout) {
      const bottom = item.y + item.h;
      if (bottom > maxY) {
        maxY = bottom;
      }
    }

    return { x: 0, y: maxY };
  };

  // 添加新 Widget
  const handleAddWidget = (type: WidgetType) => {
    const widgetId = `widget-${Date.now()}`;
    const size = DEFAULT_LAYOUT_SIZE[type];
    const position = getNewWidgetPosition();

    const newWidget: Widget = {
      id: widgetId,
      type,
      title: WIDGET_OPTIONS.find((o) => o.type === type)?.label || '新图表',
      config: { ...DEFAULT_WIDGET_CONFIG },
    };

    const newLayoutItem: LayoutItem = {
      i: widgetId,
      x: position.x,
      y: position.y,
      ...size,
    };

    const updatedConfig: DashboardConfig = {
      widgets: [...config.widgets, newWidget],
      layout: [...config.layout, newLayoutItem],
    };

    onConfigChange(updatedConfig);
    
    // 自动打开配置面板
    setTimeout(() => onEditWidget(newWidget), 100);
  };

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Plus className="w-4 h-4" />
            添加图表
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {/* 基础图表 */}
          <div className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            基础图表
          </div>
          {WIDGET_OPTIONS.filter(o => o.category === 'basic').map((option) => (
            <DropdownMenuItem
              key={option.type}
              onClick={() => handleAddWidget(option.type)}
              className="flex items-center gap-3 py-2"
            >
              <span className="text-gray-500">{option.icon}</span>
              <div>
                <div className="font-medium">{option.label}</div>
                <div className="text-xs text-gray-400">{option.description}</div>
              </div>
            </DropdownMenuItem>
          ))}
          
          <DropdownMenuSeparator />
          
          {/* 高级分析表 */}
          <div className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            高级分析表
          </div>
          {WIDGET_OPTIONS.filter(o => o.category === 'advanced').map((option) => (
            <DropdownMenuItem
              key={option.type}
              onClick={() => handleAddWidget(option.type)}
              className="flex items-center gap-3 py-2"
            >
              <span className="text-blue-500">{option.icon}</span>
              <div>
                <div className="font-medium">{option.label}</div>
                <div className="text-xs text-gray-400">{option.description}</div>
              </div>
            </DropdownMenuItem>
          ))}
          
          <DropdownMenuSeparator />
          
          {/* 布局组件 */}
          <div className="px-2 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
            布局组件
          </div>
          {WIDGET_OPTIONS.filter(o => o.category === 'layout').map((option) => (
            <DropdownMenuItem
              key={option.type}
              onClick={() => handleAddWidget(option.type)}
              className="flex items-center gap-3 py-2"
            >
              <span className="text-purple-500">{option.icon}</span>
              <div>
                <div className="font-medium">{option.label}</div>
                <div className="text-xs text-gray-400">{option.description}</div>
              </div>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
