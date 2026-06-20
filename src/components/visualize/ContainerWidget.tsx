/**
 * ContainerWidget - 图表容器组件
 * 
 * 功能：
 * - 容器包含多个子 Widget，共享容器级筛选条件
 * - 子 Widget 会继承容器的筛选条件
 * - 支持在容器顶部通过 Popover 编辑筛选条件
 * - 支持拖拽排序子图表
 */

'use client';

import { useState, useMemo, useCallback } from 'react';
import { Filter, Box, Settings, Plus, ChevronDown, GripVertical } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useAppStore } from '@/lib/store';
import { WidgetRenderer } from './WidgetRenderer';
import { FilterConditionList } from '@/components/FilterConditionList';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { generateUUID } from '@/lib/utils';
import type { Widget, WidgetFilter, DashboardConfig } from '@/types/visualize';

// 可排序的子 Widget 组件
interface SortableWidgetItemProps {
  childWidget: Widget;
  containerFilters: WidgetFilter[];
  globalFilters?: WidgetFilter[];
  onDrillDown?: (title: string, rows: any[]) => void;
  onEditWidget?: (widget: Widget) => void;
  canDrag: boolean;
}

function SortableWidgetItem({
  childWidget,
  containerFilters,
  globalFilters,
  onDrillDown,
  onEditWidget,
  canDrag,
}: SortableWidgetItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: childWidget.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden h-[400px] flex flex-col"
    >
      {/* 子 Widget 标题 */}
      <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          {/* 拖拽手柄 */}
          {canDrag && (
            <button
              {...attributes}
              {...listeners}
              className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded cursor-grab active:cursor-grabbing"
              title="拖拽排序"
            >
              <GripVertical className="w-4 h-4 text-gray-400" />
            </button>
          )}
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 truncate">
            {childWidget.title || '未命名图表'}
          </span>
        </div>
        {onEditWidget && (
          <button
            onClick={() => onEditWidget(childWidget)}
            className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
            title="配置"
          >
            <Settings className="w-3.5 h-3.5 text-gray-400" />
          </button>
        )}
      </div>
      {/* 子 Widget 内容 - 传递容器筛选条件 */}
      <div className="flex-1 overflow-auto">
        <WidgetRenderer
          widget={childWidget}
          onDrillDown={onDrillDown}
          externalFilters={containerFilters}
          globalFilters={globalFilters}
        />
      </div>
    </div>
  );
}

interface ContainerWidgetProps {
  widget: Widget;
  allWidgets: Widget[];
  onDrillDown?: (title: string, rows: any[]) => void;
  onEditWidget?: (widget: Widget) => void;
  dashboardConfig?: DashboardConfig;
  onConfigChange?: (config: DashboardConfig) => void;
  globalFilters?: WidgetFilter[];
}

/**
 * 容器组件
 */
