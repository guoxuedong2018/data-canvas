'use client';

import { useState, useMemo, useRef, useCallback } from 'react';
import GridLayout, { Layout, Responsive, WidthProvider } from 'react-grid-layout';
import { Settings, Plus, ChevronLeft, ChevronRight, Sparkles, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useAppStore } from '@/lib/store';
import { TextWidget } from '@/components/widgets/TextWidget';
import { ImageWidget } from '@/components/widgets/ImageWidget';
import { VideoWidget } from '@/components/widgets/VideoWidget';
import { IframeWidget } from '@/components/widgets/IframeWidget';
import { MarkdownWidget } from '@/components/widgets/MarkdownWidget';
import type { FieldDefinition } from '@/types';
import type { WidgetFilter } from '@/types/visualize';
import 'react-grid-layout/css/styles.css';
const ResponsiveGridLayout = WidthProvider(GridLayout);
import 'react-resizable/css/styles.css';

// Helper to evaluate filters (duplicated from TableView, should be shared)
function evaluateFilter(row: any, filter: WidgetFilter): boolean {
  const value = row[filter.fieldId];
  const filterValue = filter.value;
  
  if (value === undefined || value === null) return false;
  
  const strValue = String(value).toLowerCase();
  
  // Handle array values for contains/not_contains (multi-select)
  if (Array.isArray(filterValue)) {
    if (filter.operator === 'contains') {
      return filterValue.some(v => strValue.includes(String(v).toLowerCase()));
    }
    if (filter.operator === 'not_contains') {
      return !filterValue.some(v => strValue.includes(String(v).toLowerCase()));
    }
  }

  const strFilterValue = String(filterValue).toLowerCase();

  switch (filter.operator) {
    case 'eq': return strValue === strFilterValue;
    case 'ne': return strValue !== strFilterValue;
    case 'contains': return strValue.includes(strFilterValue);
    case 'not_contains': return !strValue.includes(strFilterValue);
    case 'gt': return Number(value) > Number(filterValue);
    case 'lt': return Number(value) < Number(filterValue);
    case 'gte': return Number(value) >= Number(filterValue);
    case 'lte': return Number(value) <= Number(filterValue);
    default: return true;
  }
}

