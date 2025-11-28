/**
 * Dashboard 画布组件
 * 支持拖拽、调整大小的可视化看板
 */

'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import GridLayout, { Layout } from 'react-grid-layout';
import { Settings, X, GripVertical } from 'lucide-react';
import { WidgetRenderer } from './WidgetRenderer';
import type { Widget, LayoutItem, DashboardConfig } from '@/types/visualize';

import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

interface DashboardCanvasProps {
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onEditWidget: (widget: Widget) => void;
  onDrillDown?: (title: string, rows: any[]) => void;
  isEditing?: boolean;
}

export function DashboardCanvas({
  config,
  onConfigChange,
  onEditWidget,
  onDrillDown,
  isEditing = true,
}: DashboardCanvasProps) {
  const [containerWidth, setContainerWidth] = useState(1200);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 只在挂载时监听一次宽度变化，避免死循环
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // 转换为 react-grid-layout 格式
  const layout: Layout[] = config.layout.map((item) => ({
    i: item.i,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    minW: item.minW,
    minH: item.minH,
  }));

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

  if (config.widgets.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <div className="text-center">
          <p className="text-lg mb-2">暂无图表</p>
          <p className="text-sm">点击上方工具栏添加图表</p>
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
        {config.widgets.map((widget) => (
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
              <WidgetRenderer widget={widget} onDrillDown={onDrillDown} />
            </div>
          </div>
        ))}
      </GridLayout>
    </div>
  );
}
