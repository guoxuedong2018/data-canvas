'use client';

import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import GridLayout, { Layout, WidthProvider } from 'react-grid-layout';
import { ChevronLeft, ChevronRight, RotateCcw, Save, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import { ReadonlyTextWidget } from '@/components/widgets/ReadonlyTextWidget';
import { TextWidget } from '@/components/widgets/TextWidget';
import { ImageWidget } from '@/components/widgets/ImageWidget';
import { VideoWidget } from '@/components/widgets/VideoWidget';
import { IframeWidget } from '@/components/widgets/IframeWidget';
import { MarkdownWidget } from '@/components/widgets/MarkdownWidget';
import { JsonWidget } from '@/components/widgets/JsonWidget';
import { NumberWidget } from '@/components/widgets/NumberWidget';
import { SelectWidget } from '@/components/widgets/SelectWidget';
import { MultiSelectWidget } from '@/components/widgets/MultiSelectWidget';
import { AssigneeWidget } from '@/components/widgets/AssigneeWidget';
import { UrlWidget } from '@/components/widgets/UrlWidget';
import type { FieldDefinition } from '@/types';
import type { WidgetFilter } from '@/types/visualize';
import 'react-grid-layout/css/styles.css';
const ResponsiveGridLayout = WidthProvider(GridLayout);
import 'react-resizable/css/styles.css';

type LayoutSnapshot = Record<string, { x: number; y: number; w: number; h: number }>;

const LAYOUT_COOKIE_PREFIX = 'data_canvas_layout';
const LAYOUT_COOKIE_TTL_DAYS = 365;

const readLayoutCookie = (key: string): LayoutSnapshot | null => {
  if (typeof document === 'undefined') return null;
  const cookie = document.cookie.split('; ').find(entry => entry.startsWith(`${key}=`));
  if (!cookie) return null;
  try {
    return JSON.parse(decodeURIComponent(cookie.split('=')[1] || ''));
  } catch {
    return null;
  }
};

const writeLayoutCookie = (key: string, snapshot: LayoutSnapshot) => {
  if (typeof document === 'undefined') return;
  const expires = new Date(Date.now() + LAYOUT_COOKIE_TTL_DAYS * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = `${key}=${encodeURIComponent(JSON.stringify(snapshot))}; expires=${expires}; path=/`;
};

const deleteLayoutCookie = (key: string) => {
  if (typeof document === 'undefined') return;
  document.cookie = `${key}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
};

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
  const { currentProject, updateRowData, updateFieldDefinition, selectedRowId, viewMode, filterState, currentUser, rowsPagination, loadMoreRows } = useAppStore();
  const isDragging = useRef(false);
  const layoutUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [dragPreview, setDragPreview] = useState<Layout | null>(null);
  const [collisionHighlight, setCollisionHighlight] = useState<string[]>([]);
  const realTimeUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [, setRealTimeLayout] = useState<Layout[]>([]);
  const isRealTimeUpdating = useRef(false);
  const [userLayoutSnapshot, setUserLayoutSnapshot] = useState<LayoutSnapshot>({});
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  
  // 拖拽/调整时的实时信息提示
  const [dragInfo, setDragInfo] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);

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

  const selectedRow = currentProject?.data.find(row => row.id === activeRowId);

  const currentView = currentProject?.views.find(v => v.id === currentProject.currentView);
  const visibleFields = useMemo(() => {
    if (!currentProject) return [];
    return currentView
      ? currentProject.fields.filter(f => currentView.visibleFields.includes(f.id))
      : currentProject.fields;
  }, [currentProject, currentView]);

  const layoutCookieKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `${LAYOUT_COOKIE_PREFIX}-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  useEffect(() => {
    setUserLayoutSnapshot({});
  }, [currentProject?.id]);

  useEffect(() => {
    if (!layoutCookieKey) return;
    const stored = readLayoutCookie(layoutCookieKey);
    if (!stored) return;

    setUserLayoutSnapshot(prev => {
      const next = { ...prev } as LayoutSnapshot;
      let changed = false;
      Object.entries(stored).forEach(([fieldId, position]) => {
        if (next[fieldId]?.x === position.x &&
          next[fieldId]?.y === position.y &&
          next[fieldId]?.w === position.w &&
          next[fieldId]?.h === position.h) {
          return;
        }
        next[fieldId] = position;
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [layoutCookieKey]);

  // Convert field layouts to react-grid-layout format
  const layout: Layout[] = useMemo(() => {
    return visibleFields.map(field => {
      const snapshot = userLayoutSnapshot[field.id];
      return {
        i: field.id,
        x: snapshot?.x ?? field.layout?.x ?? 0,
        y: snapshot?.y ?? field.layout?.y ?? 0,
        w: snapshot?.w ?? field.layout?.w ?? 4,
        h: snapshot?.h ?? field.layout?.h ?? 4,
        minW: 2,
        minH: 2,
      };
    });
  }, [visibleFields, userLayoutSnapshot]);

  // Early return AFTER all hooks
  if (!currentProject || !activeRowId || !selectedRow) {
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

  const syncSnapshotWithLayout = useCallback((items: Layout[]) => {
    setUserLayoutSnapshot(prev => {
      const next = { ...prev } as LayoutSnapshot;
      let changed = false;

      items.forEach(item => {
        const existing = next[item.i];
        if (!existing || existing.x !== item.x || existing.y !== item.y || existing.w !== item.w || existing.h !== item.h) {
          next[item.i] = { x: item.x, y: item.y, w: item.w, h: item.h };
          changed = true;
        }
      });

      return changed ? next : prev;
    });
  }, []);

  // 根据字段类型获取推荐尺寸
  const getRecommendedSize = useCallback((field: FieldDefinition): { w: number; h: number } => {
    switch (field.componentType) {
      case 'image-viewer':
        return { w: 8, h: 6 };  // 图片需要较大展示区域
      case 'video-player':
        return { w: 12, h: 6 }; // 视频需要更宽
      case 'iframe-embed':
        return { w: 6, h: 24 }; // iframe 需要最大空间
      case 'markdown-editor':
        return { w: 6, h: 12 }; // markdown 宽度优先
      case 'textarea':
        return { w: 8, h: 4 };  // 多行文本中等
      case 'json-editor':
        return { w: 6, h: 12 }; // JSON 编辑器需要宽度
      case 'input':
        return { w: 4, h: 2 };  // input单行输入框文本紧凑
      case 'number-input':
      case 'select':
      case 'multi-select':
      case 'assignee-select':
      default:
        return { w: 8, h: 3 };  // 单行输入/选择类紧凑
    }
  }, []);

  // 智能布局算法：根据字段类型自适应排列
  const calculateSmartLayout = useCallback((fields: FieldDefinition[]): LayoutSnapshot => {
    const maxCols = 24;
    const snapshot: LayoutSnapshot = {};
    
    // 按类型分组，大组件优先排列
    const sortedFields = [...fields].sort((a, b) => {
      const sizeA = getRecommendedSize(a);
      const sizeB = getRecommendedSize(b);
      // 宽度大的优先，然后按高度
      return (sizeB.w * sizeB.h) - (sizeA.w * sizeA.h);
    });

    // 使用简单的行扫描算法放置
    const rows: Array<{ y: number; maxH: number; usedWidth: number }> = [{ y: 0, maxH: 0, usedWidth: 0 }];

    sortedFields.forEach(field => {
      const size = getRecommendedSize(field);
      let placed = false;

      // 尝试在现有行中找位置
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.usedWidth + size.w <= maxCols) {
          // 可以放在这一行
          snapshot[field.id] = {
            x: row.usedWidth,
            y: row.y,
            w: size.w,
            h: size.h,
          };
          row.usedWidth += size.w;
          row.maxH = Math.max(row.maxH, size.h);
          placed = true;
          break;
        }
      }

      if (!placed) {
        // 需要新开一行
        const lastRow = rows[rows.length - 1];
        const newY = lastRow.y + lastRow.maxH;
        rows.push({ y: newY, maxH: size.h, usedWidth: size.w });
        snapshot[field.id] = {
          x: 0,
          y: newY,
          w: size.w,
          h: size.h,
        };
      }
    });

    // 恢复原始字段顺序的位置映射
    const result: LayoutSnapshot = {};
    fields.forEach(field => {
      result[field.id] = snapshot[field.id];
    });

    return result;
  }, [getRecommendedSize]);

  // Reset layout to smart default
  const confirmResetLayout = () => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      setShowResetConfirm(false);
      return;
    }

    // 先清除 cookie，避免后续 effect 读取旧值
    if (layoutCookieKey) {
      deleteLayoutCookie(layoutCookieKey);
    }

    const freshSnapshot = calculateSmartLayout(visibleFields);

    // 更新每个字段的布局
    Object.entries(freshSnapshot).forEach(([fieldId, pos]) => {
      updateFieldDefinition(fieldId, {
        layout: {
          x: pos.x,
          y: pos.y,
          w: pos.w,
          h: pos.h
        }
      });
    });

    // 直接替换整个快照，确保不保留旧位置
    setUserLayoutSnapshot(freshSnapshot);
    setShowResetConfirm(false);
    notify.success('布局已重置');
  };

  const handleSaveLayout = () => {
    if (!layoutCookieKey) return;

    const snapshot: LayoutSnapshot = {};
    visibleFields.forEach(field => {
      const current = userLayoutSnapshot[field.id] || {
        x: field.layout?.x ?? 0,
        y: field.layout?.y ?? 0,
        w: field.layout?.w ?? 4,
        h: field.layout?.h ?? 4,
      };
      snapshot[field.id] = current;
    });

    writeLayoutCookie(layoutCookieKey, snapshot);
    setUserLayoutSnapshot(prev => ({ ...prev, ...snapshot }));
    notify.success('布局已保存');
  };

  // 智能排列（不清除 cookie，仅应用到当前视图）
  const handleSmartArrange = () => {
    const freshSnapshot = calculateSmartLayout(visibleFields);

    // 更新每个字段的布局
    Object.entries(freshSnapshot).forEach(([fieldId, pos]) => {
      updateFieldDefinition(fieldId, {
        layout: {
          x: pos.x,
          y: pos.y,
          w: pos.w,
          h: pos.h
        }
      });
    });

    setUserLayoutSnapshot(freshSnapshot);
    notify.success('已智能排列');
  };



  // 防抖保存布局变化 - 只在拖拽/调整结束后保存
  const handleLayoutChange = useCallback((newLayout: Layout[]) => {
    if (!newLayout || newLayout.length === 0) {
      return;
    }

    syncSnapshotWithLayout(newLayout);

    if (viewMode === 'review') {
      return;
    }

    if (layoutUpdateTimer.current) {
      clearTimeout(layoutUpdateTimer.current);
    }

    layoutUpdateTimer.current = setTimeout(() => {
      newLayout.forEach(item => {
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
    }, 300);
  }, [currentProject?.fields, updateFieldDefinition, viewMode, syncSnapshotWithLayout]);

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

    // 实时更新拖拽信息
    setDragInfo({ id: newItem.i, x: newItem.x, y: newItem.y, w: newItem.w, h: newItem.h });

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
        syncSnapshotWithLayout(gridAlignedLayout);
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
        syncSnapshotWithLayout([gridAlignedItem]);
      }
    }, 16); // 60fps for smooth real-time updates
  }, [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode, syncSnapshotWithLayout]);

  // Real-time collision detection during resize
  // 调整大小过程中的实时碰撞检测和解决
  const handleResize = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout, placeholder: Layout) => {
    // Review 模式下不同步布局改变 (千人千面)
    if (viewMode === 'review') {
      return;
    }

    // 实时更新调整信息
    setDragInfo({ id: newItem.i, x: newItem.x, y: newItem.y, w: newItem.w, h: newItem.h });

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
        syncSnapshotWithLayout(gridAlignedLayout);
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
        syncSnapshotWithLayout([gridAlignedItem]);
      }
    }, 16); // 60fps for smooth resize updates
  }, [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode, syncSnapshotWithLayout]);

  // 拖拽开始
  const handleDragStart = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout) => {
    isDragging.current = true;
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);
    // 显示拖拽信息
    setDragInfo({ id: newItem.i, x: newItem.x, y: newItem.y, w: newItem.w, h: newItem.h });
  }, []);

  // 拖拽/调整结束
  const handleDragStop = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout) => {
    // Clear all real-time states
    isDragging.current = false;
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);
    setDragInfo(null);

    // Clear any pending real-time updates
    if (realTimeUpdateTimer.current) {
      clearTimeout(realTimeUpdateTimer.current);
      realTimeUpdateTimer.current = null;
    }
  }, []);

  // 调整大小结束
  const handleResizeStop = useCallback((layout: Layout[], oldItem: Layout, newItem: Layout) => {
    // Clear all real-time states
    isRealTimeUpdating.current = false;
    setCollisionHighlight([]);
    setDragPreview(null);
    setRealTimeLayout([]);
    setDragInfo(null);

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

      case 'json-editor':
        return (
          <JsonWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'number-input':
        return (
          <NumberWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'select':
        return (
          <SelectWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            options={field.config?.options || []}
          />
        );

      case 'multi-select':
        return (
          <MultiSelectWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            options={field.config?.options || []}
          />
        );

      case 'assignee-select':
        return (
          <AssigneeWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
          />
        );

      case 'input':
        // 根据字段类型决定渲染组件
        // url 类型使用 UrlWidget
        if (field.type === 'url') {
          return (
            <UrlWidget
              fieldName={field.name}
              value={value}
              onChange={handleChange}
            />
          );
        }
        // text 类型使用多行文本组件（支持换行显示）
        // 其他类型使用单行文本组件
        return (
          <TextWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            isTextarea={field.type === 'text'}
          />
        );

      case 'textarea':
        // 多行输入框 - 可编辑
        return (
          <TextWidget
            fieldName={field.name}
            value={value}
            onChange={handleChange}
            isTextarea={true}
          />
        );

      default:
        // 默认：只读多行文本展示
        return (
          <ReadonlyTextWidget
            fieldName={field.name}
            value={value}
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
              {rowsPagination.hasMore && (
                <span className="text-xs text-gray-400 ml-1" title={`总共 ${rowsPagination.total} 行，点击加载更多`}>
                  (+{rowsPagination.total - (currentProject?.data.length || 0)})
                </span>
              )}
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
            {/* P1: 加载更多按钮 */}
            {rowsPagination.hasMore && (
              <Button
                variant="outline"
                size="sm"
                onClick={loadMoreRows}
                disabled={rowsPagination.isLoadingMore}
                className="text-xs h-7"
              >
                {rowsPagination.isLoadingMore ? '加载中...' : '加载更多'}
              </Button>
            )}
          </div>
          <h3 className="font-medium text-sm text-gray-700">
            Canvas View
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSmartArrange}
            className="gap-2"
            title="根据字段类型智能排列"
          >
            <Sparkles className="w-4 h-4" />
            智能排列
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSaveLayout}
            className="gap-2"
            title="保存当前布局到浏览器"
          >
            <Save className="w-4 h-4" />
            保存布局
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowResetConfirm(true)}
            className="gap-2"
            title="重置并清除保存的布局"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </Button>
        </div>
      </div>

      {/* Reset Confirmation Dialog */}
      <Dialog open={showResetConfirm} onOpenChange={setShowResetConfirm}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>确认重置布局</DialogTitle>
            <DialogDescription>
              重置后将根据字段类型智能排列（图片/视频较大，文本/选择较紧凑），您保存的个人布局将被清除。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setShowResetConfirm(false)}>
              取消
            </Button>
            <Button variant="destructive" onClick={confirmResetLayout}>
              确认重置
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Grid Canvas */}
      <div className="flex-1 overflow-auto p-6 relative">
        {/* 拖拽/调整时的实时信息提示 */}
        {dragInfo && (
          <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 bg-gray-900 text-white text-sm px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-3">
            <span className="font-medium">位置</span>
            <span className="text-blue-300">X: {dragInfo.x}</span>
            <span className="text-blue-300">Y: {dragInfo.y}</span>
            <span className="text-gray-400">|</span>
            <span className="font-medium">尺寸</span>
            <span className="text-green-300">{dragInfo.w} × {dragInfo.h}</span>
          </div>
        )}

        <div className="min-w-full relative">
          <ResponsiveGridLayout
            className="layout"
            layout={layout}
            cols={24}
            rowHeight={60}
            onLayoutChange={handleLayoutChange}
            onDragStart={handleDragStart}
            onDrag={handleDrag}
            onDragStop={handleDragStop}
            onResize={handleResize}
            onResizeStop={handleResizeStop}
            draggableHandle=".drag-handle"
            containerPadding={[0, 0]}
            margin={[16, 16]}
            compactType="vertical"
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
