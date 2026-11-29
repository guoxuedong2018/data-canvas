/**
 * Review 画布布局容器组件
 * 支持将多个字段卡片放入容器，容器可配置横向/纵向滚动
 * 容器内字段支持自由拖拽调整大小和位置
 * 支持容器嵌套
 */

'use client';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
  CanvasContainer,
  ChildContainerLayout,
  ContainerFieldLayout,
  ContainerScrollDirection,
  DataRow,
  FieldDefinition,
} from '@/types';
import {
  ArrowLeftRight,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  LayoutGrid,
  Move,
  Plus,
  Rows,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';

import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

interface CanvasContainerProps {
  container: CanvasContainer;
  fields: FieldDefinition[];
  row: DataRow;
  // 所有容器（用于渲染子容器）
  allContainers?: CanvasContainer[];
  // 可添加的字段（不在任何容器中的独立字段）
  availableFields?: FieldDefinition[];
  // 嵌套层级（防止过深嵌套）
  nestLevel?: number;
  onUpdate: (container: CanvasContainer) => void;
  onDelete: (containerId: string) => void;
  onRemoveField: (containerId: string, fieldId: string) => void;
  onFieldDrop?: (containerId: string, fieldId: string) => void;
  // 批量添加字段
  onAddFields?: (containerId: string, fieldIds: string[]) => void;
  // 子容器操作
  onAddChildContainer?: (parentContainerId: string) => void;
  onContainerDrop?: (parentContainerId: string, childContainerId: string) => void;
  onRemoveChildContainer?: (parentContainerId: string, childContainerId: string) => void;
  // 右键菜单：添加字段到子容器
  onFieldContextMenu?: (e: React.MouseEvent, fieldId: string, containerId: string) => void;
  renderFieldCard: (field: FieldDefinition, inContainer?: boolean) => React.ReactNode;
  // 同步滚动回调（由父容器传入）
  onSyncScroll?: (scrollTop: number, sourceId: string) => void;
  // 注册滚动元素引用（由父容器传入）
  registerScrollRef?: (el: HTMLDivElement | null) => void;
}

export function CanvasContainerComponent({
  container,
  fields,
  row,
  allContainers = [],
  availableFields = [],
  nestLevel = 0,
  onUpdate,
  onDelete,
  onRemoveField,
  onFieldDrop,
  onAddFields,
  onAddChildContainer,
  onContainerDrop,
  onRemoveChildContainer,
  onFieldContextMenu,
  renderFieldCard,
  onSyncScroll,
  registerScrollRef,
}: CanvasContainerProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAddPopover, setShowAddPopover] = useState(false);
  const [selectedFieldIds, setSelectedFieldIds] = useState<Set<string>>(new Set());
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const _contentRef = useRef<HTMLDivElement>(null);
  const childContainerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const isSyncingScroll = useRef(false);

  // 监听容器宽度变化，实现自适应
  useEffect(() => {
    if (!containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // 减去 padding (默认 p-2 = 8px * 2)
        setContainerWidth(entry.contentRect.width);
      }
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // 最大嵌套层级（1 = 只允许一层子容器）
  const MAX_NEST_LEVEL = 1;

  // 获取容器内的字段
  const containerFields = useMemo(() => {
    return container.fieldIds
      .map((id) => fields.find((f) => f.id === id))
      .filter((f): f is FieldDefinition => f !== undefined);
  }, [container.fieldIds, fields]);

  // 获取子容器
  const childContainers = useMemo(() => {
    if (!container.childContainerIds || container.childContainerIds.length === 0) return [];
    return container.childContainerIds
      .map((id) => allContainers.find((c) => c.id === id))
      .filter((c): c is CanvasContainer => c !== undefined);
  }, [container.childContainerIds, allContainers]);

  // 同步滚动处理：当父容器开启 syncChildScroll 时，子容器滚动联动
  const handleSyncScroll = useCallback(
    (scrollTop: number, sourceId?: string) => {
      if (!container.syncChildScroll || isSyncingScroll.current) return;

      isSyncingScroll.current = true;

      // 同步所有子容器的滚动位置
      childContainerRefs.current.forEach((ref, id) => {
        if (id !== sourceId && ref) {
          ref.scrollTop = scrollTop;
        }
      });

      // 防止无限循环
      requestAnimationFrame(() => {
        isSyncingScroll.current = false;
      });
    },
    [container.syncChildScroll],
  );

  // 注册子容器滚动元素
  const registerChildContainerRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) {
      childContainerRefs.current.set(id, el);
    } else {
      childContainerRefs.current.delete(id);
    }
  }, []);

  // 计算内部字段布局（包含字段和子容器）
  const innerLayout = useMemo((): Layout[] => {
    const layouts: Layout[] = [];

    // 字段布局
    containerFields.forEach((field, index) => {
      const savedLayout = container.fieldLayouts?.find((l) => l.fieldId === field.id);
      if (savedLayout) {
        layouts.push({
          i: field.id,
          x: savedLayout.x,
          y: savedLayout.y,
          w: savedLayout.w,
          h: savedLayout.h,
          minW: 2,
          minH: 2,
        });
      } else {
        // 默认布局
        if (container.innerLayout === 'column') {
          layouts.push({ i: field.id, x: 0, y: index * 3, w: 8, h: 3, minW: 2, minH: 2 });
        } else {
          layouts.push({ i: field.id, x: index * 6, y: 0, w: 6, h: 3, minW: 2, minH: 2 });
        }
      }
    });

    // 子容器布局
    childContainers.forEach((child, index) => {
      const savedLayout = container.childContainerLayouts?.find((l) => l.containerId === child.id);
      if (savedLayout) {
        layouts.push({
          i: `child-${child.id}`,
          x: savedLayout.x,
          y: savedLayout.y,
          w: savedLayout.w,
          h: savedLayout.h,
          minW: 4,
          minH: 3,
        });
      } else {
        // 默认：子容器放在字段下方
        const fieldMaxY =
          containerFields.length > 0
            ? Math.max(...layouts.filter((l) => !l.i.startsWith('child-')).map((l) => l.y + l.h))
            : 0;
        layouts.push({
          i: `child-${child.id}`,
          x: index * 6,
          y: fieldMaxY,
          w: 6,
          h: 4,
          minW: 4,
          minH: 3,
        });
      }
    });

    return layouts;
  }, [
    containerFields,
    childContainers,
    container.fieldLayouts,
    container.childContainerLayouts,
    container.innerLayout,
  ]);

  // 处理内部布局变化（区分字段和子容器）
  const handleInnerLayoutChange = useCallback(
    (newLayout: Layout[]) => {
      const fieldLayouts: ContainerFieldLayout[] = [];
      const childContainerLayouts: ChildContainerLayout[] = [];

      newLayout.forEach((item) => {
        if (item.i.startsWith('child-')) {
          const containerId = item.i.replace('child-', '');
          childContainerLayouts.push({
            containerId,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
          });
        } else {
          fieldLayouts.push({
            fieldId: item.i,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
          });
        }
      });

      onUpdate({ ...container, fieldLayouts, childContainerLayouts });
    },
    [container, onUpdate],
  );

  // 处理拖放
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const { clientX, clientY } = e;
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        setIsDragOver(false);
      }
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);
      const fieldId = e.dataTransfer.getData('fieldId');
      if (fieldId && onFieldDrop) {
        onFieldDrop(container.id, fieldId);
      }
    },
    [container.id, onFieldDrop],
  );

  // 删除容器
  const handleDelete = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      onDelete(container.id);
    },
    [container.id, onDelete],
  );

  // 滚动方向样式
  const getScrollStyle = () => {
    switch (container.scrollDirection) {
      case 'horizontal':
        return 'overflow-x-auto overflow-y-hidden';
      case 'vertical':
        return 'overflow-x-hidden overflow-y-auto';
      case 'both':
        return 'overflow-auto';
      case 'none':
      default:
        return 'overflow-hidden';
    }
  };

  const updateContainer = (updates: Partial<CanvasContainer>) => {
    onUpdate({ ...container, ...updates });
  };

  // 一键横向排列
  const arrangeHorizontally = useCallback(() => {
    const itemCount = containerFields.length + childContainers.length;
    if (itemCount === 0) return;

    const fieldLayouts: ContainerFieldLayout[] = containerFields.map((field, index) => ({
      fieldId: field.id,
      x: index * 6,
      y: 0,
      w: 6,
      h: 3,
    }));

    const childContainerLayouts: ChildContainerLayout[] = childContainers.map((child, index) => ({
      containerId: child.id,
      x: (containerFields.length + index) * 6,
      y: 0,
      w: 6,
      h: 4,
    }));

    onUpdate({ ...container, fieldLayouts, childContainerLayouts, innerLayout: 'row', scrollDirection: 'horizontal' });
  }, [container, containerFields, childContainers, onUpdate]);

  // 一键纵向排列
  const arrangeVertically = useCallback(() => {
    const itemCount = containerFields.length + childContainers.length;
    if (itemCount === 0) return;

    // 纵向排列时使用固定24列，字段占满宽度
    const fullWidth = 24;

    let currentY = 0;
    const fieldLayouts: ContainerFieldLayout[] = containerFields.map((field) => {
      const layout = {
        fieldId: field.id,
        x: 0,
        y: currentY,
        w: fullWidth,
        h: 3,
      };
      currentY += 3;
      return layout;
    });

    const childContainerLayouts: ChildContainerLayout[] = childContainers.map((child) => {
      const layout = {
        containerId: child.id,
        x: 0,
        y: currentY,
        w: fullWidth,
        h: 4,
      };
      currentY += 4;
      return layout;
    });

    onUpdate({ ...container, fieldLayouts, childContainerLayouts, innerLayout: 'column', scrollDirection: 'vertical' });
  }, [container, containerFields, childContainers, onUpdate]);

  // 计算内部网格的高度
  const innerGridHeight = useMemo(() => {
    if (innerLayout.length === 0) return 80;
    const maxY = Math.max(...innerLayout.map((item) => item.y + item.h));
    return Math.max(80, maxY * 60 + 20);
  }, [innerLayout]);

  // 每列宽度（像素）
  const GRID_UNIT_WIDTH = 40;

  // 内部网格列数
  // 对于横向/双向滚动容器：动态扩展列数
  // 对于纵向滚动容器：固定24列，让字段自适应宽度
  const innerGridCols = useMemo(() => {
    if (container.scrollDirection === 'horizontal' || container.scrollDirection === 'both') {
      // 横向滚动：根据内容动态扩展列数
      if (innerLayout.length === 0) return 24;
      const maxX = Math.max(...innerLayout.map((item) => item.x + item.w));
      return Math.max(24, maxX + 12);
    }
    // 纵向滚动/无滚动：固定24列
    return 24;
  }, [container.scrollDirection, innerLayout]);

  // 根据列数计算内部网格宽度
  const innerGridWidth = useMemo(() => {
    if (container.scrollDirection === 'vertical' || container.scrollDirection === 'none') {
      // 纵向滚动：填满容器宽度，减去外层 padding (p-4 = 32px)
      return Math.max(containerWidth - 32, 200);
    }
    // 横向滚动：固定列宽
    return innerGridCols * GRID_UNIT_WIDTH;
  }, [container.scrollDirection, innerGridCols, containerWidth]);

  // 根据嵌套层级生成唯一的拖拽手柄类名
  const dragHandleClass = `inner-drag-handle-level-${nestLevel}`;

  return (
    <div
      ref={containerRef}
      className={`h-full flex flex-col rounded-lg border transition-colors ${isDragOver ? 'border-blue-400 bg-blue-50/50 dark:bg-blue-900/20' : 'border-dashed border-gray-200 dark:border-gray-700'}`}
      style={{
        backgroundColor: container.style?.backgroundColor || 'rgba(255, 255, 255, 0.9)',
        borderColor: isDragOver ? undefined : container.style?.borderColor,
        borderRadius: container.style?.borderRadius ?? 8,
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* 容器头部 */}
      <div
        className="flex items-center justify-between px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50 rounded-t-lg flex-shrink-0 relative z-20"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* 拖拽手柄已移至 CanvasView 外层，这里只保留标题 */}
        <div className="flex items-center gap-2 pl-12">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{container.name || '布局容器'}</span>
          <span className="text-xs text-gray-400">({containerFields.length} 个字段)</span>
          <div className="flex items-center gap-1 text-gray-400">
            {(container.scrollDirection === 'horizontal' || container.scrollDirection === 'both') && (
              <ArrowLeftRight className="w-3 h-3" />
            )}
            {(container.scrollDirection === 'vertical' || container.scrollDirection === 'both') && (
              <ArrowUpDown className="w-3 h-3" />
            )}
          </div>
        </div>

        {/* 容器操作按钮 */}
        <div
          className="flex items-center gap-1 relative z-30"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 添加按钮 - 只在有可添加字段或可添加子容器时显示 */}
          {(availableFields.length > 0 || (nestLevel < MAX_NEST_LEVEL && onAddChildContainer)) && (
            <Popover
              open={showAddPopover}
              onOpenChange={(open) => {
                setShowAddPopover(open);
                if (!open) setSelectedFieldIds(new Set());
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs gap-1 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                >
                  <Plus className="w-3 h-3" />
                  添加
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-0" align="end" onPointerDownOutside={(e) => e.stopPropagation()}>
                <div className="p-2 space-y-2">
                  {/* 字段多选列表 */}
                  {availableFields.length > 0 ? (
                    <>
                      <div className="text-xs font-medium text-gray-500 px-1">选择字段</div>
                      <div className="max-h-40 overflow-y-auto space-y-0.5">
                        {availableFields.map((field) => (
                          <label
                            key={field.id}
                            className="flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                          >
                            <Checkbox
                              checked={selectedFieldIds.has(field.id)}
                              onCheckedChange={(checked: boolean | 'indeterminate') => {
                                const newSet = new Set(selectedFieldIds);
                                if (checked === true) {
                                  newSet.add(field.id);
                                } else {
                                  newSet.delete(field.id);
                                }
                                setSelectedFieldIds(newSet);
                              }}
                            />
                            <span className="truncate flex-1">{field.name}</span>
                          </label>
                        ))}
                      </div>
                      {/* 确认添加按钮 */}
                      <Button
                        size="sm"
                        className="w-full h-7 text-xs"
                        disabled={selectedFieldIds.size === 0}
                        onClick={() => {
                          if (onAddFields && selectedFieldIds.size > 0) {
                            onAddFields(container.id, Array.from(selectedFieldIds));
                          } else if (onFieldDrop) {
                            // 兼容旧的单个添加方式
                            selectedFieldIds.forEach((id) => onFieldDrop(container.id, id));
                          }
                          setSelectedFieldIds(new Set());
                          setShowAddPopover(false);
                        }}
                      >
                        <Check className="w-3 h-3 mr-1" />
                        确认添加 {selectedFieldIds.size > 0 && `(${selectedFieldIds.size})`}
                      </Button>
                    </>
                  ) : (
                    <div className="text-xs text-gray-400 text-center py-2">暂无可添加字段</div>
                  )}

                  {/* 添加子容器入口 */}
                  {nestLevel < MAX_NEST_LEVEL && onAddChildContainer && (
                    <>
                      <div className="border-t border-gray-100 dark:border-gray-700 my-1" />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full h-7 text-xs justify-start text-gray-600 hover:text-blue-600"
                        onClick={() => {
                          onAddChildContainer(container.id);
                          setShowAddPopover(false);
                        }}
                      >
                        <Plus className="w-3 h-3 mr-1" />
                        添加子容器
                      </Button>
                    </>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          )}

          <Popover open={showSettings} onOpenChange={setShowSettings}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                <Settings className="w-3.5 h-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64" align="end" onPointerDownOutside={(e) => e.stopPropagation()}>
              <div className="space-y-3">
                <div className="text-sm font-medium">容器设置</div>

                <div>
                  <label className="text-xs text-gray-500 mb-1 block">名称</label>
                  <Input
                    value={container.name}
                    onChange={(e) => updateContainer({ name: e.target.value })}
                    className="h-8 text-sm"
                    placeholder="容器名称"
                  />
                </div>

                <div>
                  <label className="text-xs text-gray-500 mb-1 block">滚动方向</label>
                  <Select
                    value={container.scrollDirection}
                    onValueChange={(v) => updateContainer({ scrollDirection: v as ContainerScrollDirection })}
                  >
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="horizontal">
                        <div className="flex items-center gap-2">
                          <ArrowLeftRight className="w-3 h-3" />
                          横向滚动
                        </div>
                      </SelectItem>
                      <SelectItem value="vertical">
                        <div className="flex items-center gap-2">
                          <ArrowUpDown className="w-3 h-3" />
                          纵向滚动
                        </div>
                      </SelectItem>
                      <SelectItem value="both">
                        <div className="flex items-center gap-2">
                          <Move className="w-3 h-3" />
                          双向滚动
                        </div>
                      </SelectItem>
                      <SelectItem value="none">无滚动</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-xs text-gray-500 mb-1 block">间距 (px)</label>
                  <Input
                    type="number"
                    value={container.style?.gap ?? 8}
                    onChange={(e) =>
                      updateContainer({
                        style: { ...container.style, gap: Number.parseInt(e.target.value) || 8 },
                      })
                    }
                    className="h-8 text-sm"
                    min={0}
                    max={48}
                  />
                </div>

                <div>
                  <label className="text-xs text-gray-500 mb-1 block">快捷排列</label>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={arrangeHorizontally}>
                      <LayoutGrid className="w-3 h-3 mr-1" />
                      横向
                    </Button>
                    <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={arrangeVertically}>
                      <Rows className="w-3 h-3 mr-1" />
                      纵向
                    </Button>
                  </div>
                </div>

                {/* 子容器同步滚动 - 仅在有子容器时显示 */}
                {childContainers.length > 0 && (
                  <div className="flex items-center justify-between pt-2 border-t">
                    <div>
                      <label className="text-xs font-medium">子容器同步滚动</label>
                      <p className="text-xs text-gray-400">鼠标滚轮联动</p>
                    </div>
                    <Switch
                      checked={container.syncChildScroll ?? false}
                      onCheckedChange={(checked) => updateContainer({ syncChildScroll: checked })}
                    />
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>

          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-red-500 hover:text-red-600 hover:bg-red-50"
            onClick={handleDelete}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* 容器内容区域 - 支持滚动 */}
      <div
        className={`flex-1 ${getScrollStyle()} p-4`}
        style={{ minHeight: 60 }}
        ref={(el) => {
          // 如果父容器传入了注册函数，将滚动元素暴露给父容器
          if (registerScrollRef) {
            registerScrollRef(el);
          }
        }}
        onScroll={(e) => {
          // 如果父容器传入了同步滚动回调，触发它
          if (onSyncScroll) {
            onSyncScroll((e.target as HTMLDivElement).scrollTop, container.id);
          }
        }}
      >
        {containerFields.length === 0 && childContainers.length === 0 ? (
          /* 空容器状态：显示添加字段和添加子容器按钮 */
          <div className="flex flex-col items-center justify-center w-full h-full min-h-[100px] border border-dashed border-gray-300 dark:border-gray-600 rounded-lg py-6">
            {/* 操作按钮组 */}
            <div className="flex items-center gap-3">
              {/* 添加字段按钮 */}
              {availableFields.length > 0 ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 px-3">
                      <Plus className="w-3.5 h-3.5" />
                      添加字段
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-56 p-0" align="center">
                    <div className="p-2 space-y-2">
                      <div className="text-xs font-medium text-gray-500 px-1">选择字段</div>
                      <div className="max-h-40 overflow-y-auto space-y-0.5">
                        {availableFields.map((field) => (
                          <label
                            key={field.id}
                            className="flex items-center gap-2 px-2 py-1.5 text-sm rounded hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                          >
                            <Checkbox
                              checked={selectedFieldIds.has(field.id)}
                              onCheckedChange={(checked: boolean | 'indeterminate') => {
                                const newSet = new Set(selectedFieldIds);
                                if (checked === true) {
                                  newSet.add(field.id);
                                } else {
                                  newSet.delete(field.id);
                                }
                                setSelectedFieldIds(newSet);
                              }}
                            />
                            <span className="truncate flex-1">{field.name}</span>
                          </label>
                        ))}
                      </div>
                      <Button
                        size="sm"
                        className="w-full h-7 text-xs"
                        disabled={selectedFieldIds.size === 0}
                        onClick={() => {
                          if (onAddFields && selectedFieldIds.size > 0) {
                            onAddFields(container.id, Array.from(selectedFieldIds));
                          } else if (onFieldDrop) {
                            selectedFieldIds.forEach((id) => onFieldDrop(container.id, id));
                          }
                          setSelectedFieldIds(new Set());
                        }}
                      >
                        <Check className="w-3 h-3 mr-1" />
                        确认添加 {selectedFieldIds.size > 0 && `(${selectedFieldIds.size})`}
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              ) : (
                <span className="text-xs text-gray-400">暂无可添加字段</span>
              )}

              {/* 分隔符 */}
              {availableFields.length > 0 && nestLevel < MAX_NEST_LEVEL && onAddChildContainer && (
                <span className="text-gray-300 dark:text-gray-600">|</span>
              )}

              {/* 添加子容器按钮 */}
              {nestLevel < MAX_NEST_LEVEL && onAddChildContainer && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-gray-500 hover:text-blue-600 gap-1.5 px-3"
                  onClick={() => onAddChildContainer(container.id)}
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加子容器
                </Button>
              )}
            </div>

            {/* 右键提示 */}
            <p className="text-[11px] text-gray-400/80 mt-4">💡 也可右键字段卡片快速移入</p>
          </div>
        ) : (
          <div style={{ minHeight: innerGridHeight, width: innerGridWidth }}>
            <GridLayout
              className="layout"
              layout={innerLayout}
              cols={innerGridCols}
              rowHeight={60}
              width={innerGridWidth}
              onLayoutChange={(layout) => handleInnerLayoutChange(layout)}
              draggableHandle={`.${dragHandleClass}`}
              containerPadding={[8, 8]}
              margin={[container.style?.gap ?? 12, container.style?.gap ?? 12]}
              compactType="vertical"
              preventCollision={false}
              isResizable={true}
              isDraggable={true}
              useCSSTransforms={true}
            >
              {/* 渲染字段卡片 */}
              {containerFields.map((field) => (
                <div
                  key={field.id}
                  className="relative group/field rounded-lg"
                  onContextMenu={(e) => {
                    // 如果有子容器，显示右键菜单
                    if (childContainers.length > 0 && onFieldContextMenu) {
                      e.preventDefault();
                      e.stopPropagation();
                      onFieldContextMenu(e, field.id, container.id);
                    }
                  }}
                >
                  {/* 内部拖拽手柄 */}
                  <div
                    className={`${dragHandleClass} absolute top-0 left-0 right-0 h-5 bg-gradient-to-b from-gray-50/90 to-transparent opacity-0 group-hover/field:opacity-100 transition-opacity cursor-move rounded-t-lg z-10 flex items-center justify-center`}
                  >
                    <div className="w-5 h-0.5 bg-gray-300 rounded-full" />
                  </div>
                  {/* 移出容器按钮 */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveField(container.id, field.id);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-gray-400 text-white rounded-full flex items-center justify-center opacity-0 group-hover/field:opacity-100 transition-opacity hover:bg-blue-500 z-20"
                    title="移出容器"
                  >
                    <ArrowUpRight className="w-2.5 h-2.5" />
                  </button>
                  {/* 字段内容 */}
                  <div className="h-full overflow-auto">{renderFieldCard(field, true)}</div>
                </div>
              ))}
              {/* 渲染子容器 */}
              {childContainers.map((childContainer) => (
                <div key={`child-${childContainer.id}`} className="relative group/child-container">
                  {/* 子容器拖拽手柄 - 与父容器样式一致 */}
                  <div
                    className={`${dragHandleClass} absolute left-2 top-2 flex items-center justify-center gap-1 bg-gray-100 dark:bg-gray-700 rounded cursor-move z-30 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors`}
                    style={{ width: 48, height: 24, userSelect: 'none' }}
                    title="拖拽子容器"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-gray-400"
                    >
                      <circle cx="9" cy="5" r="1" />
                      <circle cx="9" cy="12" r="1" />
                      <circle cx="9" cy="19" r="1" />
                      <circle cx="15" cy="5" r="1" />
                      <circle cx="15" cy="12" r="1" />
                      <circle cx="15" cy="19" r="1" />
                    </svg>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">拖拽</span>
                  </div>
                  {/* 移除子容器按钮 */}
                  {onRemoveChildContainer && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveChildContainer(container.id, childContainer.id);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-red-400 text-white rounded-full flex items-center justify-center opacity-0 group-hover/child-container:opacity-100 transition-opacity hover:bg-red-500 z-20"
                      title="移除子容器"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                  {/* 递归渲染子容器 - 通过属性传递同步滚动 */}
                  <CanvasContainerComponent
                    container={childContainer}
                    fields={fields}
                    row={row}
                    onUpdate={onUpdate}
                    onDelete={() => onRemoveChildContainer?.(container.id, childContainer.id)}
                    onRemoveField={onRemoveField}
                    onFieldDrop={onFieldDrop}
                    onAddFields={onAddFields}
                    renderFieldCard={renderFieldCard}
                    allContainers={allContainers}
                    availableFields={availableFields}
                    nestLevel={nestLevel + 1}
                    onAddChildContainer={onAddChildContainer}
                    onContainerDrop={onContainerDrop}
                    onRemoveChildContainer={onRemoveChildContainer}
                    onFieldContextMenu={onFieldContextMenu}
                    onSyncScroll={
                      container.syncChildScroll
                        ? (scrollTop, sourceId) => handleSyncScroll(scrollTop, sourceId)
                        : undefined
                    }
                    registerScrollRef={
                      container.syncChildScroll ? (el) => registerChildContainerRef(childContainer.id, el) : undefined
                    }
                  />
                </div>
              ))}
            </GridLayout>
          </div>
        )}
      </div>
    </div>
  );
}