export function CanvasView() {
  const { currentProject, updateRowData, updateFieldDefinition, selectedRowId, navigateRow, viewMode, filterState } = useAppStore();
  const [showSettings, setShowSettings] = useState(false);
  const [smartLayoutEnabled, setSmartLayoutEnabled] = useState(false); // 默认关闭,避免自动调整
  const isDragging = useRef(false);
  const layoutUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [dragPreview, setDragPreview] = useState<Layout | null>(null);
  const [collisionHighlight, setCollisionHighlight] = useState<string[]>([]);
  const realTimeUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [realTimeLayout, setRealTimeLayout] = useState<Layout[]>([]);
  const isRealTimeUpdating = useRef(false);

  // Apply filters to determine available rows
  const filteredRows = useMemo(() => {
    if (!currentProject) return [];
    const filters = filterState[currentProject.id] || [];
    if (filters.length === 0) return currentProject.data;

    return currentProject.data.filter(row => {
      let result = evaluateFilter(row, filters[0]);
      for (let i = 1; i < filters.length; i++) {
        const filter = filters[i];
        const nextResult = evaluateFilter(row, filter);
        if (filter.logic === 'or') {
          result = result || nextResult;
        } else {
          result = result && nextResult;
        }
      }
      return result;
    });
  }, [currentProject, filterState]);

  // Use first row if no row is selected, but respect filters
  const activeRowId = selectedRowId && filteredRows.find(r => r.id === selectedRowId) 
    ? selectedRowId 
    : filteredRows[0]?.id;

  if (!currentProject || !activeRowId) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 bg-gray-50">
        <div className="text-center">
          <p className="text-lg mb-2">No data available</p>
          <p className="text-sm">
            {currentProject?.data.length ? "No rows match current filters" : "Create a new entity in Build mode to get started"}
          </p>
        </div>
      </div>
    );
  }

  const selectedRow = currentProject.data.find(row => row.id === activeRowId);
  if (!selectedRow) return null;

  const currentView = currentProject.views.find(v => v.id === currentProject.currentView);
  const visibleFields = currentView
    ? currentProject.fields.filter(f => currentView.visibleFields.includes(f.id))
    : currentProject.fields;

  // Convert field layouts to react-grid-layout format
  const layout: Layout[] = visibleFields.map(field => ({
    i: field.id,
    x: field.layout?.x || 0,
    y: field.layout?.y || 0,
    w: field.layout?.w || 4,
    h: field.layout?.h || 4,
    minW: 2,
    minH: 2,
  }));

  // Enhanced collision detection with overlap area calculation
  // 增强的碰撞检测，支持重叠面积计算
  const checkCollision = (item1: Layout, item2: Layout): boolean => {
    // Basic boundary check with tolerance
    const tolerance = 0.1; // Small tolerance for floating point precision
    return !(
      item1.x + item1.w <= item2.x + tolerance ||
      item2.x + item2.w <= item1.x + tolerance ||
      item1.y + item1.h <= item2.y + tolerance ||
      item2.y + item2.h <= item1.y + tolerance
    );
  };

  // Calculate overlap area between two items
  // 计算两个组件的重叠面积
  const calculateOverlapArea = (item1: Layout, item2: Layout): number => {
    if (!checkCollision(item1, item2)) return 0;

    const overlapWidth = Math.min(item1.x + item1.w, item2.x + item2.w) - Math.max(item1.x, item2.x);
    const overlapHeight = Math.min(item1.y + item1.h, item2.y + item2.h) - Math.max(item1.y, item2.y);

    return Math.max(0, overlapWidth) * Math.max(0, overlapHeight);
  };

  // Smart positioning with context-aware direction priority
  // 智能定位：根据上下文选择方向优先级
  const findNearestNonCollidingPosition = (
    item: Layout,
    allItems: Layout[],
    maxCols: number,
    context: 'resize' | 'drag' = 'drag'
  ): Layout => {
    const { x, y, w, h } = item;
    const otherItems = allItems.filter(other => other.i !== item.i);

    // Different direction priorities based on context
    const directions = context === 'resize'
      ? [
        { dx: 1, dy: 0, name: 'right', priority: 1 },   // Highest priority for resize
        { dx: -1, dy: 0, name: 'left', priority: 2 },   // Second priority for resize
        { dx: 0, dy: 1, name: 'down', priority: 3 },    // Lower priority for resize
        { dx: 0, dy: -1, name: 'up', priority: 4 }      // Lowest priority for resize
      ]
      : [
        { dx: 1, dy: 0, name: 'right', priority: 1 },
        { dx: 0, dy: 1, name: 'down', priority: 2 },
        { dx: -1, dy: 0, name: 'left', priority: 3 },
        { dx: 0, dy: -1, name: 'up', priority: 4 }
      ];

    let bestPosition = item;
    let bestScore = -Infinity;

    // For each direction, find the closest valid position
    for (const direction of directions) {
      const positions = calculatePositionsInDirection(item, otherItems, maxCols, direction);

      for (const pos of positions) {
        const distance = Math.abs(pos.x - x) + Math.abs(pos.y - y);
        // Score considers both distance and direction priority
        const score = 1000 / (distance + 1) + (5 - direction.priority) * 100;

        if (score > bestScore) {
          bestScore = score;
          bestPosition = pos;
        }
      }
    }

    return bestPosition;
  };

  // Calculate available positions in a specific direction
  // 计算特定方向上的可用位置
  const calculatePositionsInDirection = (
    item: Layout,
    otherItems: Layout[],
    maxCols: number,
    direction: { dx: number; dy: number; name: string }
  ): Layout[] => {
    const positions: Layout[] = [];
    const { x, y, w, h } = item;
    const { dx, dy } = direction;

    // Search in the specified direction
    for (let step = 1; step <= Math.max(maxCols, 50); step++) {
      const newX = Math.max(0, Math.min(maxCols - w, x + dx * step));
      const newY = Math.max(0, y + dy * step);

      const testItem = { ...item, x: newX, y: newY };

      // Check if this position is valid (no collisions)
      const hasCollision = otherItems.some(other => checkCollision(testItem, other));

      if (!hasCollision) {
        positions.push(testItem);
        break; // Found the first valid position in this direction
      }

      // Stop if we've reached the boundary
      if (newX === 0 || newX === maxCols - w || (dy < 0 && newY === 0)) {
        break;
      }
    }

    return positions;
  };

  // Calculate optimal position with context awareness
  // 计算最佳位置，根据上下文调整策略
  const calculateOptimalPosition = (
    item: Layout,
    allItems: Layout[],
    maxCols: number,
    context: 'resize' | 'drag' = 'drag'
  ): { position: Layout; direction: string; score: number } => {
    const otherItems = allItems.filter(other => other.i !== item.i);
    const candidates: Array<{ position: Layout; direction: string; score: number }> = [];

    // Different direction priorities and scoring based on context
    const directions = context === 'resize'
      ? [
        { dx: 1, dy: 0, name: 'right', bonus: 50 },   // Bonus for horizontal movement in resize
        { dx: -1, dy: 0, name: 'left', bonus: 40 },
        { dx: 0, dy: 1, name: 'down', bonus: 10 },    // Less bonus for vertical movement
        { dx: 0, dy: -1, name: 'up', bonus: 5 }
      ]
      : [
        { dx: 1, dy: 0, name: 'right', bonus: 20 },
        { dx: 0, dy: 1, name: 'down', bonus: 15 },
        { dx: -1, dy: 0, name: 'left', bonus: 10 },
        { dx: 0, dy: -1, name: 'up', bonus: 5 }
      ];

    for (const direction of directions) {
      const positions = calculatePositionsInDirection(item, otherItems, maxCols, direction);

      for (const pos of positions) {
        const baseScore = calculatePositionScore(pos, item, otherItems, maxCols);
        const contextScore = baseScore + direction.bonus;
        candidates.push({ position: pos, direction: direction.name, score: contextScore });
      }
    }

    // Sort by score (higher is better) and return the best option
    candidates.sort((a, b) => b.score - a.score);

    return candidates[0] || {
      position: item,
      direction: 'none',
      score: 0
    };
  };

  // Calculate a score for a position based on multiple factors
  // 基于多个因素计算位置得分
  const calculatePositionScore = (
    position: Layout,
    originalItem: Layout,
    otherItems: Layout[],
    maxCols: number
  ): number => {
    let score = 100; // Base score

    // Distance penalty (closer to original position is better)
    const distance = Math.abs(position.x - originalItem.x) + Math.abs(position.y - originalItem.y);
    score -= distance * 2;

    // Available space bonus (more space around is better)
    const availableSpace = calculateAvailableSpace(position, otherItems, maxCols);
    score += availableSpace * 5;

    // Edge penalty (prefer positions not at the very edge)
    if (position.x === 0 || position.x + position.w === maxCols) {
      score -= 10;
    }

    // Alignment bonus (prefer positions that align with existing items)
    const alignmentBonus = calculateAlignmentBonus(position, otherItems);
    score += alignmentBonus;

    return score;
  };

  // Grid alignment utilities
  // 网格对齐工具函数
  const snapToGrid = (value: number, gridSize: number = 1): number => {
    return Math.round(value / gridSize) * gridSize;
  };

  const alignToGrid = (item: Layout): Layout => {
    return {
      ...item,
      x: snapToGrid(item.x),
      y: snapToGrid(item.y),
      w: Math.max(2, snapToGrid(item.w)), // Minimum width of 2
      h: Math.max(2, snapToGrid(item.h))  // Minimum height of 2
    };
  };

  // Enhanced position calculation with grid alignment and context
  // 增强的位置计算，包含网格对齐和上下文感知
  const calculateGridAlignedPosition = (
    item: Layout,
    otherItems: Layout[],
    maxCols: number,
    context: 'resize' | 'drag' = 'drag'
  ): Layout => {
    // First align to grid
    const gridAlignedItem = alignToGrid(item);

    // Check if grid-aligned position has collisions
    const hasCollision = otherItems.some(other => checkCollision(gridAlignedItem, other));

    if (!hasCollision) {
      return gridAlignedItem;
    }

    // If collision exists, find optimal grid-aligned position with context
    const optimalResult = calculateOptimalPosition(gridAlignedItem, otherItems, maxCols, context);
    return alignToGrid(optimalResult.position);
  };

  // Optimize layout after resize to allow components to move back to better positions
  // 调整大小后优化布局，允许组件回到更好的位置
  const optimizeLayoutAfterResize = useCallback((
    layout: Layout[],
    changedItem: Layout,
    maxCols: number
  ): Layout[] => {
    const optimizedLayout = [...layout];

    // Find items that might be able to move to better positions
    const itemsToOptimize = layout.filter(item => {
      if (item.i === changedItem.i) return false;

      // Check if this item could potentially move to a better position
      const currentPos = item;
      const betterPosition = calculateOptimalPosition(currentPos, layout, maxCols, 'resize');

      // If we found a significantly better position, include it for optimization
      const currentDistance = Math.abs(currentPos.x) + Math.abs(currentPos.y);
      const betterDistance = Math.abs(betterPosition.position.x) + Math.abs(betterPosition.position.y);

      return betterPosition.score > 150 || betterDistance < currentDistance;
    });

    // Try to optimize positions for these items
    for (const item of itemsToOptimize) {
      const otherItems = optimizedLayout.filter(other => other.i !== item.i);
      const betterPosition = calculateGridAlignedPosition(item, otherItems, maxCols, 'resize');

      // Only update if the new position is actually better
      const hasCollision = otherItems.some(other => checkCollision(betterPosition, other));
      if (!hasCollision) {
        const itemIndex = optimizedLayout.findIndex(layoutItem => layoutItem.i === item.i);
        if (itemIndex !== -1) {
          optimizedLayout[itemIndex] = betterPosition;
        }
      }
    }

    return optimizedLayout;
  }, []);

  // Calculate available space around a position
  // 计算位置周围的可用空间
  const calculateAvailableSpace = useMemo(() =>
    (position: Layout, otherItems: Layout[], maxCols: number): number => {
      let availableSpace = 0;

      // Check space in all four directions
      const directions = [
        { dx: 1, dy: 0 }, // right
        { dx: -1, dy: 0 }, // left
        { dx: 0, dy: 1 }, // down
        { dx: 0, dy: -1 } // up
      ];

      for (const { dx, dy } of directions) {
        let space = 0;
        for (let step = 1; step <= maxCols; step++) {
          const testX = position.x + dx * step;
          const testY = position.y + dy * step;

          if (testX < 0 || testX >= maxCols || testY < 0) break;

          const testItem = { ...position, x: testX, y: testY };
          const hasCollision = otherItems.some(other => checkCollision(testItem, other));

          if (hasCollision) break;
          space++;
        }
        availableSpace += space;
      }

      return availableSpace;
    }, []);

  // Calculate alignment bonus for better visual organization (memoized for performance)
  // 计算对齐奖励以获得更好的视觉组织（缓存以提升性能）
  const calculateAlignmentBonus = useMemo(() =>
    (position: Layout, otherItems: Layout[]): number => {
      let bonus = 0;

      for (const other of otherItems) {
        // Horizontal alignment
        if (position.x === other.x || position.x + position.w === other.x + other.w) {
          bonus += 5;
        }

        // Vertical alignment
        if (position.y === other.y || position.y + position.h === other.y + other.h) {
          bonus += 5;
        }

        // Grid alignment bonus
        if (position.x % 2 === 0 && position.y % 2 === 0) {
          bonus += 2;
        }
      }

      return bonus;
    }, []);

  // Calculate available width at a given position (enhanced version)
  const calculateAvailableWidth = (item: Layout, allItems: Layout[]): number => {
    let maxWidth = 24 - item.x; // Maximum width from current position to edge

    // Check collision with other items on the same row
    allItems.forEach(otherItem => {
      if (otherItem.i === item.i) return;

      // Check if items are on the same row (y-axis overlap)
      const yOverlap = !(item.y + item.h <= otherItem.y || otherItem.y + otherItem.h <= item.y);

      if (yOverlap && otherItem.x > item.x) {
        // Item is to the right, limit width
        const availableSpace = otherItem.x - item.x;
        maxWidth = Math.min(maxWidth, availableSpace);
      }
    });

    return Math.max(2, maxWidth); // Minimum width of 2
  };

  // Helper function to get default size based on field type
  const getDefaultSizeForField = (field: FieldDefinition) => {
    switch (field.componentType) {
      case 'image-viewer':
      case 'video-player':
        return { w: 6, h: 6 };  // Large components
      case 'markdown-editor':
      case 'textarea':
        return { w: 6, h: 4 };  // Medium components
      case 'iframe-embed':
        return { w: 8, h: 6 };  // Extra large components
      case 'input':
      default:
        return { w: 4, h: 2 };  // Small components
    }
  };

  // Auto arrange all fields
  const handleAutoArrange = () => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    let currentX = 0;
    let currentY = 0;
    const maxCols = 24;

    // Only arrange visible fields
    visibleFields.forEach((field) => {
      const defaultSize = getDefaultSizeForField(field);

      // If current row can't fit, move to next row
      if (currentX + defaultSize.w > maxCols) {
        currentX = 0;
        currentY += defaultSize.h;
      }

      updateFieldDefinition(field.id, {
        layout: {
          x: currentX,
          y: currentY,
          w: defaultSize.w,
          h: defaultSize.h
        }
      });

      currentX += defaultSize.w;
    });
  };

  // Reset layout to default grid
  const handleResetLayout = () => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    visibleFields.forEach((field, index) => {
      const col = (index * 4) % 24;
      const row = Math.floor((index * 4) / 24) * 4;

      updateFieldDefinition(field.id, {
        layout: {
          x: col,
          y: row,
          w: 4,
          h: 4
        }
      });
    });
  };

  // 防抖保存布局变化 - 只在拖拽/调整结束后保存
  const handleLayoutChange = useCallback((newLayout: Layout[]) => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    // 清除之前的定时器
    if (layoutUpdateTimer.current) {
      clearTimeout(layoutUpdateTimer.current);
    }

    // 使用防抖,300ms后保存
    layoutUpdateTimer.current = setTimeout(() => {
      newLayout.forEach(item => {
        const field = currentProject?.fields.find(f => f.id === item.i);
        if (field) {
          // 检查布局是否真的改变了
          const currentLayout = field.layout;
          const hasChanged = !currentLayout ||
            currentLayout.x !== item.x ||
            currentLayout.y !== item.y ||
            currentLayout.w !== item.w ||
            currentLayout.h !== item.h;

          if (hasChanged) {
            updateFieldDefinition(item.i, {
              layout: { x: item.x, y: item.y, w: item.w, h: item.h }
            });
          }
        }
      });
    }, 300);
  }, [currentProject?.fields, updateFieldDefinition, viewMode]);

  // Handle multiple collisions with intelligent resolution
  // 处理多组件重叠，智能解决冲突
  const resolveMultipleCollisions = useCallback((
    movedItem: Layout,
    allItems: Layout[],
    maxCols: number
  ): Layout[] => {
    const otherItems = allItems.filter(item => item.i !== movedItem.i);
    const collidingItems = otherItems.filter(item => checkCollision(movedItem, item));

    if (collidingItems.length === 0) {
      return allItems;
    }

    // Sort colliding items by overlap area (resolve larger overlaps first)
    collidingItems.sort((a, b) => {
      const overlapA = calculateOverlapArea(movedItem, a);
      const overlapB = calculateOverlapArea(movedItem, b);
      return overlapB - overlapA;
    });

    const resolvedItems = [...allItems];

    // Resolve each collision
    for (const collidingItem of collidingItems) {
      const currentItems = resolvedItems.filter(item => item.i !== collidingItem.i);
      const optimalResult = calculateOptimalPosition(collidingItem, currentItems, maxCols);

      // Update the resolved item
      const itemIndex = resolvedItems.findIndex(item => item.i === collidingItem.i);
      if (itemIndex !== -1) {
        resolvedItems[itemIndex] = optimalResult.position;
      }
    }

    return resolvedItems;
  }, []);

  // Real-time collision detection and resolution during drag
  // 拖拽过程中的实时碰撞检测和解决
  const handleDrag = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout, placeholder: Layout) => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    if (realTimeUpdateTimer.current) {
      clearTimeout(realTimeUpdateTimer.current);
    }

    isRealTimeUpdating.current = true;

    realTimeUpdateTimer.current = setTimeout(() => {
      const otherItems = layout.filter(item => item.i !== newItem.i);
      const collidingItems = otherItems.filter(item => checkCollision(newItem, item));

      // Update collision highlights
      setCollisionHighlight(collidingItems.map(item => item.i));

      if (collidingItems.length > 0) {
        // Real-time collision resolution
        const updatedLayout = layout.map(item =>
          item.i === newItem.i ? newItem : item
        );

        // Resolve collisions in real-time
        const resolvedLayout = resolveMultipleCollisions(newItem, updatedLayout, 24);

        // Apply grid alignment to all affected items immediately
        const gridAlignedLayout = resolvedLayout.map(item => {
          if (item.i === newItem.i) {
            // Apply grid alignment to the dragging item as well
            return alignToGrid(item);
          } else {
            // Apply grid alignment to collision-resolved items
            return alignToGrid(item);
          }
        });

        // Update field definitions immediately for real-time final effect
        gridAlignedLayout.forEach(item => {
          const field = currentProject?.fields.find(f => f.id === item.i);
          if (field) {
            const currentLayout = field.layout;
            const hasChanged = !currentLayout ||
              currentLayout.x !== item.x ||
              currentLayout.y !== item.y ||
              currentLayout.w !== item.w ||
              currentLayout.h !== item.h;

            if (hasChanged) {
              updateFieldDefinition(item.i, {
                layout: { x: item.x, y: item.y, w: item.w, h: item.h }
              });
            }
          }
        });

        setDragPreview(null);
        setRealTimeLayout(gridAlignedLayout);
      } else {
        // No collision, but still apply grid alignment to dragging item in real-time
        const gridAlignedItem = alignToGrid(newItem);
        const field = currentProject?.fields.find(f => f.id === gridAlignedItem.i);
        if (field) {
          updateFieldDefinition(gridAlignedItem.i, {
            layout: { x: gridAlignedItem.x, y: gridAlignedItem.y, w: gridAlignedItem.w, h: gridAlignedItem.h }
          });
        }

        setDragPreview(null);
        setRealTimeLayout([]);
      }
    }, 16); // 60fps for smooth real-time updates
  }, [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode]);

  // Real-time collision detection during resize
  // 调整大小过程中的实时碰撞检测和解决
  const handleResize = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout, placeholder: Layout) => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    if (realTimeUpdateTimer.current) {
      clearTimeout(realTimeUpdateTimer.current);
    }

    isRealTimeUpdating.current = true;

    realTimeUpdateTimer.current = setTimeout(() => {
      const otherItems = layout.filter(item => item.i !== newItem.i);
      const collidingItems = otherItems.filter(item => checkCollision(newItem, item));

      // Update collision highlights
      setCollisionHighlight(collidingItems.map(item => item.i));

      if (collidingItems.length > 0) {
        // Real-time collision resolution for resize operations
        const adjustedItem = calculateGridAlignedPosition(newItem, otherItems, 24, 'resize');

        const updatedLayout = layout.map(item =>
          item.i === newItem.i ? adjustedItem : item
        );

        const resolvedLayout = resolveMultipleCollisions(adjustedItem, updatedLayout, 24);

        // Apply grid alignment and update immediately
        const gridAlignedLayout = resolvedLayout.map(alignToGrid);

        gridAlignedLayout.forEach(item => {
          const field = currentProject?.fields.find(f => f.id === item.i);
          if (field) {
            const currentLayout = field.layout;
            const hasChanged = !currentLayout ||
              currentLayout.x !== item.x ||
              currentLayout.y !== item.y ||
              currentLayout.w !== item.w ||
              currentLayout.h !== item.h;

            if (hasChanged) {
              updateFieldDefinition(item.i, {
                layout: { x: item.x, y: item.y, w: item.w, h: item.h }
              });
            }
          }
        });

        setDragPreview(null);
      } else {
        // No collision, apply grid alignment to resizing item
        const gridAlignedItem = alignToGrid(newItem);
        const field = currentProject?.fields.find(f => f.id === gridAlignedItem.i);
        if (field) {
          updateFieldDefinition(gridAlignedItem.i, {
            layout: { x: gridAlignedItem.x, y: gridAlignedItem.y, w: gridAlignedItem.w, h: gridAlignedItem.h }
          });
        }
        setDragPreview(null);
      }
    }, 16); // 60fps for smooth resize updates
  }, [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode]);

  // 拖拽开始
  const handleDragStart = useCallback(() => {
    isDragging.current = true;
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);
  }, []);

  // 拖拽/调整结束
  const handleDragStop = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout) => {
    // Clear all real-time states - positions should already be finalized during drag
    isDragging.current = false;
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);

    // Clear any pending real-time updates
    if (realTimeUpdateTimer.current) {
      clearTimeout(realTimeUpdateTimer.current);
      realTimeUpdateTimer.current = null;
    }
  }, []);

  // 调整大小结束
  const handleResizeStop = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout) => {
    // Clear all real-time states - positions should already be finalized during resize
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);

    // Clear any pending real-time updates
    if (realTimeUpdateTimer.current) {
      clearTimeout(realTimeUpdateTimer.current);
      realTimeUpdateTimer.current = null;
    }
  }, []);

  // Handle navigation with filters
  const handleNavigate = (direction: 'prev' | 'next') => {
    const currentIndex = filteredRows.findIndex(r => r.id === activeRowId);
    if (currentIndex === -1) return;

    let newIndex;
    if (direction === 'prev') {
      newIndex = currentIndex > 0 ? currentIndex - 1 : filteredRows.length - 1;
    } else {
      newIndex = currentIndex < filteredRows.length - 1 ? currentIndex + 1 : 0;
    }

    const nextRow = filteredRows[newIndex];
    if (nextRow) {
      useAppStore.getState().setSelectedRow(nextRow.id);
    }
  };

  const renderWidget = (field: FieldDefinition) => {
    const value = String(selectedRow[field.id] || '');
    const handleChange = (newValue: string) => {
      updateRowData(activeRowId, field.id, newValue);
    };

    switch (field.componentType) {
      case 'image-viewer':
        return (
          <ImageWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'video-player':
        return (
          <VideoWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'iframe-embed':
        return (
          <IframeWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'markdown-editor':
        return (
          <MarkdownWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'textarea':
        return (
          <TextWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            isTextarea={true}
          />
        );

      case 'input':
      default:
        return (
          <TextWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            isTextarea={false}
          />
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Toolbar */}
      <div className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          {/* Row Navigation */}
          <div className="flex items-center gap-2 border-r pr-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleNavigate('prev')}
              className="h-8 w-8 p-0"
              disabled={filteredRows.length <= 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-gray-600 min-w-[80px] text-center">
              {filteredRows.findIndex(r => r.id === activeRowId) + 1} / {filteredRows.length}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleNavigate('next')}
              className="h-8 w-8 p-0"
              disabled={filteredRows.length <= 1}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
          <h3 className="font-medium text-sm text-gray-700">
            Canvas View
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {/* Smart Layout Controls */}
          <div className="flex items-center gap-2 border-r pr-3 mr-1">
            <Switch
              checked={smartLayoutEnabled}
              onCheckedChange={setSmartLayoutEnabled}
              id="smart-layout"
            />
            <label htmlFor="smart-layout" className="text-sm cursor-pointer select-none">
              Smart Layout
            </label>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleAutoArrange}
            className="gap-2"
            title="Auto arrange all fields"
          >
            <Sparkles className="w-4 h-4" />
            Auto Arrange
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleResetLayout}
            className="gap-2"
            title="Reset to default layout"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSettings(!showSettings)}
            className="gap-2"
          >
            <Settings className="w-4 h-4" />
            Settings
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Field
          </Button>
        </div>
      </div>

      {/* Grid Canvas */}
      <div className="flex-1 overflow-auto p-6">
        <div className="min-w-full">
          <ResponsiveGridLayout
            className="layout"
            layout={layout}
            cols={24}
            rowHeight={60}
            onDragStart={handleDragStart}
            onDrag={handleDrag}
            onDragStop={handleDragStop}
            onResize={handleResize}
            onResizeStop={handleResizeStop}
            draggableHandle=".drag-handle"
            containerPadding={[0, 0]}
            margin={[16, 16]}
            compactType={smartLayoutEnabled ? 'vertical' : null}
            preventCollision={false}
            isResizable={true}
            isDraggable={true}
            useCSSTransforms={true}
          >
            {visibleFields.map(field => {
              const isColliding = collisionHighlight.includes(field.id);
              const isPreview = dragPreview && dragPreview.i === field.id;

              return (
                <div
                  key={field.id}
                  className={`relative group transition-all duration-200 ${isColliding ? 'ring-2 ring-red-400 ring-opacity-60 bg-red-50' : ''
                    } ${isPreview ? 'ring-2 ring-blue-400 ring-opacity-60 bg-blue-50' : ''}`}
                >
                  {/* Drag Handle */}
                  <div className="drag-handle absolute top-0 left-0 right-0 h-8 bg-gradient-to-b from-gray-100/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity cursor-move rounded-t-lg z-10 flex items-center justify-center">
                    <div className="w-8 h-1 bg-gray-400 rounded-full" />
                    {isColliding && (
                      <div className="absolute right-2 top-1 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                    )}
                  </div>

                  {/* Widget Content */}
                  <div className="h-full">
                    {renderWidget(field)}
                  </div>

                  {/* Collision Warning Overlay */}
                  {isColliding && (
                    <div className="absolute inset-0 bg-red-100 bg-opacity-20 border-2 border-red-300 border-dashed rounded pointer-events-none z-5">
                      <div className="absolute top-2 right-2 bg-red-500 text-white text-xs px-2 py-1 rounded">
                        Collision
                      </div>
                    </div>
                  )}

                  {/* Preview Position Indicator */}
                  {isPreview && (
                    <div className="absolute inset-0 bg-blue-100 bg-opacity-20 border-2 border-blue-300 border-dashed rounded pointer-events-none z-5">
                      <div className="absolute top-2 right-2 bg-blue-500 text-white text-xs px-2 py-1 rounded">
                        Suggested
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </ResponsiveGridLayout>
        </div>
      </div>
    </div>
  );
}
