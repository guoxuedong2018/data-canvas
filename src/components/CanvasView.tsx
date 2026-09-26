'use client';

import { CanvasContainerComponent } from '@/components/CanvasContainer';
import { LayoutGeneratorSheet } from '@/components/LayoutGeneratorSheet';
import { UndoRedoButtons } from '@/components/UndoRedoButtons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AssigneeWidget } from '@/components/widgets/AssigneeWidget';
import { AttachmentWidget } from '@/components/widgets/AttachmentWidget';
import { AudioWidget } from '@/components/widgets/AudioWidget';
import { HtmlWidget } from '@/components/widgets/HtmlWidget';
import { IframeWidget } from '@/components/widgets/IframeWidget';
import { ImageGalleryWidget } from '@/components/widgets/ImageGalleryWidget';
import { ImageWidget } from '@/components/widgets/ImageWidget';
import { JsonWidget } from '@/components/widgets/JsonWidget';
import { MarkdownWidget } from '@/components/widgets/MarkdownWidget';
import { MultiSelectWidget } from '@/components/widgets/MultiSelectWidget';
import { NumberWidget } from '@/components/widgets/NumberWidget';
import { ReadonlyTextWidget } from '@/components/widgets/ReadonlyTextWidget';
import { SelectWidget } from '@/components/widgets/SelectWidget';
import { TextWidget } from '@/components/widgets/TextWidget';
import { UrlWidget } from '@/components/widgets/UrlWidget';
import { VideoWidget } from '@/components/widgets/VideoWidget';
import { WidgetLockWrapper } from '@/components/widgets/WidgetLockWrapper';
import { publicShareApi, tokenManager } from '@/lib/api';
import { collaborationManager } from '@/lib/collaborationManager';
import { evaluateFilter } from '@/lib/filterRules';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import type { CanvasContainer, ContainerFieldLayout, FieldDefinition } from '@/types';
import type { CanvasLayoutExport, FieldCategoryMap, LayoutMode } from '@/types/layout';
import type { WidgetFilter } from '@/types/visualize';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  FolderInput,
  Globe,
  Info,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Share2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GridLayout, { type Layout, WidthProvider } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
const ResponsiveGridLayout = WidthProvider(GridLayout);
import 'react-resizable/css/styles.css';

type LayoutSnapshot = Record<string, { x: number; y: number; w: number; h: number }>;

// Widget 配置类型（如音频自动播放设置）
interface WidgetSettings {
  audioAutoPlay?: boolean; // 音频自动播放开关
}

const LAYOUT_STORAGE_PREFIX = 'data_canvas_layout';
const CONTAINER_STORAGE_PREFIX = 'data_canvas_containers';
const WIDGET_SETTINGS_PREFIX = 'data_canvas_widget_settings';

// 使用 localStorage 存储布局（每个用户独立，比 Cookie 更可靠）
const readLayoutStorage = (key: string): LayoutSnapshot | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

const writeLayoutStorage = (key: string, snapshot: LayoutSnapshot) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch (e) {
    console.warn('Failed to save layout to localStorage:', e);
  }
};

const deleteLayoutStorage = (key: string) => {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(key);
};

// 容器存储函数
const readContainersStorage = (key: string): CanvasContainer[] | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

const writeContainersStorage = (key: string, containers: CanvasContainer[]) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(containers));
  } catch (e) {
    console.warn('Failed to save containers to localStorage:', e);
  }
};

// Widget 配置存储函数
const readWidgetSettings = (key: string): WidgetSettings | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

const writeWidgetSettings = (key: string, settings: WidgetSettings) => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save widget settings to localStorage:', e);
  }
};

// ============ Layout Helper Functions (Pure Functions) ============

// Enhanced collision detection with overlap area calculation
const checkCollision = (item1: Layout, item2: Layout): boolean => {
  const tolerance = 0.1;
  return !(
    item1.x + item1.w <= item2.x + tolerance ||
    item2.x + item2.w <= item1.x + tolerance ||
    item1.y + item1.h <= item2.y + tolerance ||
    item2.y + item2.h <= item1.y + tolerance
  );
};

// Calculate overlap area between two items
const calculateOverlapArea = (item1: Layout, item2: Layout): number => {
  if (!checkCollision(item1, item2)) return 0;
  const overlapWidth = Math.min(item1.x + item1.w, item2.x + item2.w) - Math.max(item1.x, item2.x);
  const overlapHeight = Math.min(item1.y + item1.h, item2.y + item2.h) - Math.max(item1.y, item2.y);
  return Math.max(0, overlapWidth) * Math.max(0, overlapHeight);
};

// Grid alignment utilities
const snapToGrid = (value: number, gridSize = 1): number => {
  return Math.round(value / gridSize) * gridSize;
};

const alignToGrid = (item: Layout): Layout => {
  return {
    ...item,
    x: snapToGrid(item.x),
    y: snapToGrid(item.y),
    w: Math.max(2, snapToGrid(item.w)),
    h: Math.max(2, snapToGrid(item.h)),
  };
};

// Calculate available space around a position
const calculateAvailableSpace = (position: Layout, otherItems: Layout[], maxCols: number): number => {
  let availableSpace = 0;
  const directions = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ];

  for (const { dx, dy } of directions) {
    let space = 0;
    for (let step = 1; step <= maxCols; step++) {
      const testX = position.x + dx * step;
      const testY = position.y + dy * step;
      if (testX < 0 || testX >= maxCols || testY < 0) break;
      const testItem = { ...position, x: testX, y: testY };
      if (otherItems.some((other) => checkCollision(testItem, other))) break;
      space++;
    }
    availableSpace += space;
  }
  return availableSpace;
};

// Calculate alignment bonus for better visual organization
const calculateAlignmentBonus = (position: Layout, otherItems: Layout[]): number => {
  let bonus = 0;
  for (const other of otherItems) {
    if (position.x === other.x || position.x + position.w === other.x + other.w) bonus += 5;
    if (position.y === other.y || position.y + position.h === other.y + other.h) bonus += 5;
    if (position.x % 2 === 0 && position.y % 2 === 0) bonus += 2;
  }
  return bonus;
};

// Calculate available positions in a specific direction
const calculatePositionsInDirection = (
  item: Layout,
  otherItems: Layout[],
  maxCols: number,
  direction: { dx: number; dy: number; name: string },
): Layout[] => {
  const positions: Layout[] = [];
  const { x, y, w, h } = item;
  const { dx, dy } = direction;

  for (let step = 1; step <= Math.max(maxCols, 50); step++) {
    const newX = Math.max(0, Math.min(maxCols - w, x + dx * step));
    const newY = Math.max(0, y + dy * step);
    const testItem = { ...item, x: newX, y: newY };

    if (!otherItems.some((other) => checkCollision(testItem, other))) {
      positions.push(testItem);
      break;
    }
    if (newX === 0 || newX === maxCols - w || (dy < 0 && newY === 0)) break;
  }
  return positions;
};

// Calculate a score for a position based on multiple factors
const calculatePositionScore = (
  position: Layout,
  originalItem: Layout,
  otherItems: Layout[],
  maxCols: number,
): number => {
  let score = 100;
  const distance = Math.abs(position.x - originalItem.x) + Math.abs(position.y - originalItem.y);
  score -= distance * 2;
  score += calculateAvailableSpace(position, otherItems, maxCols) * 5;
  if (position.x === 0 || position.x + position.w === maxCols) score -= 10;
  score += calculateAlignmentBonus(position, otherItems);
  return score;
};

