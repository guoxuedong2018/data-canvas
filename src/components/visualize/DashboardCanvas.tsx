/**
 * Dashboard 画布组件
 * 支持拖拽、调整大小的可视化看板
 */

'use client';

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import GridLayout, { Layout } from 'react-grid-layout';
import { Settings, X, GripVertical, Copy } from 'lucide-react';
import { WidgetRenderer } from './WidgetRenderer';
import type { Widget, LayoutItem, DashboardConfig, WidgetFilter, DEFAULT_LAYOUT_SIZE } from '@/types/visualize';
import { DEFAULT_LAYOUT_SIZE as layoutDefaults } from '@/types/visualize';

import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

interface DashboardCanvasProps {
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onEditWidget: (widget: Widget) => void;
  onDrillDown?: (title: string, rows: any[]) => void;
  isEditing?: boolean;
  /** Tab 级全局筛选条件 */
  globalFilters?: WidgetFilter[];
}

export function DashboardCanvas({
  config,
  onConfigChange,
  onEditWidget,
  onDrillDown,
  isEditing = true,
  globalFilters,
}: DashboardCanvasProps) {
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 收集所有被容器关联的 Widget ID
  const containedWidgetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of config.widgets) {
      if (w.type === 'container' && w.config.containerWidgetIds) {
        for (const childId of w.config.containerWidgetIds) {
          ids.add(childId);
        }
      }
    }
    return ids;
  }, [config.widgets]);

  // 过滤掉已被容器关联的 Widget（它们会在容器内部渲染）
  const visibleWidgets = useMemo(() => {
    return config.widgets.filter(w => !containedWidgetIds.has(w.id));
  }, [config.widgets, containedWidgetIds]);

  // 监听容器宽度变化
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    
    // 立即获取一次宽度
    const initialWidth = node.getBoundingClientRect().width;
    if (initialWidth > 0) {
      setContainerWidth(initialWidth);
    }
    
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newWidth = entry.contentRect.width;
        if (newWidth > 0) {
          setContainerWidth(newWidth);
        }
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [config.widgets.length]); // 当 widgets 数量变化时重新测量

  // 转换为 react-grid-layout 格式
  // 动态应用最新的 minW/minH 配置，覆盖数据库中的旧值
  const layout: Layout[] = config.layout.map((item) => {
    const widget = config.widgets.find(w => w.id === item.i);
    const typeDefaults = widget ? layoutDefaults[widget.type] : null;
    return {
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      // 优先使用 DEFAULT_LAYOUT_SIZE 中的最新配置
      minW: typeDefaults?.minW ?? item.minW ?? 2,
      minH: typeDefaults?.minH ?? item.minH ?? 2,
    };
  });

  // 处理布局变化
  const handleLayoutChange = (newLayout: Layout[]) => {
    if (!isEditing) return;
    
    const updatedLayout: LayoutItem[] = newLayout.map((item) => ({
      i: item.i,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      minW: item.minW,
      minH: item.minH,
    }));

    onConfigChange({
      ...config,
      layout: updatedLayout,
    });
  };

  // 删除 Widget
  const handleDeleteWidget = (widgetId: string) => {
    onConfigChange({
      widgets: config.widgets.filter((w) => w.id !== widgetId),
      layout: config.layout.filter((l) => l.i !== widgetId),
    });
  };

  // 复制 Widget
  const handleCopyWidget = (widget: Widget) => {
    // 生成新的 Widget ID
    const newWidgetId = `widget-${Date.now()}`;
    
    // 深拷贝 Widget 配置
    const newWidget: Widget = {
      ...widget,
      id: newWidgetId,
      title: `${widget.title} (副本)`,
      config: JSON.parse(JSON.stringify(widget.config)),
    };
    
    // 查找原 Widget 的布局信息
    const originalLayout = config.layout.find(l => l.i === widget.id);
    
    // 计算新 Widget 的位置（放在原图表正下方）
    const newLayoutItem: LayoutItem = {
      i: newWidgetId,
      x: originalLayout?.x ?? 0,
      y: originalLayout ? originalLayout.y + originalLayout.h : 0,
      w: originalLayout?.w ?? layoutDefaults[widget.type]?.w ?? 6,
      h: originalLayout?.h ?? layoutDefaults[widget.type]?.h ?? 4,
      minW: originalLayout?.minW ?? layoutDefaults[widget.type]?.minW ?? 2,
      minH: originalLayout?.minH ?? layoutDefaults[widget.type]?.minH ?? 2,
    };
    
    onConfigChange({
      widgets: [...config.widgets, newWidget],
      layout: [...config.layout, newLayoutItem],
    });
  };

  if (config.widgets.length === 0) {
    return (
      <div ref={containerRef} className="h-full w-full flex items-center justify-center text-gray-400">
        <div className="text-center">
          <p className="text-lg mb-2">暂无图表</p>
          <p className="text-sm">点击上方工具栏添加图表</p>
        </div>
      </div>
    );
  }

  // 等待容器宽度就绪
  if (containerWidth === 0) {
    return (
      <div ref={containerRef} className="h-full w-full overflow-auto p-4">
        <div className="h-full flex items-center justify-center text-gray-400">
          <div className="text-center">
            <p className="text-sm">加载中...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="h-full w-full overflow-auto p-4">
      <GridLayout
        className="layout"
        layout={layout}
        cols={12}
        rowHeight={60}
        width={containerWidth - 32}
        onLayoutChange={handleLayoutChange}
        isDraggable={isEditing}
        isResizable={isEditing}
        draggableHandle=".widget-drag-handle"
        margin={[16, 16]}
      >
        {visibleWidgets.map((widget) => (
          <div
            key={widget.id}
            className="bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden"
          >
            {/* Widget Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
              <div className="flex items-center gap-2">
                {isEditing && (
                  <GripVertical className="w-4 h-4 text-gray-400 cursor-move widget-drag-handle" />
                )}
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">
                  {widget.title || '未命名图表'}
                </span>
              </div>
              {isEditing && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleCopyWidget(widget)}
                    className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                    title="复制"
                  >
                    <Copy className="w-3.5 h-3.5 text-gray-500" />
                  </button>
                  <button
                    onClick={() => onEditWidget(widget)}
                    className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                    title="配置"
                  >
                    <Settings className="w-3.5 h-3.5 text-gray-500" />
                  </button>
                  <button
                    onClick={() => handleDeleteWidget(widget.id)}
                    className="p-1 hover:bg-red-100 dark:hover:bg-red-900/30 rounded transition-colors"
                    title="删除"
                  >
                    <X className="w-3.5 h-3.5 text-gray-500 hover:text-red-500" />
                  </button>
                </div>
              )}
            </div>
            {/* Widget Content */}
            <div className="h-[calc(100%-40px)]">
              <WidgetRenderer
                widget={widget}
                onDrillDown={onDrillDown}
                dashboardConfig={config}
                onEditWidget={isEditing ? onEditWidget : undefined}
                onConfigChange={onConfigChange}
                globalFilters={globalFilters}
              />
            </div>
          </div>
        ))}
      </GridLayout>
    </div>
  );
}