export function ContainerWidget({
  widget,
  allWidgets,
  onDrillDown,
  onEditWidget,
  dashboardConfig,
  onConfigChange,
  globalFilters,
}: ContainerWidgetProps) {
  const fields = useAppStore((state) => state.currentProject?.fields || []);
  const rows = useAppStore((state) => state.currentProject?.data || []);
  const members = useAppStore((state) => state.currentProject?.members || []);
  const [filterOpen, setFilterOpen] = useState(false);
  
  const { containerFilters = [], containerWidgetIds = [] } = widget.config;

  // dnd-kit sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // 获取容器关联的子 Widget
  const childWidgets = useMemo(() => {
    if (!containerWidgetIds || containerWidgetIds.length === 0) return [];
    return containerWidgetIds
      .map((id: string) => allWidgets.find(w => w.id === id))
      .filter((w): w is Widget => w !== undefined && w.type !== 'container');
  }, [containerWidgetIds, allWidgets]);

  // 更新容器筛选条件
  const handleFiltersChange = useCallback((newFilters: WidgetFilter[]) => {
    if (!dashboardConfig || !onConfigChange) return;
    
    const updatedWidgets = dashboardConfig.widgets.map(w => 
      w.id === widget.id 
        ? { ...w, config: { ...w.config, containerFilters: newFilters } }
        : w
    );
    
    onConfigChange({
      ...dashboardConfig,
      widgets: updatedWidgets,
    });
  }, [widget.id, dashboardConfig, onConfigChange]);

  // 添加空筛选条件
  const handleAddFilter = useCallback(() => {
    const newFilter: WidgetFilter = {
      id: generateUUID(),
      fieldId: fields[0]?.id || '',
      operator: 'eq',
      value: '',
    };
    handleFiltersChange([...containerFilters, newFilter]);
  }, [containerFilters, fields, handleFiltersChange]);

  // 获取字段名
  const getFieldName = (fieldId: string) => {
    return fields.find(f => f.id === fieldId)?.name || fieldId;
  };

  // 拖拽结束处理
  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    
    if (!over || active.id === over.id || !dashboardConfig || !onConfigChange) return;
    
    const oldIndex = containerWidgetIds.indexOf(active.id as string);
    const newIndex = containerWidgetIds.indexOf(over.id as string);
    
    if (oldIndex === -1 || newIndex === -1) return;
    
    const newIds = arrayMove(containerWidgetIds, oldIndex, newIndex);
    
    const updatedWidgets = dashboardConfig.widgets.map(w => 
      w.id === widget.id 
        ? { ...w, config: { ...w.config, containerWidgetIds: newIds } }
        : w
    );
    
    onConfigChange({
      ...dashboardConfig,
      widgets: updatedWidgets,
    });
  }, [widget.id, containerWidgetIds, dashboardConfig, onConfigChange]);

  // 筛选条件 Popover 内容
  const FilterPopoverContent = (
    <PopoverContent className="w-[500px] p-0" align="start">
      <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <span className="text-sm font-medium">容器筛选条件</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={handleAddFilter}
        >
          <Plus className="w-3 h-3 mr-1" />
          添加条件
        </Button>
      </div>
      <div className="p-3 max-h-[300px] overflow-auto">
        {containerFilters.length > 0 ? (
          <FilterConditionList
            fields={fields}
            rows={rows}
            filters={containerFilters}
            members={members}
            onFiltersChange={handleFiltersChange}
            showEmptyState={false}
          />
        ) : (
          <p className="text-xs text-gray-500 text-center py-4">暂无筛选条件</p>
        )}
      </div>
    </PopoverContent>
  );

  // 无子 Widget 时显示空状态
  if (childWidgets.length === 0) {
    return (
      <div className="h-full flex flex-col">
        {/* 筛选条件触发器 */}
        {onConfigChange && (
          <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2">
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
                  <Filter className="w-3 h-3" />
                  容器筛选
                  {containerFilters.length > 0 && (
                    <Badge variant="secondary" className="ml-1 h-4 px-1 text-xs">
                      {containerFilters.length}
                    </Badge>
                  )}
                  <ChevronDown className="w-3 h-3 ml-1" />
                </Button>
              </PopoverTrigger>
              {FilterPopoverContent}
            </Popover>
            {/* 显示已有筛选条件标签 */}
            {containerFilters.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {containerFilters.slice(0, 3).map((filter, idx) => (
                  <Badge 
                    key={filter.id || idx} 
                    variant="secondary"
                    className="text-xs bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                  >
                    {getFieldName(filter.fieldId)}
                  </Badge>
                ))}
                {containerFilters.length > 3 && (
                  <Badge variant="secondary" className="text-xs">
                    +{containerFilters.length - 3}
                  </Badge>
                )}
              </div>
            )}
          </div>
        )}
        
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="text-center text-gray-400">
            <Box className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-medium">暂无关联图表</p>
            <p className="text-xs text-gray-400 mt-2">
              点击配置按钮添加关联图表
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 有子 Widget 时渲染它们
  return (
    <div className="h-full flex flex-col">
      {/* 筛选条件触发器 - Popover 样式 */}
      {onConfigChange && (
        <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2">
          <Popover open={filterOpen} onOpenChange={setFilterOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
                <Filter className="w-3 h-3" />
                容器筛选
                {containerFilters.length > 0 && (
                  <Badge variant="secondary" className="ml-1 h-4 px-1 text-xs">
                    {containerFilters.length}
                  </Badge>
                )}
                <ChevronDown className="w-3 h-3 ml-1" />
              </Button>
            </PopoverTrigger>
            {FilterPopoverContent}
          </Popover>
          {/* 显示已有筛选条件标签 */}
          {containerFilters.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {containerFilters.slice(0, 3).map((filter, idx) => (
                <Badge 
                  key={filter.id || idx} 
                  variant="secondary"
                  className="text-xs bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                >
                  {getFieldName(filter.fieldId)}
                </Badge>
              ))}
              {containerFilters.length > 3 && (
                <Badge variant="secondary" className="text-xs">
                  +{containerFilters.length - 3}
                </Badge>
              )}
            </div>
          )}
        </div>
      )}
      
      {/* 子 Widget 单列布局，固定高度 400px，支持拖拽排序 */}
      <div className="flex-1 overflow-auto p-2">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={childWidgets.map(w => w.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-3">
              {childWidgets.map((childWidget: Widget) => (
                <SortableWidgetItem
                  key={childWidget.id}
                  childWidget={childWidget}
                  containerFilters={containerFilters}
                  globalFilters={globalFilters}
                  onDrillDown={onDrillDown}
                  onEditWidget={onEditWidget}
                  canDrag={!!onConfigChange && childWidgets.length > 1}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}