// Calculate optimal position with context awareness
const calculateOptimalPosition = (
  item: Layout,
  allItems: Layout[],
  maxCols: number,
  context: 'resize' | 'drag' = 'drag',
): { position: Layout; direction: string; score: number } => {
  const otherItems = allItems.filter((other) => other.i !== item.i);
  const candidates: Array<{ position: Layout; direction: string; score: number }> = [];

  const directions =
    context === 'resize'
      ? [
          { dx: 1, dy: 0, name: 'right', bonus: 50 },
          { dx: -1, dy: 0, name: 'left', bonus: 40 },
          { dx: 0, dy: 1, name: 'down', bonus: 10 },
          { dx: 0, dy: -1, name: 'up', bonus: 5 },
        ]
      : [
          { dx: 1, dy: 0, name: 'right', bonus: 20 },
          { dx: 0, dy: 1, name: 'down', bonus: 15 },
          { dx: -1, dy: 0, name: 'left', bonus: 10 },
          { dx: 0, dy: -1, name: 'up', bonus: 5 },
        ];

  for (const direction of directions) {
    const positions = calculatePositionsInDirection(item, otherItems, maxCols, direction);
    for (const pos of positions) {
      const baseScore = calculatePositionScore(pos, item, otherItems, maxCols);
      candidates.push({ position: pos, direction: direction.name, score: baseScore + direction.bonus });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || { position: item, direction: 'none', score: 0 };
};

// Smart positioning with context-aware direction priority
const findNearestNonCollidingPosition = (
  item: Layout,
  allItems: Layout[],
  maxCols: number,
  context: 'resize' | 'drag' = 'drag',
): Layout => {
  const { x, y, w, h } = item;
  const otherItems = allItems.filter((other) => other.i !== item.i);

  const directions =
    context === 'resize'
      ? [
          { dx: 1, dy: 0, name: 'right', priority: 1 },
          { dx: -1, dy: 0, name: 'left', priority: 2 },
          { dx: 0, dy: 1, name: 'down', priority: 3 },
          { dx: 0, dy: -1, name: 'up', priority: 4 },
        ]
      : [
          { dx: 1, dy: 0, name: 'right', priority: 1 },
          { dx: 0, dy: 1, name: 'down', priority: 2 },
          { dx: -1, dy: 0, name: 'left', priority: 3 },
          { dx: 0, dy: -1, name: 'up', priority: 4 },
        ];

  let bestPosition = item;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const direction of directions) {
    const positions = calculatePositionsInDirection(item, otherItems, maxCols, direction);
    for (const pos of positions) {
      const distance = Math.abs(pos.x - x) + Math.abs(pos.y - y);
      const score = 1000 / (distance + 1) + (5 - direction.priority) * 100;
      if (score > bestScore) {
        bestScore = score;
        bestPosition = pos;
      }
    }
  }
  return bestPosition;
};

// Enhanced position calculation with grid alignment and context
const calculateGridAlignedPosition = (
  item: Layout,
  otherItems: Layout[],
  maxCols: number,
  context: 'resize' | 'drag' = 'drag',
): Layout => {
  const gridAlignedItem = alignToGrid(item);
  if (!otherItems.some((other) => checkCollision(gridAlignedItem, other))) {
    return gridAlignedItem;
  }
  const optimalResult = calculateOptimalPosition(gridAlignedItem, otherItems, maxCols, context);
  return alignToGrid(optimalResult.position);
};

// Calculate available width at a given position
const calculateAvailableWidth = (item: Layout, allItems: Layout[]): number => {
  let maxWidth = 24 - item.x;
  allItems.forEach((otherItem) => {
    if (otherItem.i === item.i) return;
    const yOverlap = !(item.y + item.h <= otherItem.y || otherItem.y + otherItem.h <= item.y);
    if (yOverlap && otherItem.x > item.x) {
      maxWidth = Math.min(maxWidth, otherItem.x - item.x);
    }
  });
  return Math.max(2, maxWidth);
};

// Optimize layout after resize to allow components to move back to better positions
const optimizeLayoutAfterResize = (layout: Layout[], changedItem: Layout, maxCols: number): Layout[] => {
  const optimizedLayout = [...layout];
  const itemsToOptimize = layout.filter((item) => {
    if (item.i === changedItem.i) return false;
    const betterPosition = calculateOptimalPosition(item, layout, maxCols, 'resize');
    const currentDistance = Math.abs(item.x) + Math.abs(item.y);
    const betterDistance = Math.abs(betterPosition.position.x) + Math.abs(betterPosition.position.y);
    return betterPosition.score > 150 || betterDistance < currentDistance;
  });

  for (const item of itemsToOptimize) {
    const otherItems = optimizedLayout.filter((other) => other.i !== item.i);
    const betterPosition = calculateGridAlignedPosition(item, otherItems, maxCols, 'resize');
    if (!otherItems.some((other) => checkCollision(betterPosition, other))) {
      const itemIndex = optimizedLayout.findIndex((layoutItem) => layoutItem.i === item.i);
      if (itemIndex !== -1) optimizedLayout[itemIndex] = betterPosition;
    }
  }
  return optimizedLayout;
};

// ============ End Layout Helper Functions ============

export function CanvasView() {
  const {
    currentProject,
    updateRowData,
    updateCellMetadata,
    updateFieldDefinition,
    selectedRowId,
    viewMode,
    filterState,
    currentUser,
    undoCellChange,
    redoCellChange,
  } = useAppStore();
  const isDragging = useRef(false);
  const layoutUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [dragPreview, setDragPreview] = useState<Layout | null>(null);
  const [collisionHighlight, setCollisionHighlight] = useState<string[]>([]);
  const realTimeUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const [, setRealTimeLayout] = useState<Layout[]>([]);
  const isRealTimeUpdating = useRef(false);
  const [userLayoutSnapshot, setUserLayoutSnapshot] = useState<LayoutSnapshot>({});

  // 拖拽/调整时的实时信息提示
  const [dragInfo, setDragInfo] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null);

  // 自动保存状态
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const lastSavedSnapshotRef = useRef<string>('');

  // 右键菜单状态 - 支持容器内字段
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    fieldId: string;
    sourceContainerId?: string; // 字段来源容器ID（如果从容器内触发）
  } | null>(null);

  // ============ 强制布局状态 ============
  // 是否正在使用强制布局（Owner 设置的全局布局）
  const [isEnforcedMode, setIsEnforcedMode] = useState(false);
  // 是否正在切换强制布局状态
  const [isTogglingEnforced, setIsTogglingEnforced] = useState(false);
  // 当前用户是否为项目 Owner
  const isOwner = useMemo(() => {
    return currentProject?.owner === currentUser?.id;
  }, [currentProject?.owner, currentUser?.id]);

  // 共享布局状态
  const [isLayoutShared, setIsLayoutShared] = useState(false);
  const [sharedLayouts, setSharedLayouts] = useState<
    Array<{ id: string; userId: string; userName: string; updatedAt: string; layoutData?: any }>
  >([]);
  const [isRefreshingShared, setIsRefreshingShared] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importSource, setImportSource] = useState<'shared' | 'file'>('shared');
  const [isSharing, setIsSharing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 布局生成器状态
  const [showLayoutGenerator, setShowLayoutGenerator] = useState(false);

  // 字段分类映射存储 key
  const categoryMapStorageKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `data_canvas_field_categories-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  // 布局模式存储 key
  const layoutModeStorageKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `data_canvas_layout_mode-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  // Widget 配置存储 key
  const widgetSettingsStorageKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `${WIDGET_SETTINGS_PREFIX}-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  // Widget 配置状态
  const [widgetSettings, setWidgetSettings] = useState<WidgetSettings>({});

  // 加载已保存的 Widget 配置
  useEffect(() => {
    if (!widgetSettingsStorageKey) return;
    const stored = readWidgetSettings(widgetSettingsStorageKey);
    if (stored) {
      setWidgetSettings(stored);
    }
  }, [widgetSettingsStorageKey]);

  // 保存 Widget 配置
  const saveWidgetSettings = useCallback(
    (newSettings: WidgetSettings) => {
      setWidgetSettings(newSettings);
      if (widgetSettingsStorageKey) {
        writeWidgetSettings(widgetSettingsStorageKey, newSettings);
      }
    },
    [widgetSettingsStorageKey],
  );

  // 加载已保存的字段分类映射
  const savedCategoryMap = useMemo<FieldCategoryMap>(() => {
    if (!categoryMapStorageKey || typeof localStorage === 'undefined') return {};
    try {
      const data = localStorage.getItem(categoryMapStorageKey);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  }, [categoryMapStorageKey]);

  // 加载已保存的布局模式
  const savedLayoutMode = useMemo<LayoutMode>(() => {
    if (!layoutModeStorageKey || typeof localStorage === 'undefined') return 'three-column';
    try {
      const data = localStorage.getItem(layoutModeStorageKey);
      return data ? (data as LayoutMode) : 'three-column';
    } catch {
      return 'three-column';
    }
  }, [layoutModeStorageKey]);

  // 保存字段分类映射
  const handleSaveCategoryMap = useCallback(
    (categoryMap: FieldCategoryMap) => {
      if (!categoryMapStorageKey || typeof localStorage === 'undefined') return;
      try {
        localStorage.setItem(categoryMapStorageKey, JSON.stringify(categoryMap));
      } catch (e) {
        console.warn('Failed to save category map:', e);
      }
    },
    [categoryMapStorageKey],
  );

  // 保存布局模式
  const handleSaveLayoutMode = useCallback(
    (layoutMode: LayoutMode) => {
      if (!layoutModeStorageKey || typeof localStorage === 'undefined') return;
      try {
        localStorage.setItem(layoutModeStorageKey, layoutMode);
      } catch (e) {
        console.warn('Failed to save layout mode:', e);
      }
    },
    [layoutModeStorageKey],
  );

  // 加载共享布局列表
  const loadSharedLayouts = useCallback(async () => {
    if (!currentProject?.id || !currentUser?.id) return;
    try {
      const token = tokenManager.getAccessToken();
      const res = await fetch(`/api/projects/${currentProject.id}/shared-layouts`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setSharedLayouts(data);
        // 检查当前用户是否已共享
        const myLayout = data.find((l: any) => l.userId === currentUser.id);
        setIsLayoutShared(!!myLayout);
      }
    } catch (e) {
      console.error('Failed to load shared layouts:', e);
    }
  }, [currentProject?.id, currentUser?.id]);

  // 初始化加载共享布局
  useEffect(() => {
    loadSharedLayouts();
  }, [loadSharedLayouts]);

  // 共享/取消共享布局
  const handleToggleShare = async () => {
    if (!currentProject?.id || !currentUser?.id || !layoutStorageKey || !containerStorageKey) return;
    if (isSharing) return; // 防止重复点击

    setIsSharing(true);

    if (isLayoutShared) {
      // 取消共享
      try {
        const token = tokenManager.getAccessToken();
        const res = await fetch(`/api/projects/${currentProject.id}/shared-layouts`, {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          setIsLayoutShared(false);
          notify.success('已取消共享布局');
          await loadSharedLayouts();
        } else {
          throw new Error('取消失败');
        }
      } catch {
        notify.error('取消共享失败');
      }
    } else {
      // 共享布局
      const layout = readLayoutStorage(layoutStorageKey) || {};
      const containers = readContainersStorage(containerStorageKey) || [];
      const fields = (currentProject?.fields || []).map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        componentType: f.componentType,
        options: f.config?.options || [],
        config: f.config || {},
      }));

      try {
        const token = tokenManager.getAccessToken();
        const res = await fetch(`/api/projects/${currentProject.id}/shared-layouts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            userName: currentUser.name,
            layoutData: { fields, layout, containers },
          }),
        });
        if (res.ok) {
          setIsLayoutShared(true);
          notify.success('布局已共享');
          await loadSharedLayouts();
        } else {
          throw new Error('共享失败');
        }
      } catch {
        notify.error('共享布局失败');
      }
    }

    setIsSharing(false);
  };

  // Apply filters to determine available rows
  const filteredRows = useMemo(() => {
    if (!currentProject) return [];
    const filters = filterState[currentProject.id] || [];
    if (filters.length === 0) return currentProject.data;

    return currentProject.data.filter((row) => {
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
  // 当存在筛选条件时，仅当 selectedRowId 在筛选结果中才恢复它
  // 这样可以避免筛选条件与上次查看位置的冲突
  const activeRowId = useMemo(() => {
    if (!currentProject) return undefined;

    const filters = filterState[currentProject.id] || [];
    const hasFilters = filters.length > 0;

    if (selectedRowId) {
      if (hasFilters) {
        // 有筛选条件时：只有当 selectedRowId 在筛选结果中才使用它
        if (filteredRows.some((r) => r.id === selectedRowId)) {
          return selectedRowId;
        }
        // selectedRowId 不在筛选结果中，使用筛选后第一条
        return filteredRows[0]?.id;
      } else {
        // 无筛选条件时：只要 selectedRowId 在完整数据中存在就使用它
        if (currentProject.data.some((r) => r.id === selectedRowId)) {
          return selectedRowId;
        }
      }
    }

    // 没有 selectedRowId 或不满足上述条件，使用筛选后的第一行
    return filteredRows[0]?.id;
  }, [selectedRowId, currentProject, filteredRows, filterState]);

  const selectedRow = currentProject?.data.find((row) => row.id === activeRowId);

  // 分享状态
  const [isCreatingPublicShare, setIsCreatingPublicShare] = useState(false);

  // 复制当前页链接（项目内分享）
  const handleCopyPageLink = useCallback(async () => {
    if (!currentProject || !activeRowId) return;

    const baseUrl = window.location.origin;
    const link = `${baseUrl}/${currentProject.id}?mode=review&row=${activeRowId}`;

    try {
      await navigator.clipboard.writeText(link);
      notify.success('链接已复制到剪贴板');
    } catch {
      notify.error('复制失败，请手动复制');
      console.error('Failed to copy link:', link);
    }
  }, [currentProject, activeRowId]);

  // 创建公开分享链接
  const handleCreatePublicShare = useCallback(async () => {
    if (!currentProject || !activeRowId) return;

    setIsCreatingPublicShare(true);
    try {
      const result = await publicShareApi.create(currentProject.id, activeRowId);

      // 尝试复制到剪贴板
      try {
        await navigator.clipboard.writeText(result.url);
        notify.success('公开链接已复制到剪贴板');
      } catch (clipboardError) {
        // 剪贴板失败时（非 HTTPS 环境等），使用旧版 API 或提示手动复制
        console.warn('Clipboard API failed, trying fallback:', clipboardError);

        // 尝试 execCommand 作为 fallback
        const textArea = document.createElement('textarea');
        textArea.value = result.url;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.select();

        try {
          const success = document.execCommand('copy');
          if (success) {
            notify.success('公开链接已复制到剪贴板');
          } else {
            notify.info(`分享链接: ${result.url}`);
          }
        } catch {
          notify.info(`分享链接: ${result.url}`);
        } finally {
          document.body.removeChild(textArea);
        }
      }
    } catch (error) {
      notify.error('创建分享链接失败');
      console.error('Failed to create public share:', error);
    } finally {
      setIsCreatingPublicShare(false);
    }
  }, [currentProject, activeRowId]);

  const currentView = currentProject?.views.find((v) => v.id === currentProject.currentView);
  const visibleFields = useMemo(() => {
    if (!currentProject) return [];
    return currentView
      ? currentProject.fields.filter((f) => currentView.visibleFields.includes(f.id))
      : currentProject.fields;
  }, [currentProject, currentView]);

  const layoutStorageKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `${LAYOUT_STORAGE_PREFIX}-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  // 容器存储 key
  const containerStorageKey = useMemo(() => {
    if (!currentProject) return null;
    const userId = currentUser?.id || 'guest';
    return `${CONTAINER_STORAGE_PREFIX}-${currentProject.id}-${userId}`;
  }, [currentProject, currentUser?.id]);

  // 键盘快捷键：撤回/前进
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 忽略输入框内的快捷键
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;

      if (ctrlOrCmd && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoCellChange();
      } else if (ctrlOrCmd && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        redoCellChange();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undoCellChange, redoCellChange]);

  // 容器状态
  const [containers, setContainers] = useState<CanvasContainer[]>([]);

  // 注意：容器加载已合并到强制布局加载逻辑中

  // 同步共享布局到服务器（当已开启共享时）
  const syncSharedLayout = useCallback(
    async (newContainers?: CanvasContainer[]) => {
      if (!isLayoutShared || !currentProject?.id || !currentUser?.id || !layoutStorageKey || !containerStorageKey)
        return;

      const layout = readLayoutStorage(layoutStorageKey) || {};
      const containersToSync = newContainers || containers;
      const fields = (currentProject?.fields || []).map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        componentType: f.componentType,
        options: f.config?.options || [],
        config: f.config || {},
      }));

      try {
        const token = tokenManager.getAccessToken();
        await fetch(`/api/projects/${currentProject.id}/shared-layouts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            userName: currentUser.name,
            layoutData: { fields, layout, containers: containersToSync },
          }),
        });
      } catch (e) {
        console.warn('Failed to sync shared layout:', e);
      }
    },
    [
      isLayoutShared,
      currentProject?.id,
      currentProject?.fields,
      currentUser?.id,
      currentUser?.name,
      layoutStorageKey,
      containerStorageKey,
      containers,
    ],
  );

  // 保存容器
  const saveContainers = useCallback(
    (newContainers: CanvasContainer[]) => {
      setContainers(newContainers);
      if (containerStorageKey) {
        writeContainersStorage(containerStorageKey, newContainers);
      }
      // 如果已开启共享，自动同步到服务器
      syncSharedLayout(newContainers);
    },
    [containerStorageKey, syncSharedLayout],
  );

  // 通用布局导入处理函数：支持跨项目字段名称映射
  const importLayoutData = useCallback(
    (data: any, sourceName?: string) => {
      if (!currentProject || !layoutStorageKey || !containerStorageKey) {
        notify.error('导入失败');
        return false;
      }

      try {
        const importedFields = data.fields || [];
        const currentFields = currentProject.fields || [];

        // 创建字段名称 -> 新字段ID 的映射
        const fieldNameToNewId: Record<string, string> = {};
        currentFields.forEach((f) => {
          fieldNameToNewId[f.name] = f.id;
        });

        // 创建旧字段ID -> 新字段ID 的映射（通过名称匹配）
        const oldIdToNewId: Record<string, string> = {};
        importedFields.forEach((imported: any) => {
          const newId = fieldNameToNewId[imported.name];
          if (newId) {
            oldIdToNewId[imported.id] = newId;
          }
        });

        // 更新匹配字段的属性配置（type, componentType, config, width, isPinned）
        // 注意：保护现有的 config 配置，避免被空配置覆盖
        if (importedFields.length > 0) {
          currentFields.forEach((f) => {
            const imported = importedFields.find((ff: any) => ff.name === f.name);
            if (imported) {
              const updates: any = {};

              // 只在导入的 type 有值时更新
              if (imported.type) {
                updates.type = imported.type;
              }

              // 只在导入的 componentType 有值时更新
              if (imported.componentType) {
                updates.componentType = imported.componentType;
              }

              // 配置合并策略：只有导入的 config 有实际内容时才合并/覆盖
              // 如果导入的 config 为空对象，保留原有配置
              const importedConfig = imported.config || {};
              const hasImportedConfig = Object.keys(importedConfig).length > 0;
              if (hasImportedConfig) {
                // 合并配置：保留原有配置中导入数据没有的字段
                const currentConfig = f.config || {};
                updates.config = { ...currentConfig, ...importedConfig };
              }

              // 同步宽度（如果有）
              if (imported.width !== undefined) {
                updates.width = imported.width;
              }
              // 同步固定状态（如果有）
              if (imported.isPinned !== undefined) {
                updates.isPinned = imported.isPinned;
              }

              // 只在有实际更新时才调用
              if (Object.keys(updates).length > 0) {
                updateFieldDefinition(f.id, updates);
              }
            }
          });
        }

        // 转换 layout 中的字段 ID
        const newLayout: Record<string, any> = {};
        const oldLayout = data.layout || {};
        Object.entries(oldLayout).forEach(([oldKey, value]) => {
          const newId = oldIdToNewId[oldKey];
          if (newId) {
            newLayout[newId] = value;
          } else if (oldKey.startsWith('container-')) {
            // 容器布局保持不变
            newLayout[oldKey] = value;
          }
        });

        // 转换 containers 中的字段引用
        // 边界优化：清理无效的容器嵌套关系，防止孤儿容器
        const containerIds = new Set((data.containers || []).map((c: CanvasContainer) => c.id));

        const newContainers: CanvasContainer[] = (data.containers || []).map((container: CanvasContainer) => {
          // 验证父容器是否存在，不存在则清除引用（使其成为顶层容器）
          const validParentId =
            container.parentContainerId && containerIds.has(container.parentContainerId)
              ? container.parentContainerId
              : undefined;

          // 过滤无效的子容器引用
          const validChildIds = (container.childContainerIds || []).filter((id) => containerIds.has(id));
          const validChildLayouts = (container.childContainerLayouts || []).filter((l) =>
            containerIds.has(l.containerId),
          );

          return {
            ...container,
            parentContainerId: validParentId,
            childContainerIds: validChildIds.length > 0 ? validChildIds : undefined,
            childContainerLayouts: validChildLayouts.length > 0 ? validChildLayouts : undefined,
            // 转换 fieldIds
            fieldIds: container.fieldIds.map((oldId) => oldIdToNewId[oldId]).filter(Boolean) as string[],
            // 转换 fieldLayouts
            fieldLayouts: container.fieldLayouts
              ?.map((fl) => {
                const newId = oldIdToNewId[fl.fieldId];
                return newId ? { ...fl, fieldId: newId } : null;
              })
              .filter(Boolean) as ContainerFieldLayout[] | undefined,
          };
        });

        // 保存并应用
        writeLayoutStorage(layoutStorageKey, newLayout);
        writeContainersStorage(containerStorageKey, newContainers);
        setUserLayoutSnapshot(newLayout);
        setContainers(newContainers);

        const msg = sourceName ? `已导入 ${sourceName} 的布局` : '布局已导入';
        notify.success(msg);
        return true;
      } catch (e) {
        console.error('Import layout error:', e);
        notify.error('导入失败');
        return false;
      }
    },
    [currentProject, layoutStorageKey, containerStorageKey, updateFieldDefinition],
  );

  // 从共享布局导入
  const handleImportFromShared = useCallback(
    (sharedLayout: any) => {
      const success = importLayoutData(sharedLayout.layoutData, sharedLayout.userName);
      if (success) {
        setShowImportDialog(false);
      }
    },
    [importLayoutData],
  );

  // 应用布局生成器生成的布局
  const handleApplyGeneratedLayout = useCallback(
    (layoutData: CanvasLayoutExport) => {
      importLayoutData(layoutData, '布局生成器');
    },
    [importLayoutData],
  );

  // 添加容器
  const handleAddContainer = () => {
    const newContainer: CanvasContainer = {
      id: `container-${Date.now()}`,
      name: `容器 ${containers.length + 1}`,
      layout: {
        x: 0,
        y: 0,
        w: 12,
        h: 4,
      },
      fieldIds: [],
      scrollDirection: 'horizontal',
      innerLayout: 'row',
      style: {
        gap: 12,
        padding: 12,
        borderRadius: 8,
      },
    };
    saveContainers([...containers, newContainer]);
    notify.success('已添加布局容器');
  };

  // 更新容器
  const handleUpdateContainer = (updatedContainer: CanvasContainer) => {
    const newContainers = containers.map((c) => (c.id === updatedContainer.id ? updatedContainer : c));
    saveContainers(newContainers);
  };

  // 删除容器
  const handleDeleteContainer = (containerId: string) => {
    const containerToDelete = containers.find((c) => c.id === containerId);
    if (!containerToDelete) return;

    // 收集所有需要释放的子容器 ID（递归）
    const getDescendantIds = (id: string): string[] => {
      const container = containers.find((c) => c.id === id);
      if (!container?.childContainerIds?.length) return [];
      const descendants: string[] = [];
      for (const childId of container.childContainerIds) {
        descendants.push(childId);
        descendants.push(...getDescendantIds(childId));
      }
      return descendants;
    };

    const descendantIds = getDescendantIds(containerId);
    const idsToRemove = new Set([containerId, ...descendantIds]);

    // 如果被删除的容器有父容器，从父容器中移除引用
    let newContainers = containers;
    if (containerToDelete.parentContainerId) {
      newContainers = containers.map((c) => {
        if (c.id === containerToDelete.parentContainerId) {
          return {
            ...c,
            childContainerIds: (c.childContainerIds || []).filter((id) => id !== containerId),
            childContainerLayouts: (c.childContainerLayouts || []).filter((l) => l.containerId !== containerId),
          };
        }
        return c;
      });
    }

    // 释放所有孤儿子容器：将它们变为顶层容器而非删除
    // 这样用户不会丢失数据，只是需要重新整理布局
    const orphanedChildren = containers.filter((c) => c.parentContainerId === containerId && !idsToRemove.has(c.id));

    // 过滤被删除的容器，同时清理孤儿容器的父引用
    const finalContainers = newContainers
      .filter((c) => !idsToRemove.has(c.id))
      .map((c) => {
        // 孤儿子容器升级为顶层容器
        if (orphanedChildren.some((o) => o.id === c.id)) {
          return { ...c, parentContainerId: undefined };
        }
        return c;
      });

    saveContainers(finalContainers);

    const deletedCount = idsToRemove.size;
    const orphanCount = orphanedChildren.length;
    if (orphanCount > 0) {
      notify.success(`已删除 ${deletedCount - orphanCount} 个容器，${orphanCount} 个子容器已释放为独立容器`);
    } else {
      notify.success('已删除容器');
    }
  };

  // 从容器中移除字段
  const handleRemoveFieldFromContainer = (containerId: string, fieldId: string) => {
    const newContainers = containers.map((c) => {
      if (c.id === containerId) {
        return { ...c, fieldIds: c.fieldIds.filter((id) => id !== fieldId) };
      }
      return c;
    });
    saveContainers(newContainers);
  };

  // 添加子容器
  const handleAddChildContainer = (parentContainerId: string) => {
    const parentContainer = containers.find((c) => c.id === parentContainerId);
    if (!parentContainer) return;

    const childId = `container-${Date.now()}`;
    const newChild: CanvasContainer = {
      id: childId,
      name: `子容器 ${(parentContainer.childContainerIds?.length || 0) + 1}`,
      layout: { x: 0, y: 0, w: 6, h: 3 },
      fieldIds: [],
      scrollDirection: 'horizontal',
      innerLayout: 'row',
      style: { gap: 8, padding: 8, borderRadius: 6 },
      parentContainerId,
    };

    // 更新父容器的子容器列表
    const updatedParent = {
      ...parentContainer,
      childContainerIds: [...(parentContainer.childContainerIds || []), childId],
    };

    const newContainers = containers.map((c) => (c.id === parentContainerId ? updatedParent : c));
    saveContainers([...newContainers, newChild]);
    notify.success('已添加子容器');
  };

  // 移除子容器
  const handleRemoveChildContainer = (parentContainerId: string, childContainerId: string) => {
    // 从父容器中移除子容器引用
    const newContainers = containers
      .map((c) => {
        if (c.id === parentContainerId) {
          return {
            ...c,
            childContainerIds: (c.childContainerIds || []).filter((id) => id !== childContainerId),
            childContainerLayouts: (c.childContainerLayouts || []).filter((l) => l.containerId !== childContainerId),
          };
        }
        return c;
      })
      // 移除子容器本身（包括递归子容器）
      .filter((c) => c.id !== childContainerId && c.parentContainerId !== childContainerId);

    saveContainers(newContainers);
    notify.success('已移除子容器');
  };

  // 容器拖放到另一个容器中（成为子容器）
  const handleContainerDrop = (targetContainerId: string, droppedContainerId: string) => {
    if (targetContainerId === droppedContainerId) return;

    const targetContainer = containers.find((c) => c.id === targetContainerId);
    const droppedContainer = containers.find((c) => c.id === droppedContainerId);
    if (!targetContainer || !droppedContainer) return;

    // 防止循环嵌套
    if (droppedContainer.childContainerIds?.includes(targetContainerId)) {
      notify.error('无法将父容器拖入子容器');
      return;
    }

    // 更新容器关系
    const newContainers = containers.map((c) => {
      if (c.id === targetContainerId) {
        return {
          ...c,
          childContainerIds: [...(c.childContainerIds || []), droppedContainerId],
        };
      }
      if (c.id === droppedContainerId) {
        return {
          ...c,
          parentContainerId: targetContainerId,
        };
      }
      // 如果之前有父容器，从父容器中移除
      if (c.childContainerIds?.includes(droppedContainerId)) {
        return {
          ...c,
          childContainerIds: c.childContainerIds.filter((id) => id !== droppedContainerId),
        };
      }
      return c;
    });

    saveContainers(newContainers);
  };

  // 将字段添加到容器
  const handleFieldDropToContainer = (containerId: string, fieldId: string) => {
    // 先从其他容器中移除
    const newContainers = containers.map((c) => {
      if (c.id === containerId) {
        // 添加到目标容器
        if (!c.fieldIds.includes(fieldId)) {
          return { ...c, fieldIds: [...c.fieldIds, fieldId] };
        }
        return c;
      } else {
        // 从其他容器中移除
        return { ...c, fieldIds: c.fieldIds.filter((id) => id !== fieldId) };
      }
    });
    saveContainers(newContainers);
    notify.success('已添加到容器');
  };

  // 批量将字段添加到容器
  const handleAddFieldsToContainer = useCallback(
    (containerId: string, fieldIds: string[]) => {
      const newContainers = containers.map((c) => {
        if (c.id === containerId) {
          // 添加到目标容器（去重）
          const newFieldIds = [...c.fieldIds];
          fieldIds.forEach((id) => {
            if (!newFieldIds.includes(id)) {
              newFieldIds.push(id);
            }
          });
          return { ...c, fieldIds: newFieldIds };
        } else {
          // 从其他容器中移除这些字段
          return { ...c, fieldIds: c.fieldIds.filter((id) => !fieldIds.includes(id)) };
        }
      });
      saveContainers(newContainers);
      notify.success(`已添加 ${fieldIds.length} 个字段到容器`);
    },
    [containers, saveContainers],
  );

  // 右键菜单处理 - 画布顶层字段
  const handleFieldContextMenu = useCallback(
    (e: React.MouseEvent, fieldId: string) => {
      // 只有存在容器时才显示右键菜单
      if (containers.length === 0) return;
      e.preventDefault();
      setContextMenu({ x: e.clientX, y: e.clientY, fieldId });
    },
    [containers.length],
  );

  // 右键菜单处理 - 容器内字段（添加到子容器）
  const handleContainerFieldContextMenu = useCallback(
    (e: React.MouseEvent, fieldId: string, sourceContainerId: string) => {
      const sourceContainer = containers.find((c) => c.id === sourceContainerId);
      // 只有容器有子容器时才显示右键菜单
      if (!sourceContainer || !sourceContainer.childContainerIds?.length) return;
      e.preventDefault();
      setContextMenu({ x: e.clientX, y: e.clientY, fieldId, sourceContainerId });
    },
    [containers],
  );

  // 关闭右键菜单
  const closeContextMenu = useCallback(() => {
    setContextMenu(null);
  }, []);

  // 点击其他地方关闭菜单
  useEffect(() => {
    const handleClick = () => closeContextMenu();
    if (contextMenu) {
      document.addEventListener('click', handleClick);
      return () => document.removeEventListener('click', handleClick);
    }
  }, [contextMenu, closeContextMenu]);

  // 获取不在任何容器中的字段
  const fieldsInContainers = useMemo(() => {
    const ids = new Set<string>();
    containers.forEach((c) => c.fieldIds.forEach((id) => ids.add(id)));
    return ids;
  }, [containers]);

  // 顶层容器（没有 parentContainerId 的）
  const topLevelContainers = useMemo(() => {
    return containers.filter((c) => !c.parentContainerId);
  }, [containers]);

  const standaloneFields = useMemo(() => {
    return visibleFields.filter((f) => !fieldsInContainers.has(f.id));
  }, [visibleFields, fieldsInContainers]);

  // 重置布局快照（项目切换时）
  useEffect(() => {
    setUserLayoutSnapshot({});
    setIsEnforcedMode(false);
  }, [currentProject?.id]);

  // ============ 强制布局加载逻辑 ============
  // 优先级：强制布局 > 本地缓存
  useEffect(() => {
    if (!currentProject || !layoutStorageKey || !containerStorageKey) return;

    // 检查是否有强制布局
    const enforced = currentProject.enforcedLayout;
    const enforcedEnabled = currentProject.enforcedLayoutEnabled;

    if (enforcedEnabled && enforced) {
      // 使用强制布局
      setIsEnforcedMode(true);

      // 应用强制布局的字段位置（通过名称映射）
      const currentFields = currentProject.fields || [];
      const enforcedFields = enforced.fields || [];

      // 创建名称到当前字段ID的映射
      const nameToCurrentId: Record<string, string> = {};
      currentFields.forEach((f) => {
        nameToCurrentId[f.name] = f.id;
      });

      // 创建旧ID到新ID的映射
      const oldIdToNewId: Record<string, string> = {};
      enforcedFields.forEach((ef: any) => {
        const newId = nameToCurrentId[ef.name];
        if (newId) {
          oldIdToNewId[ef.id] = newId;
        }
      });

      // 转换布局数据
      const enforcedLayout = enforced.layout || {};
      const newSnapshot: LayoutSnapshot = {};
      Object.entries(enforcedLayout).forEach(([oldId, pos]: [string, any]) => {
        const newId = oldIdToNewId[oldId] || oldId;
        // 只应用当前项目存在的字段
        if (currentFields.some((f) => f.id === newId)) {
          newSnapshot[newId] = pos;
        }
      });
      setUserLayoutSnapshot(newSnapshot);

      // 转换容器数据
      const enforcedContainers = (enforced.containers || []).map((c: any) => ({
        ...c,
        fieldIds: (c.fieldIds || [])
          .map((oldId: string) => oldIdToNewId[oldId] || oldId)
          .filter((id: string) => currentFields.some((f) => f.id === id)),
      }));
      setContainers(enforcedContainers);

      return; // 使用强制布局，不读取本地缓存
    }

    // 没有强制布局，使用本地缓存
    setIsEnforcedMode(false);

    // 加载本地布局
    const stored = readLayoutStorage(layoutStorageKey);
    if (stored) {
      setUserLayoutSnapshot((prev) => {
        const next = { ...prev } as LayoutSnapshot;
        let changed = false;
        Object.entries(stored).forEach(([fieldId, position]) => {
          if (
            next[fieldId]?.x === position.x &&
            next[fieldId]?.y === position.y &&
            next[fieldId]?.w === position.w &&
            next[fieldId]?.h === position.h
          ) {
            return;
          }
          next[fieldId] = position;
          changed = true;
        });
        return changed ? next : prev;
      });
    }

    // 加载本地容器
    const storedContainers = readContainersStorage(containerStorageKey);
    if (storedContainers) {
      setContainers(storedContainers);
    }
  }, [
    currentProject?.id,
    currentProject?.enforcedLayout,
    currentProject?.enforcedLayoutEnabled,
    currentProject?.fields,
    layoutStorageKey,
    containerStorageKey,
  ]);

  // ============ 发布到项目（强制布局）控制函数 ============

  // 发布布局到项目（仅 Owner 可用）
  const handlePublishLayout = useCallback(async () => {
    if (!currentProject?.id || !currentUser?.id || !isOwner) return;
    if (isTogglingEnforced) return;

    setIsTogglingEnforced(true);

    try {
      const layout = readLayoutStorage(layoutStorageKey!) || userLayoutSnapshot;
      const currentContainers = containers;
      const fields = (currentProject.fields || []).map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        componentType: f.componentType,
        options: f.config?.options || [],
        config: f.config || {},
      }));

      const token = tokenManager.getAccessToken();
      const res = await fetch(`/api/projects/${currentProject.id}/enforced-layout`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          enabled: true,
          layout,
          containers: currentContainers,
          fields,
          userName: currentUser.name,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        console.error('Publish layout API error:', res.status, errorData);
        throw new Error(errorData.error || '发布失败');
      }

      setIsEnforcedMode(true);
      notify.success('布局已发布到项目，所有成员将使用此布局');
    } catch (e) {
      console.error('Publish layout error:', e);
      notify.error('发布布局失败');
    } finally {
      setIsTogglingEnforced(false);
    }
  }, [
    currentProject?.id,
    currentProject?.fields,
    currentUser?.id,
    currentUser?.name,
    isOwner,
    isTogglingEnforced,
    layoutStorageKey,
    userLayoutSnapshot,
    containers,
  ]);

  // 取消发布（仅 Owner 可用）
  const handleUnpublishLayout = useCallback(async () => {
    if (!currentProject?.id || !currentUser?.id || !isOwner) return;
    if (isTogglingEnforced) return;

    setIsTogglingEnforced(true);

    try {
      const token = tokenManager.getAccessToken();
      const res = await fetch(`/api/projects/${currentProject.id}/enforced-layout`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!res.ok) throw new Error('取消发布失败');

      setIsEnforcedMode(false);
      notify.success('已取消发布，成员将使用各自本地布局');
    } catch (e) {
      console.error('Unpublish layout error:', e);
      notify.error('取消发布失败');
    } finally {
      setIsTogglingEnforced(false);
    }
  }, [currentProject?.id, currentUser?.id, isOwner, isTogglingEnforced]);

  // 获取发布时间（从 enforcedLayout 中提取）
  const publishedAt = useMemo(() => {
    if (!currentProject?.enforcedLayout || !currentProject?.enforcedLayoutEnabled) return null;
    const layout = currentProject.enforcedLayout as any;
    return layout?.updatedAt ? new Date(layout.updatedAt) : null;
  }, [currentProject?.enforcedLayout, currentProject?.enforcedLayoutEnabled]);

  // 格式化发布时间
  const formatPublishedTime = (date: Date | null) => {
    if (!date) return '';
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes} 分钟前`;
    if (hours < 24) return `${hours} 小时前`;
    if (days < 7) return `${days} 天前`;
    return date.toLocaleDateString('zh-CN');
  };

  // Convert field layouts to react-grid-layout format
  const layout: Layout[] = useMemo(() => {
    return visibleFields.map((field) => {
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

  const syncSnapshotWithLayout = useCallback((items: Layout[]) => {
    setUserLayoutSnapshot((prev) => {
      const next = { ...prev } as LayoutSnapshot;
      let changed = false;

      items.forEach((item) => {
        const existing = next[item.i];
        if (
          !existing ||
          existing.x !== item.x ||
          existing.y !== item.y ||
          existing.w !== item.w ||
          existing.h !== item.h
        ) {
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
        return { w: 8, h: 6 }; // 图片需要较大展示区域
      case 'image-gallery':
        return { w: 12, h: 6 }; // 多图需要更宽的展示区域
      case 'video-player':
        return { w: 12, h: 6 }; // 视频需要更宽
      case 'audio-player':
        return { w: 8, h: 4 }; // 音频播放器（带波形图）
      case 'iframe-embed':
        return { w: 6, h: 24 }; // iframe 需要最大空间
      case 'html-viewer':
        return { w: 8, h: 24 }; // HTML 渲染需要较宽区域
      case 'attachment-uploader':
        return { w: 8, h: 8 }; // 文件附件区域
      case 'markdown-editor':
        return { w: 6, h: 12 }; // markdown 宽度优先
      case 'textarea':
        return { w: 8, h: 4 }; // 多行文本中等
      case 'json-editor':
        return { w: 6, h: 12 }; // JSON 编辑器需要宽度
      case 'input':
        return { w: 4, h: 2 }; // input单行输入框文本紧凑
      case 'number-input':
      case 'select':
      case 'multi-select':
      case 'assignee-select':
      default:
        return { w: 8, h: 3 }; // 单行输入/选择类紧凑
    }
  }, []);

  // 智能布局算法：根据字段类型自适应排列
  const calculateSmartLayout = useCallback(
    (fields: FieldDefinition[]): LayoutSnapshot => {
      const maxCols = 24;
      const snapshot: LayoutSnapshot = {};

      // 按类型分组，大组件优先排列
      const sortedFields = [...fields].sort((a, b) => {
        const sizeA = getRecommendedSize(a);
        const sizeB = getRecommendedSize(b);
        // 宽度大的优先，然后按高度
        return sizeB.w * sizeB.h - sizeA.w * sizeA.h;
      });

      // 使用简单的行扫描算法放置
      const rows: Array<{ y: number; maxH: number; usedWidth: number }> = [{ y: 0, maxH: 0, usedWidth: 0 }];

      sortedFields.forEach((field) => {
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
      fields.forEach((field) => {
        result[field.id] = snapshot[field.id];
      });

      return result;
    },
    [getRecommendedSize],
  );

  // 自动保存布局（debounce 1 秒）
  useEffect(() => {
    if (!layoutStorageKey || Object.keys(userLayoutSnapshot).length === 0) return;

    // 检查是否有实际变化
    const snapshotJson = JSON.stringify(userLayoutSnapshot);
    if (snapshotJson === lastSavedSnapshotRef.current) return;

    // 清除之前的定时器
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    // 设置新的 debounce 定时器（1秒后自动保存）
    autoSaveTimerRef.current = setTimeout(() => {
      const snapshot: LayoutSnapshot = {};
      visibleFields.forEach((field) => {
        const current = userLayoutSnapshot[field.id] || {
          x: field.layout?.x ?? 0,
          y: field.layout?.y ?? 0,
          w: field.layout?.w ?? 4,
          h: field.layout?.h ?? 4,
        };
        snapshot[field.id] = current;
      });

      setSaveStatus('saving');
      writeLayoutStorage(layoutStorageKey, snapshot);
      lastSavedSnapshotRef.current = JSON.stringify(snapshot);

      // 短暂显示 saving 后切换到 saved
      setTimeout(() => {
        setSaveStatus('saved');
        // 2秒后恢复 idle
        setTimeout(() => setSaveStatus('idle'), 2000);
      }, 300);
    }, 1000);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [userLayoutSnapshot, layoutStorageKey, visibleFields]);

  const handleSaveLayout = () => {
    if (!layoutStorageKey) return;

    const snapshot: LayoutSnapshot = {};
    visibleFields.forEach((field) => {
      const current = userLayoutSnapshot[field.id] || {
        x: field.layout?.x ?? 0,
        y: field.layout?.y ?? 0,
        w: field.layout?.w ?? 4,
        h: field.layout?.h ?? 4,
      };
      snapshot[field.id] = current;
    });

    // 保存到 localStorage（每个用户独立的本地存储）
    writeLayoutStorage(layoutStorageKey, snapshot);
    lastSavedSnapshotRef.current = JSON.stringify(snapshot);
    setUserLayoutSnapshot((prev) => ({ ...prev, ...snapshot }));

    // 如果已开启共享，同步到服务器
    syncSharedLayout();

    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 2000);
  };

  // 防抖保存布局变化 - 只在拖拽/调整结束后保存
  const handleLayoutChange = useCallback(
    (newLayout: Layout[]) => {
      if (!newLayout || newLayout.length === 0) {
        return;
      }

      // 分离容器和字段的布局
      const containerLayouts = newLayout.filter((l) => l.i.startsWith('container-'));
      const fieldLayouts = newLayout.filter((l) => !l.i.startsWith('container-'));

      // 更新容器布局
      if (containerLayouts.length > 0) {
        const updatedContainers = containers.map((c) => {
          const layoutItem = containerLayouts.find((l) => l.i === c.id);
          if (layoutItem) {
            return {
              ...c,
              layout: {
                x: layoutItem.x,
                y: layoutItem.y,
                w: layoutItem.w,
                h: layoutItem.h,
              },
            };
          }
          return c;
        });
        // 检查是否有变化
        const hasContainerChange = updatedContainers.some((c, i) => {
          const orig = containers[i];
          return (
            c.layout.x !== orig.layout.x ||
            c.layout.y !== orig.layout.y ||
            c.layout.w !== orig.layout.w ||
            c.layout.h !== orig.layout.h
          );
        });
        if (hasContainerChange) {
          saveContainers(updatedContainers);
        }
      }

      syncSnapshotWithLayout(fieldLayouts);

      if (viewMode === 'review') {
        return;
      }

      if (layoutUpdateTimer.current) {
        clearTimeout(layoutUpdateTimer.current);
      }

      layoutUpdateTimer.current = setTimeout(() => {
        fieldLayouts.forEach((item) => {
          const field = currentProject?.fields.find((f) => f.id === item.i);
          if (field) {
            const currentLayout = field.layout;
            const hasChanged =
              !currentLayout ||
              currentLayout.x !== item.x ||
              currentLayout.y !== item.y ||
              currentLayout.w !== item.w ||
              currentLayout.h !== item.h;

            if (hasChanged) {
              updateFieldDefinition(item.i, {
                layout: { x: item.x, y: item.y, w: item.w, h: item.h },
              });
            }
          }
        });
      }, 300);
    },
    [currentProject?.fields, updateFieldDefinition, viewMode, syncSnapshotWithLayout, containers, saveContainers],
  );

  // Handle multiple collisions with intelligent resolution
  // 处理多组件重叠，智能解决冲突
  const resolveMultipleCollisions = useCallback((movedItem: Layout, allItems: Layout[], maxCols: number): Layout[] => {
    const otherItems = allItems.filter((item) => item.i !== movedItem.i);
    const collidingItems = otherItems.filter((item) => checkCollision(movedItem, item));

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
      const currentItems = resolvedItems.filter((item) => item.i !== collidingItem.i);
      const optimalResult = calculateOptimalPosition(collidingItem, currentItems, maxCols);

      // Update the resolved item
      const itemIndex = resolvedItems.findIndex((item) => item.i === collidingItem.i);
      if (itemIndex !== -1) {
        resolvedItems[itemIndex] = optimalResult.position;
      }
    }

    return resolvedItems;
  }, []);

  // Real-time collision detection and resolution during drag
  // 拖拽过程中的实时碰撞检测和解决
  const handleDrag = useCallback(
    (layout: Layout[], oldItem: Layout, newItem: Layout, placeholder: Layout) => {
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
        const otherItems = layout.filter((item) => item.i !== newItem.i);
        const collidingItems = otherItems.filter((item) => checkCollision(newItem, item));

        // Update collision highlights
        setCollisionHighlight(collidingItems.map((item) => item.i));

        if (collidingItems.length > 0) {
          // Real-time collision resolution
          const updatedLayout = layout.map((item) => (item.i === newItem.i ? newItem : item));

          // Resolve collisions in real-time
          const resolvedLayout = resolveMultipleCollisions(newItem, updatedLayout, 24);

          // Apply grid alignment to all affected items immediately
          const gridAlignedLayout = resolvedLayout.map((item) => {
            if (item.i === newItem.i) {
              // Apply grid alignment to the dragging item as well
              return alignToGrid(item);
            } else {
              // Apply grid alignment to collision-resolved items
              return alignToGrid(item);
            }
          });

          // Update field definitions immediately for real-time final effect
          gridAlignedLayout.forEach((item) => {
            const field = currentProject?.fields.find((f) => f.id === item.i);
            if (field) {
              const currentLayout = field.layout;
              const hasChanged =
                !currentLayout ||
                currentLayout.x !== item.x ||
                currentLayout.y !== item.y ||
                currentLayout.w !== item.w ||
                currentLayout.h !== item.h;

              if (hasChanged) {
                updateFieldDefinition(item.i, {
                  layout: { x: item.x, y: item.y, w: item.w, h: item.h },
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
          const field = currentProject?.fields.find((f) => f.id === gridAlignedItem.i);
          if (field) {
            updateFieldDefinition(gridAlignedItem.i, {
              layout: { x: gridAlignedItem.x, y: gridAlignedItem.y, w: gridAlignedItem.w, h: gridAlignedItem.h },
            });
          }

          setDragPreview(null);
          setRealTimeLayout([]);
          syncSnapshotWithLayout([gridAlignedItem]);
        }
      }, 16); // 60fps for smooth real-time updates
    },
    [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode, syncSnapshotWithLayout],
  );

  // Real-time collision detection during resize
  // 调整大小过程中的实时碰撞检测和解决
  const handleResize = useCallback(
    (layout: Layout[], oldItem: Layout, newItem: Layout, placeholder: Layout) => {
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
        const otherItems = layout.filter((item) => item.i !== newItem.i);
        const collidingItems = otherItems.filter((item) => checkCollision(newItem, item));

        // Update collision highlights
        setCollisionHighlight(collidingItems.map((item) => item.i));

        if (collidingItems.length > 0) {
          // Real-time collision resolution for resize operations
          const adjustedItem = calculateGridAlignedPosition(newItem, otherItems, 24, 'resize');

          const updatedLayout = layout.map((item) => (item.i === newItem.i ? adjustedItem : item));

          const resolvedLayout = resolveMultipleCollisions(adjustedItem, updatedLayout, 24);

          // Apply grid alignment and update immediately
          const gridAlignedLayout = resolvedLayout.map(alignToGrid);

          gridAlignedLayout.forEach((item) => {
            const field = currentProject?.fields.find((f) => f.id === item.i);
            if (field) {
              const currentLayout = field.layout;
              const hasChanged =
                !currentLayout ||
                currentLayout.x !== item.x ||
                currentLayout.y !== item.y ||
                currentLayout.w !== item.w ||
                currentLayout.h !== item.h;

              if (hasChanged) {
                updateFieldDefinition(item.i, {
                  layout: { x: item.x, y: item.y, w: item.w, h: item.h },
                });
              }
            }
          });

          setDragPreview(null);
          syncSnapshotWithLayout(gridAlignedLayout);
        } else {
          // No collision, apply grid alignment to resizing item
          const gridAlignedItem = alignToGrid(newItem);
          const field = currentProject?.fields.find((f) => f.id === gridAlignedItem.i);
          if (field) {
            updateFieldDefinition(gridAlignedItem.i, {
              layout: { x: gridAlignedItem.x, y: gridAlignedItem.y, w: gridAlignedItem.w, h: gridAlignedItem.h },
            });
          }
          setDragPreview(null);
          syncSnapshotWithLayout([gridAlignedItem]);
        }
      }, 16); // 60fps for smooth resize updates
    },
    [currentProject?.fields, updateFieldDefinition, resolveMultipleCollisions, viewMode, syncSnapshotWithLayout],
  );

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
  const handleNavigate = useCallback(
    (direction: 'prev' | 'next') => {
      const currentIndex = filteredRows.findIndex((r) => r.id === activeRowId);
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
    },
    [filteredRows, activeRowId],
  );

  // 快捷键：左右方向键切换数据
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 如果焦点在输入框、文本域或可编辑元素内，不触发切换
      const target = e.target as HTMLElement;
      const isEditing =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        target.closest('[contenteditable="true"]');

      if (isEditing) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleNavigate('prev');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNavigate('next');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNavigate]);

  // Early return AFTER all hooks - MUST be after all useState, useEffect, useMemo, useCallback, useRef
  if (!currentProject || !activeRowId || !selectedRow) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 bg-gray-50">
        <div className="text-center">
          <p className="text-lg mb-2">No data available</p>
          <p className="text-sm">
            {currentProject?.data.length
              ? 'No rows match current filters'
              : 'Create a new entity in Build mode to get started'}
          </p>
        </div>
      </div>
    );
  }

  const renderWidget = (field: FieldDefinition) => {
    const value = String(selectedRow[field.id] || '');

    // 检查持久锁定状态
    const { canEditCell, isCellLocked, isLockedByMe } = useAppStore.getState();
    const isPersistentLocked = isCellLocked(activeRowId, field.id);
    const canEdit = canEditCell(activeRowId, field.id);
    const lockedByMe = isLockedByMe(activeRowId, field.id);

    // 带锁保护的变更处理器
    const handleChange = async (newValue: string) => {
      // 先检查持久锁定 - 如果被他人锁定，直接拒绝
      if (isPersistentLocked && !canEdit) {
        notify.warning('此字段已被管理员锁定，无法编辑');
        return;
      }

      try {
        // 尝试获取协作锁
        const result = await collaborationManager.requestCellLock(activeRowId, field.id);
        if (!result.success) {
          notify.warning(`此字段正被 ${result.holder?.name || '其他用户'} 编辑中`);
          return;
        }

        // 执行更新
        updateRowData(activeRowId, field.id, newValue);

        // 延迟释放锁（允许快速连续编辑）
        setTimeout(() => {
          collaborationManager.releaseCellLock(activeRowId, field.id);
        }, 2000);
      } catch (error) {
        // 锁服务不可用，降级处理
        console.warn('[CanvasView] 锁请求失败，降级为无锁模式', error);
        updateRowData(activeRowId, field.id, newValue);
      }
    };

    // 获取字段说明
    const description = field.config?.description;

    // 是否禁用编辑（不可编辑就禁用，包括 viewer 角色和被他人锁定的情况）
    const isDisabled = !canEdit;

    // 渲染具体 Widget
    const widgetContent = (() => {
      switch (field.componentType) {
        case 'image-viewer':
          return <ImageWidget fieldName={field.name} value={value} onChange={handleChange} />;

        case 'image-gallery':
          return <ImageGalleryWidget fieldName={field.name} value={value} onChange={handleChange} />;

        case 'video-player':
          return <VideoWidget fieldName={field.name} value={value} onChange={handleChange} />;

        case 'audio-player':
          return (
            <AudioWidget
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              autoPlay={widgetSettings.audioAutoPlay}
              onAutoPlayChange={(autoPlay) => saveWidgetSettings({ ...widgetSettings, audioAutoPlay: autoPlay })}
            />
          );

        case 'iframe-embed':
          return <IframeWidget fieldName={field.name} value={value} onChange={handleChange} />;

        case 'html-viewer':
          return <HtmlWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;

        case 'attachment-uploader':
          return (
            <AttachmentWidget
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              multiple={true}
              disabled={isDisabled}
              projectId={currentProject?.id}
            />
          );

        case 'markdown-editor': {
          // 高亮数据存储在 row 的 `${fieldId}__highlights` 字段中
          const highlightsFieldKey = `${field.id}__highlights`;
          const highlightsJson = selectedRow ? String(selectedRow[highlightsFieldKey] || '') : '';
          return (
            <MarkdownWidget
              key={`${activeRowId}-${field.id}`} // 切换行时重新挂载组件
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              highlightsJson={highlightsJson}
              onHighlightsChange={(newHighlightsJson) => {
                // 将高亮数据保存到数据库 metadata 字段，利用 WebSocket 同步
                try {
                  const highlights = newHighlightsJson ? JSON.parse(newHighlightsJson) : [];
                  updateCellMetadata(activeRowId, field.id, { highlights });
                } catch (e) {
                  console.error('Failed to parse highlights:', e);
                }
              }}
              disabled={isDisabled}
            />
          );
        }

        case 'json-editor':
          return <JsonWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;

        case 'number-input':
          return <NumberWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;

        case 'select':
          return (
            <SelectWidget
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              options={field.config?.options || []}
              disabled={isDisabled}
            />
          );

        case 'multi-select':
          return (
            <MultiSelectWidget
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              options={field.config?.options || []}
              disabled={isDisabled}
            />
          );

        case 'assignee-select':
          return <AssigneeWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;

        case 'input':
          // 根据字段类型决定渲染组件
          // url 类型使用 UrlWidget
          if (field.type === 'url') {
            return <UrlWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;
          }
          // text 类型使用多行文本组件（支持换行显示）
          // 其他类型使用单行文本组件
          return (
            <TextWidget
              key={`${activeRowId}-${field.id}`}
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              isTextarea={field.type === 'text'}
              disabled={isDisabled}
            />
          );

        case 'textarea':
          // 多行输入框 - 可编辑
          // url 类型使用 UrlWidget（无论 componentType 是什么）
          if (field.type === 'url') {
            return <UrlWidget fieldName={field.name} value={value} onChange={handleChange} disabled={isDisabled} />;
          }
          return (
            <TextWidget
              key={`${activeRowId}-${field.id}`}
              fieldName={field.name}
              value={value}
              onChange={handleChange}
              isTextarea={true}
              disabled={isDisabled}
            />
          );

        default:
          // 默认：只读多行文本展示
          return <ReadonlyTextWidget fieldName={field.name} value={value} />;
      }
    })();

    // 判断是否是可编辑的组件类型
    const isEditableWidget =
      field.componentType &&
      [
        'input',
        'textarea',
        'markdown-editor',
        'json-editor',
        'number-input',
        'select',
        'multi-select',
        'assignee-select',
      ].includes(field.componentType);

    // 使用锁包装器包装可编辑的 Widget
    const wrappedContent = isEditableWidget ? (
      <WidgetLockWrapper rowId={activeRowId} fieldId={field.id}>
        {widgetContent}
      </WidgetLockWrapper>
    ) : (
      widgetContent
    );

    // 如果有说明，显示在字段值下方
    if (description) {
      return (
        <div className="h-full flex flex-col">
          {/* Widget 内容 */}
          <div className="flex-1 min-h-0">{wrappedContent}</div>
          {/* 字段说明提示 - 在底部 */}
          <div className="px-3 py-1.5 bg-amber-50 border-t border-amber-200 rounded-b-lg">
            <p className="text-xs text-amber-700 flex items-center gap-1">
              <Info className="w-3 h-3 flex-shrink-0" />
              <span className="line-clamp-2">{description}</span>
            </p>
          </div>
        </div>
      );
    }

    return wrappedContent;
  };

  return (
    <div className="flex-1 flex flex-col bg-gray-50 overflow-hidden">
      {/* Top Toolbar */}
      <div className="relative h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          {/* Row Navigation */}
          <div className="flex items-center gap-2 border-r pr-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleNavigate('prev')}
              aria-label="上一条"
              className="h-8 w-8 p-0"
              disabled={filteredRows.length <= 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-gray-600 min-w-[80px] text-center">
              {filteredRows.findIndex((r) => r.id === activeRowId) + 1} / {filteredRows.length}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleNavigate('next')}
              aria-label="下一条"
              className="h-8 w-8 p-0"
              disabled={filteredRows.length <= 1}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* 分享按钮 */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <Link2 className="w-4 h-4" />
                分享
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72" align="start">
              <div className="space-y-3">
                <div className="text-sm font-medium">分享当前数据</div>

                {/* 项目内分享 */}
                <div className="p-3 border rounded-lg hover:bg-gray-50 cursor-pointer" onClick={handleCopyPageLink}>
                  <div className="flex items-center gap-2 mb-1">
                    <Users className="w-4 h-4 text-blue-500" />
                    <span className="font-medium text-sm">项目内分享</span>
                  </div>
                  <p className="text-xs text-muted-foreground">复制链接，成员登录后可查看并编辑</p>
                </div>

                {/* 公开分享 */}
                <div
                  className="p-3 border rounded-lg hover:bg-gray-50 cursor-pointer"
                  onClick={handleCreatePublicShare}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Globe className="w-4 h-4 text-green-500" />
                    <span className="font-medium text-sm">公开分享</span>
                    {isCreatingPublicShare && <Loader2 className="w-3 h-3 animate-spin" />}
                  </div>
                  <p className="text-xs text-muted-foreground">无需登录即可查看，仅当前行数据，7天有效</p>
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* 共享/发布布局 - 非 Owner 且已发布时显示锁图标 */}
          {isEnforcedMode && !isOwner ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2 cursor-default text-amber-600">
                    <Lock className="w-4 h-4" />
                    布局已锁定
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-xs">
                  <p>布局由管理员统一设置</p>
                  <p className="text-xs text-muted-foreground mt-1">如需自定义，请联系管理员解除发布</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  {isEnforcedMode ? (
                    <Globe className="w-4 h-4 text-blue-500" />
                  ) : isLayoutShared ? (
                    <Share2 className="w-4 h-4 text-green-500" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                  共享布局
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80" align="start">
                <Tabs defaultValue={isOwner ? 'publish' : 'share'}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="share">个人共享</TabsTrigger>
                    {isOwner && <TabsTrigger value="publish">发布到项目</TabsTrigger>}
                    {!isOwner && (
                      <TabsTrigger value="publish" disabled>
                        发布到项目
                      </TabsTrigger>
                    )}
                  </TabsList>

                  {/* 个人共享 Tab */}
                  <TabsContent value="share" className="space-y-3 pt-3">
                    <div className="text-sm text-muted-foreground">共享布局后，其他成员可以选择导入你的布局</div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">共享我的布局</span>
                        {isLayoutShared && <Check className="w-4 h-4 text-green-500" />}
                      </div>
                      <Switch checked={isLayoutShared} onCheckedChange={handleToggleShare} disabled={isSharing} />
                    </div>
                    {isSharing && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        同步中...
                      </div>
                    )}
                  </TabsContent>

                  {/* 发布到项目 Tab */}
                  <TabsContent value="publish" className="space-y-3 pt-3">
                    {isOwner ? (
                      <>
                        <div className="text-sm text-muted-foreground">发布后，所有项目成员将强制使用此布局</div>

                        {isEnforcedMode ? (
                          <div className="space-y-3">
                            <div className="flex items-center gap-2 p-2 bg-blue-50 rounded-md">
                              <Globe className="w-4 h-4 text-blue-500" />
                              <div className="flex-1">
                                <div className="text-sm font-medium text-blue-700">已发布</div>
                                {publishedAt && (
                                  <div className="text-xs text-blue-600">{formatPublishedTime(publishedAt)}</div>
                                )}
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 gap-1"
                                onClick={handlePublishLayout}
                                disabled={isTogglingEnforced}
                              >
                                {isTogglingEnforced ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-4 h-4" />
                                )}
                                更新发布
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                onClick={handleUnpublishLayout}
                                disabled={isTogglingEnforced}
                              >
                                取消发布
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            className="w-full gap-2"
                            onClick={handlePublishLayout}
                            disabled={isTogglingEnforced}
                          >
                            {isTogglingEnforced ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Globe className="w-4 h-4" />
                            )}
                            发布当前布局
                          </Button>
                        )}
                      </>
                    ) : (
                      <div className="text-sm text-muted-foreground text-center py-2">仅项目管理员可发布布局</div>
                    )}
                  </TabsContent>
                </Tabs>
              </PopoverContent>
            </Popover>
          )}

          {/* 导入/导出布局 - 合并为一个按钮 */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <LayoutGrid className="w-4 h-4" />
                导入/导出
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-2" align="start">
              <div className="flex flex-col gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2"
                  onClick={() => {
                    if (!layoutStorageKey || !containerStorageKey) return;
                    const layout = readLayoutStorage(layoutStorageKey) || {};
                    const containersData = readContainersStorage(containerStorageKey) || [];
                    const fields = (currentProject?.fields || []).map((f) => ({
                      id: f.id,
                      name: f.name,
                      type: f.type,
                      componentType: f.componentType,
                      width: f.width,
                      isPinned: f.isPinned,
                      options: f.config?.options || [],
                      config: f.config || {},
                    }));
                    const exportData = {
                      fields,
                      layout,
                      containers: containersData,
                      projectId: currentProject?.id,
                      userId: currentUser?.id,
                      exportedAt: new Date().toISOString(),
                    };
                    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `canvas-layout-${currentProject?.id}-${currentUser?.id}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    notify.success('布局已导出');
                  }}
                >
                  <Download className="w-4 h-4" />
                  导出布局
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2"
                  onClick={() => {
                    loadSharedLayouts();
                    setShowImportDialog(true);
                  }}
                >
                  <FileUp className="w-4 h-4" />
                  导入布局
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {/* 布局生成器 */}
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            title="根据字段分类自动生成布局"
            onClick={() => setShowLayoutGenerator(true)}
          >
            <Layers className="w-4 h-4" />
            生成布局
          </Button>

          {/* 添加布局容器 */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleAddContainer}
            className="gap-2"
            title="添加布局容器，可将多个字段卡片放入其中"
          >
            <Plus className="w-4 h-4" />
            布局容器
          </Button>
        </div>

        {/* 右侧：撤回/重做 + 自动保存状态 */}
        <div className="flex items-center gap-4">
          <UndoRedoButtons />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {saveStatus === 'saving' && (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>保存中...</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <>
                <Check className="w-4 h-4 text-green-500" />
                <span className="text-green-600">已保存</span>
              </>
            )}
            {saveStatus === 'idle' && <span className="text-muted-foreground/60">自动保存</span>}
          </div>
        </div>
      </div>

      {/* 导入布局弹窗 */}
      <Dialog open={showImportDialog} onOpenChange={setShowImportDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>导入布局</DialogTitle>
            <DialogDescription>选择从已共享的布局导入，或上传本地 JSON 文件</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* 来源选择 */}
            <div className="flex gap-2">
              <Button
                variant={importSource === 'shared' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setImportSource('shared')}
                className="flex-1 gap-2"
              >
                <Users className="w-4 h-4" />
                已共享布局
              </Button>
              <Button
                variant={importSource === 'file' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setImportSource('file')}
                className="flex-1 gap-2"
              >
                <FileUp className="w-4 h-4" />
                本地文件
              </Button>
            </div>

            {/* 共享布局列表 */}
            {importSource === 'shared' && (
              <div className="space-y-2">
                {/* 刷新按钮 */}
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      setIsRefreshingShared(true);
                      await loadSharedLayouts();
                      setIsRefreshingShared(false);
                    }}
                    disabled={isRefreshingShared}
                    className="gap-1 text-xs"
                  >
                    <svg
                      className={`w-3 h-3 ${isRefreshingShared ? 'animate-spin' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    {isRefreshingShared ? '刷新中...' : '获取最新'}
                  </Button>
                </div>
                <div className="max-h-[280px] overflow-y-auto space-y-2">
                  {sharedLayouts.length === 0 ? (
                    <div className="text-center text-gray-500 py-8">暂无共享布局</div>
                  ) : (
                    sharedLayouts
                      .filter((l) => l.userId !== currentUser?.id) // 排除自己的布局
                      .map((layout) => (
                        <div
                          key={layout.id}
                          className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
                          onClick={() => handleImportFromShared(layout)}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                              <span className="text-blue-600 text-sm font-medium">
                                {layout.userName?.charAt(0) || 'U'}
                              </span>
                            </div>
                            <div>
                              <div className="font-medium text-sm">{layout.userName}</div>
                              <div className="text-xs text-gray-500">
                                更新于 {new Date(layout.updatedAt).toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm">
                            导入
                          </Button>
                        </div>
                      ))
                  )}
                  {sharedLayouts.filter((l) => l.userId !== currentUser?.id).length === 0 &&
                    sharedLayouts.length > 0 && (
                      <div className="text-center text-gray-500 py-4">暂无其他人共享的布局</div>
                    )}
                </div>
              </div>
            )}

            {/* 本地文件上传 */}
            {importSource === 'file' && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const data = JSON.parse(text);
                      if (!data.layout || !data.containers) {
                        notify.error('布局文件格式错误');
                        return;
                      }
                      const success = importLayoutData(data);
                      if (success) {
                        setShowImportDialog(false);
                      }
                    } catch {
                      notify.error('导入失败，文件解析错误');
                    }
                    e.target.value = '';
                  }}
                />
                <div
                  className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp className="w-8 h-8 mx-auto text-gray-400 mb-2" />
                  <div className="text-sm text-gray-600">点击选择 JSON 文件</div>
                  <div className="text-xs text-gray-400 mt-1">支持从「导出布局」生成的文件</div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowImportDialog(false)}>
              关闭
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
            <span className="text-green-300">
              {dragInfo.w} × {dragInfo.h}
            </span>
          </div>
        )}

        {/* 统一网格布局（包含容器和独立字段） */}
        <div className="min-w-full relative">
          <ResponsiveGridLayout
            className="layout"
            layout={[
              // 容器布局
              // 顶层容器布局
              ...topLevelContainers.map((c) => ({
                i: c.id,
                x: c.layout.x,
                y: c.layout.y,
                w: c.layout.w,
                h: c.layout.h,
                minW: 4,
                minH: 2,
              })),
              // 独立字段布局
              ...layout.filter((l) => standaloneFields.some((f) => f.id === l.i)),
            ]}
            cols={24}
            rowHeight={60}
            onLayoutChange={handleLayoutChange}
            onDragStart={handleDragStart}
            onDrag={handleDrag}
            onDragStop={handleDragStop}
            onResize={handleResize}
            onResizeStop={handleResizeStop}
            draggableHandle=".drag-handle:not(:has(.no-drag)), .container-drag-handle"
            draggableCancel=".no-drag"
            containerPadding={[0, 0]}
            margin={[16, 16]}
            compactType="vertical"
            preventCollision={false}
            isResizable={true}
            isDraggable={true}
            useCSSTransforms={true}
          >
            {/* 渲染顶层容器 */}
            {topLevelContainers.map((container) => (
              <div key={container.id} className="relative group">
                {/* 容器拖拽手柄 - 直接在 grid item 顶层，保证拖拽生效 */}
                <div
                  className="container-drag-handle absolute left-2 top-2 flex items-center justify-center gap-1 bg-gray-100 dark:bg-gray-700 rounded cursor-move z-30 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                  style={{ width: 48, height: 24, userSelect: 'none' }}
                  title="拖拽容器"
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
                <div className="h-full">
                  <CanvasContainerComponent
                    container={container}
                    fields={visibleFields}
                    row={selectedRow || { id: '' }}
                    onUpdate={handleUpdateContainer}
                    onDelete={handleDeleteContainer}
                    onRemoveField={handleRemoveFieldFromContainer}
                    onFieldDrop={handleFieldDropToContainer}
                    onAddFields={handleAddFieldsToContainer}
                    allContainers={containers}
                    availableFields={standaloneFields}
                    nestLevel={0}
                    onAddChildContainer={handleAddChildContainer}
                    onContainerDrop={handleContainerDrop}
                    onRemoveChildContainer={handleRemoveChildContainer}
                    onFieldContextMenu={handleContainerFieldContextMenu}
                    renderFieldCard={(field, inContainer) => <div className="h-full">{renderWidget(field)}</div>}
                  />
                </div>
              </div>
            ))}
            {/* 渲染独立字段 */}
            {standaloneFields.map((field) => {
              const isColliding = collisionHighlight.includes(field.id);
              const isPreview = dragPreview && dragPreview.i === field.id;

              return (
                <div
                  key={field.id}
                  data-field-id={field.id}
                  className={`relative group transition-all duration-200 rounded-lg ${
                    isColliding ? 'ring-1 ring-red-300' : ''
                  } ${isPreview ? 'ring-1 ring-blue-300' : ''}`}
                  onContextMenu={(e) => handleFieldContextMenu(e, field.id)}
                >
                  {/* Drag Handle - 全宽拖拽区域 */}
                  <div className="drag-handle absolute top-0 left-0 right-0 h-6 bg-gradient-to-b from-gray-50/90 to-transparent opacity-0 group-hover:opacity-100 transition-opacity cursor-move rounded-t-lg z-10 flex items-center justify-center">
                    <div className="w-6 h-0.5 bg-gray-300 rounded-full" />
                    {isColliding && (
                      <div className="absolute right-2 top-1 w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
                    )}
                  </div>

                  {/* Widget Content */}
                  <div className="h-full overflow-hidden rounded-lg">{renderWidget(field)}</div>

                  {/* Collision Warning Overlay - 精简样式 */}
                  {isColliding && (
                    <div className="absolute inset-0 bg-red-50/50 border border-red-200 border-dashed rounded-lg pointer-events-none z-5" />
                  )}

                  {/* Preview Position Indicator - 精简样式 */}
                  {isPreview && (
                    <div className="absolute inset-0 bg-blue-50/50 border border-blue-200 border-dashed rounded-lg pointer-events-none z-5" />
                  )}
                </div>
              );
            })}
          </ResponsiveGridLayout>
        </div>

        {/* 右键菜单 - 添加到容器/子容器 */}
        {contextMenu && containers.length > 0 && (
          <div
            className="fixed bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 py-1 z-50 min-w-[200px] max-h-[400px] overflow-y-auto"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            {contextMenu.sourceContainerId ? (
              // 容器内字段 -> 添加到子容器
              <>
                <div className="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700">
                  移动到子容器
                </div>
                {(() => {
                  const sourceContainer = containers.find((c) => c.id === contextMenu.sourceContainerId);
                  const childContainers =
                    sourceContainer?.childContainerIds
                      ?.map((id) => containers.find((c) => c.id === id))
                      .filter((c): c is (typeof containers)[0] => c !== undefined) || [];

                  return childContainers.map((child) => (
                    <button
                      key={child.id}
                      className="w-full px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2 transition-colors"
                      onClick={() => {
                        handleFieldDropToContainer(child.id, contextMenu.fieldId);
                        closeContextMenu();
                      }}
                    >
                      <FolderInput className="w-4 h-4 text-blue-500" />
                      <span className="truncate">{child.name}</span>
                      <span className="ml-auto text-xs text-gray-400">{child.fieldIds.length} 字段</span>
                    </button>
                  ));
                })()}
              </>
            ) : (
              // 画布顶层字段 -> 添加到容器（支持嵌套显示子容器）
              <>
                <div className="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 border-b border-gray-100 dark:border-gray-700">
                  添加到容器
                </div>
                {topLevelContainers.map((container) => (
                  <div key={container.id}>
                    <button
                      className="w-full px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2 transition-colors"
                      onClick={() => {
                        handleFieldDropToContainer(container.id, contextMenu.fieldId);
                        closeContextMenu();
                      }}
                    >
                      <FolderInput className="w-4 h-4 text-rose-500" />
                      <span className="truncate">{container.name}</span>
                      <span className="ml-auto text-xs text-gray-400">{container.fieldIds.length} 字段</span>
                    </button>
                    {/* 显示子容器 */}
                    {container.childContainerIds?.map((childId) => {
                      const child = containers.find((c) => c.id === childId);
                      if (!child) return null;
                      return (
                        <button
                          key={child.id}
                          className="w-full pl-8 pr-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2 transition-colors text-gray-600 dark:text-gray-400"
                          onClick={() => {
                            handleFieldDropToContainer(child.id, contextMenu.fieldId);
                            closeContextMenu();
                          }}
                        >
                          <FolderInput className="w-3.5 h-3.5 text-blue-400" />
                          <span className="truncate text-xs">{child.name}</span>
                          <span className="ml-auto text-xs text-gray-400">{child.fieldIds.length}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* 布局生成器 Sheet */}
      <LayoutGeneratorSheet
        open={showLayoutGenerator}
        onOpenChange={setShowLayoutGenerator}
        fields={visibleFields}
        savedCategoryMap={savedCategoryMap}
        savedLayoutMode={savedLayoutMode}
        onApplyLayout={handleApplyGeneratedLayout}
        onSaveCategoryMap={handleSaveCategoryMap}
        onSaveLayoutMode={handleSaveLayoutMode}
      />
    </div>
  );
}
