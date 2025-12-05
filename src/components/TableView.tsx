import { useState, useEffect, useRef, memo, useMemo, useCallback } from 'react';
import { Plus, Filter, ChevronDown, Settings2, GripVertical, AlertTriangle, Eye, Check, Search, X, ChevronUp, Sparkles, Code, Loader2 } from 'lucide-react';
import { BatchExecuteDialog } from '@/components/BatchExecuteDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useAppStore } from '@/lib/store';
import { FieldConfigPanel } from '@/components/FieldConfigPanel';
import { AddFieldDialog } from '@/components/AddFieldDialog';
import { HistoryButton } from '@/components/HistoryDrawer';
import { FilterPopover } from '@/components/FilterPopover';
import { collaborationManager } from '@/lib/collaborationManager';
import type { FieldDefinition, ActiveUser, ProjectMember } from '@/types';
import type { WidgetFilter } from '@/types/visualize';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  DragStartEvent,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  horizontalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { useVirtualizer } from '@tanstack/react-virtual';
import { CSS } from '@dnd-kit/utilities';

const DEFAULT_COLUMN_WIDTH = 200;
const ROW_INDEX_COLUMN_WIDTH = 96;
const EMPTY_PROJECT_MEMBERS: ProjectMember[] = [];

interface SortableHeaderProps {
  field: FieldDefinition;
  isNew: boolean;
  isConfigOpen: boolean;
  onOpenConfig: () => void;
  onCloseConfig: () => void;
  onDuplicateField: () => void;
  onResizeColumn: (fieldId: string, newWidth: number) => void;
  registerNewFieldRef?: (node: HTMLTableCellElement | null) => void;
  pinnedOffset?: number;
  onBatchExecute?: () => void;
  executionProgress?: { current: number; total: number } | null;
}

// 进度圆环组件
function ProgressRing({ progress, size = 20 }: { progress: number; size?: number }) {
  const strokeWidth = 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;
  
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {/* 背景圆环 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-purple-200"
        />
        {/* 进度圆环 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-purple-500 transition-all duration-300"
        />
      </svg>
      <span className="absolute text-[8px] font-medium text-purple-600">
        {Math.round(progress)}
      </span>
    </div>
  );
}

function FieldVisibilityToggle({
  fields,
  visibleFields,
  onToggle
}: {
  fields: FieldDefinition[],
  visibleFields: string[],
  onToggle: (fieldId: string) => void
}) {
  const [search, setSearch] = useState('');

  const filteredFields = fields.filter(f =>
    f.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Eye className="h-4 w-4 mr-2" />
          字段显隐
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="end">
        <div className="p-2 border-b">
          <div className="flex items-center px-2 py-1 bg-gray-50 rounded border">
            <Search className="w-3 h-3 text-gray-400 mr-2" />
            <input
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="p-1 max-h-64 overflow-y-auto">
          <div className="px-2 py-1.5 text-xs font-medium text-gray-500">Visible</div>
          {filteredFields.map(field => {
            const isVisible = visibleFields.includes(field.id);
            return (
              <div
                key={field.id}
                className="flex items-center px-2 py-1.5 hover:bg-gray-100 rounded cursor-pointer text-sm"
                onClick={() => onToggle(field.id)}
              >
                <div className={`w-4 h-4 mr-2 rounded border flex items-center justify-center ${isVisible ? 'bg-blue-600 border-blue-600' : 'border-gray-300'
                  }`}>
                  {isVisible && <Check className="w-3 h-3 text-white" />}
                </div>
                <span className="truncate flex-1">{field.name}</span>
              </div>
            );
          })}
          {filteredFields.length === 0 && (
            <div className="px-2 py-4 text-center text-xs text-gray-500">
              No fields found
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SortableHeader({
  field,
  isNew,
  isConfigOpen,
  onOpenConfig,
  onCloseConfig,
  onDuplicateField,
  onResizeColumn,
  registerNewFieldRef,
  pinnedOffset,
  onBatchExecute,
  executionProgress,
}: SortableHeaderProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.id });

  const [isResizing, setIsResizing] = useState(false);
  const [startX, setStartX] = useState(0);
  const [startWidth, setStartWidth] = useState(0);

  const columnWidth = field.width || DEFAULT_COLUMN_WIDTH;

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    setStartX(e.clientX);
    setStartWidth(columnWidth);
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const diff = e.clientX - startX;
      const newWidth = Math.max(100, Math.min(800, startWidth + diff));
      onResizeColumn(field.id, newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, startX, startWidth, field.id, onResizeColumn]);

  const baseStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
    background: isDragging ? 'rgba(59,130,246,0.1)' : undefined,
    width: `${columnWidth}px`,
    minWidth: `${columnWidth}px`,
    maxWidth: `${columnWidth}px`,
  };
  const stickyStyle = field.isPinned
    ? {
        position: 'sticky' as const,
        left: `${(pinnedOffset ?? ROW_INDEX_COLUMN_WIDTH)}px`,
        zIndex: 60,
      }
    : {};
  const style = { ...baseStyle, ...stickyStyle };

  // 获取字段类型的显示文本
  const fieldTypeOptions = [
    // 展示类
    { value: 'text', label: 'Text', icon: '📝' },
    { value: 'url', label: 'URL', icon: '🔗' },
    { value: 'image', label: 'Image', icon: '🖼️' },
    { value: 'video', label: 'Video', icon: '🎥' },
    { value: 'iframe', label: 'iFrame', icon: '📺' },
    // 输入类
    { value: 'markdown', label: 'Markdown', icon: '📄' },
    { value: 'json', label: 'JSON', icon: '{}' },
    { value: 'single-select', label: 'Single Select', icon: '◎' },
    { value: 'multi-select', label: 'Multi Select', icon: '☑' },
    { value: 'number', label: 'Number', icon: '#' },
    { value: 'assignee', label: 'Assignee', icon: '👤' },
  ];
  const typeInfo = fieldTypeOptions.find(t => t.value === field.type);

  const assignNodeRef = (node: HTMLTableCellElement | null) => {
    setNodeRef(node);
    if (isNew && registerNewFieldRef) {
      registerNewFieldRef(node);
    }
  };

  return (
    <th
      ref={assignNodeRef}
      style={style}
      className={`text-left px-2 py-3 font-semibold text-sm border-r border-l group relative ${field.isPinned ? 'sticky bg-background shadow-[inset_-1px_0_0_rgba(0,0,0,0.08)]' : ''} ${isNew ? 'bg-blue-50 animate-pulse' : 'bg-background'}`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <button
            className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-100 rounded opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
            {...attributes}
            {...listeners}
            tabIndex={-1}
            title="Drag to reorder column"
          >
            <GripVertical className="w-4 h-4 text-gray-400" />
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex flex-col items-start cursor-default min-w-0">
                <span className="truncate">{field.name}</span>
                {typeInfo && (
                  <span className="text-[10px] text-gray-500 font-normal leading-tight">
                    {typeInfo.icon} {typeInfo.label}
                  </span>
                )}
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p>{field.name}</p>
              {typeInfo && <p className="text-xs text-gray-400">{typeInfo.label}</p>}
            </TooltipContent>
          </Tooltip>
        </div>
        {/* Batch Execute Button for AI/Python fields - 显示进度或图标 */}
        {(field.config?.tool === 'ai-model' || field.config?.tool === 'python') && onBatchExecute && (
          executionProgress ? (
            // 执行中：显示进度圆环
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1 flex-shrink-0 cursor-pointer" onClick={(e) => { e.stopPropagation(); }}>
                  <span className="text-[10px] text-purple-600 whitespace-nowrap">处理进度</span>
                  <ProgressRing 
                    progress={executionProgress.total > 0 
                      ? (executionProgress.current / executionProgress.total) * 100 
                      : 0
                    } 
                    size={22}
                  />
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <p>执行中: {executionProgress.current}/{executionProgress.total}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            // 未执行：hover 显示图标
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBatchExecute();
                  }}
                >
                  {field.config?.tool === 'ai-model' ? (
                    <Sparkles className="w-3 h-3 text-purple-500" />
                  ) : (
                    <Code className="w-3 h-3 text-green-500" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{field.config?.tool === 'ai-model' ? 'AI 批量执行' : 'Python 批量执行'}</p>
              </TooltipContent>
            </Tooltip>
          )
        )}
        <Popover
          open={isConfigOpen}
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              onCloseConfig();
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
              onClick={onOpenConfig}
            >
              <Settings2 className="w-3 h-3" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-96 p-0" align="end">
            <FieldConfigPanel
              fieldId={field.id}
              onClose={onCloseConfig}
              onDuplicate={() => onDuplicateField()}
            />
          </PopoverContent>
        </Popover>
      </div>
      {/* Resize Handle */}
      <div
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-500 group-hover:bg-blue-300"
        onMouseDown={handleResizeStart}
        title="Drag to resize column"
      />
    </th>
  );
}

// 单选/多选单元格选择组件
interface SelectCellEditorProps {
  field: FieldDefinition;
  value: unknown;
  isMulti: boolean;
  onChange: (value: unknown) => void;
  onClose: () => void;
}

function SelectCellEditor({ field, value, isMulti, onChange, onClose }: SelectCellEditorProps) {
  const options = field.config?.options || [];
  const [searchValue, setSearchValue] = useState('');
  
  // 解析当前值 - 使用 state 而非 useMemo 以确保正确响应 value 变化
  const [currentValues, setCurrentValues] = useState<string[]>([]);
  
  // 同步外部 value 到内部 state
  useEffect(() => {
    const parseValue = (): string[] => {
      let result: string[] = [];
      if (value === null || value === undefined) return [];
      if (Array.isArray(value)) {
        // 数组中可能有数字或字符串，统一转为字符串并过滤空值
        result = value
          .map(v => String(v))
          .filter(v => v.trim() !== '');
      } else if (typeof value === 'number') {
        result = [String(value)];
      } else if (typeof value === 'string') {
        if (value.trim() === '') return [];
        // 尝试解析 JSON 数组
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed)) {
            result = parsed
              .map(v => String(v))
              .filter(v => v.trim() !== '');
          } else {
            result = [value];
          }
        } catch {
          // 不是 JSON，检查是否是逗号分隔的字符串
          if (value.includes(',')) {
            result = value.split(',').map(v => v.trim()).filter(v => v !== '');
          } else {
            result = [value];
          }
        }
      }
      // 去重
      return [...new Set(result)];
    };
    setCurrentValues(parseValue());
  }, [value]);

  const filteredOptions = useMemo(() => {
    if (!searchValue) return options;
    return options.filter(opt => 
      opt.toLowerCase().includes(searchValue.toLowerCase())
    );
  }, [options, searchValue]);

  const handleSelect = (option: string) => {
    if (isMulti) {
      // 多选逻辑 - 先更新本地 state，再通知外部
      const isSelected = currentValues.includes(option);
      const newValues = isSelected
        ? currentValues.filter(v => v !== option)
        : [...currentValues, option];
      setCurrentValues(newValues);
      onChange(newValues);
    } else {
      // 单选逻辑
      setCurrentValues([option]);
      onChange(option);
      onClose();
    }
  };

  const handleClearAll = () => {
    setCurrentValues([]);
    onChange(isMulti ? [] : '');
    if (!isMulti) onClose();
  };

  // 如果没有配置选项，显示提示
  if (options.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-gray-500">
        <p>暂无选项</p>
        <p className="text-xs mt-1">请在字段配置面板中添加选项</p>
      </div>
    );
  }

  return (
    <div className="py-1">
      {/* 搜索框 */}
      <div className="px-2 pb-2">
        <Input
          placeholder="搜索选项..."
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          className="h-8 text-sm"
        />
      </div>
      
      {/* 选项列表 */}
      <div className="max-h-48 overflow-y-auto">
        {filteredOptions.length === 0 ? (
          <div className="px-2 py-4 text-center text-sm text-gray-500">
            没有找到选项
          </div>
        ) : (
          filteredOptions.map((option) => {
            const isChecked = currentValues.includes(option);
            return (
              <div
                key={option}
                className="flex items-center px-2 py-1.5 hover:bg-accent cursor-pointer rounded-sm mx-1"
                onClick={() => handleSelect(option)}
              >
                <div className={`mr-2 flex h-4 w-4 items-center justify-center rounded-sm border ${
                  isChecked ? 'bg-primary border-primary' : 'border-gray-300'
                }`}>
                  {isChecked && <Check className="h-3 w-3 text-white" />}
                </div>
                <span className="text-sm">{option}</span>
              </div>
            );
          })
        )}
      </div>
      
      {/* 清除按钮 */}
      {currentValues.length > 0 && (
        <div className="border-t mt-1 pt-1 px-1">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs text-gray-500 h-7"
            onClick={handleClearAll}
          >
            <X className="w-3 h-3 mr-1" />
            清除{isMulti ? '全部' : ''}
          </Button>
        </div>
      )}
    </div>
  );
}

interface AssigneeOption {
  userId: string;
  name: string;
  email?: string;
  avatar?: string;
  role?: ProjectMember['role'];
}

const EMPTY_ASSIGNEE_OPTIONS: AssigneeOption[] = [];

interface AssigneeSelectProps {
  options: AssigneeOption[];
  value: string;
  onSelect: (userId: string | null) => void;
}

function AssigneeSelect({ options, value, onSelect }: AssigneeSelectProps) {
  const [searchValue, setSearchValue] = useState('');

  const filteredOptions = useMemo(() => {
    if (!searchValue) return options;
    return options.filter(option => {
      const base = `${option.name || ''} ${option.email || ''}`.toLowerCase();
      return base.includes(searchValue.toLowerCase());
    });
  }, [options, searchValue]);

  return (
    <div className="py-1">
      <div className="px-2 pb-2">
        <Input
          placeholder="搜索成员..."
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          className="h-8 text-sm"
        />
      </div>
      <div className="max-h-60 overflow-y-auto">
        <button
          type="button"
          className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent text-sm ${value ? 'text-gray-600' : 'text-primary'} justify-between`}
          onClick={() => onSelect(null)}
        >
          <div className="flex items-center gap-2">
            <Avatar className="h-7 w-7">
              <AvatarFallback>—</AvatarFallback>
            </Avatar>
            <span className="text-left">未分配</span>
          </div>
          {!value && <Check className="w-4 h-4 text-primary" />}
        </button>
        {filteredOptions.length === 0 ? (
          <div className="px-3 py-6 text-center text-sm text-gray-500">
            {options.length === 0 ? '项目暂无成员' : '没有匹配的成员'}
          </div>
        ) : (
          filteredOptions.map(option => {
            const isActive = option.userId === value;
            return (
              <button
                key={option.userId}
                type="button"
                className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent rounded-sm ${isActive ? 'bg-accent' : ''}`}
                onClick={() => onSelect(option.userId)}
              >
                <Avatar className="h-7 w-7">
                  {option.avatar ? (
                    <AvatarImage src={option.avatar} alt={option.name} />
                  ) : (
                    <AvatarFallback>
                      {(option.name?.slice(0, 1) || '?').toUpperCase()}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-medium truncate">{option.name}</p>
                  {option.email && (
                    <p className="text-xs text-gray-500 truncate">{option.email}</p>
                  )}
                </div>
                {isActive && <Check className="w-4 h-4 text-primary" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

interface TableCellProps {
  row: import('@/types').DataRow;
  field: FieldDefinition;
  rowIndex: number;
  isSelected: boolean;
  isEditing: boolean;
  isInMultiSelect: boolean;
  isExecuting: boolean;  // 正在执行 AI/Python
  isPending: boolean;    // 等待执行
  onCellClick: (rowId: string, fieldId: string, e: React.MouseEvent) => void;
  onCellDoubleClick: (rowId: string, fieldId: string) => void;
  onCellFocus: (rowId: string, fieldId: string) => void;
  onCellBlur: () => void;
  onEditComplete: () => void;
  updateRowData: (rowId: string, fieldId: string, value: unknown) => void;
  activeUsers: ActiveUser[];
  currentUserId: string | null;
  onFillStart: (rowId: string, fieldId: string, rowIndex: number) => void;
  onFillMove: (currentRowIndex: number) => void;
  onFillEnd: () => void;
  isFillTarget: boolean;
  fillSourceRowIndex: number | null;
  onDragSelectStart: (rowId: string, fieldId: string, rowIndex: number) => void;
  onDragSelectMove: (rowId: string, fieldId: string, rowIndex: number) => void;
  isPinned: boolean;
  pinnedOffset?: number;
  assigneeOptions?: AssigneeOption[];
}

const TableCell = memo(function TableCell({ 
  row, 
  field, 
  rowIndex,
  isSelected,
  isEditing,
  isInMultiSelect,
  isExecuting,
  isPending,
  onCellClick,
  onCellDoubleClick,
  onCellFocus, 
  onCellBlur,
  onEditComplete,
  updateRowData, 
  activeUsers, 
  currentUserId,
  onFillStart,
  onFillMove,
  onFillEnd,
  isFillTarget,
  fillSourceRowIndex,
  onDragSelectStart,
  onDragSelectMove,
  isPinned,
  pinnedOffset,
  assigneeOptions = EMPTY_ASSIGNEE_OPTIONS
}: TableCellProps) {
  const [localValue, setLocalValue] = useState(String(row[field.id] || ''));
  const [selectOpen, setSelectOpen] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const cellRef = useRef<HTMLTableCellElement>(null);
  const columnWidth = field.width || DEFAULT_COLUMN_WIDTH;

  // 判断字段类型
  const isSelectType = field.type === 'single-select' || field.type === 'multi-select';
  const isMultiSelect = field.type === 'multi-select';
  const isAssigneeType = field.type === 'assignee';
  const usesSelectPopover = isSelectType || isAssigneeType;

  const cellStyle = {
    width: `${columnWidth}px`,
    minWidth: `${columnWidth}px`,
    maxWidth: `${columnWidth}px`,
    ...(isPinned
      ? {
          position: 'sticky' as const,
          left: `${(pinnedOffset ?? ROW_INDEX_COLUMN_WIDTH)}px`,
          zIndex: 15,
        }
      : {}),
  };

  const effectiveAssigneeOptions = assigneeOptions || EMPTY_ASSIGNEE_OPTIONS;

  const assigneeValue = isAssigneeType
    ? (() => {
        const rawValue = row[field.id];
        if (rawValue === null || rawValue === undefined) return '';
        if (typeof rawValue === 'string') return rawValue;
        return String(rawValue);
      })()
    : '';
  const selectedAssignee = isAssigneeType
    ? effectiveAssigneeOptions.find(option => option.userId === assigneeValue)
    : undefined;

  // 当row数据变化时同步到localValue
  useEffect(() => {
    setLocalValue(String(row[field.id] || ''));
  }, [row, field.id]);

  // 进入编辑模式时，如果是选择类型则打开选择器，否则聚焦输入框
  useEffect(() => {
    if (isEditing) {
      if (usesSelectPopover) {
        setSelectOpen(true);
      } else if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }
  }, [isEditing, usesSelectPopover]);

  // 检查是否有其他用户正在编辑这个单元格
  const otherUser = activeUsers.find(
    u => u.userId !== currentUserId &&
      u.currentCell?.rowId === row.id &&
      u.currentCell?.fieldId === field.id
  );

  // 处理选择类型的值变化
  const handleSelectChange = (newValue: unknown) => {
    updateRowData(row.id, field.id, newValue);
  };

  const handleAssigneeSelect = (userId: string | null) => {
    const valueToSave = userId ?? '';
    updateRowData(row.id, field.id, valueToSave);
    handleSelectClose();
  };

  // 关闭选择器
  const handleSelectClose = () => {
    setSelectOpen(false);
    onEditComplete();
  };

  const handleBlur = () => {
    onCellBlur();
    // 失焦时保存并退出编辑模式（非选择类型）
    if (isEditing && !usesSelectPopover) {
      updateRowData(row.id, field.id, localValue);
      onEditComplete();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setLocalValue(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter 保存并退出编辑
    // Cmd/Ctrl+Enter 插入换行
    if (e.key === 'Enter') {
      if (e.metaKey || e.ctrlKey) {
        // Cmd/Ctrl+Enter: 插入换行
        e.preventDefault();
        const target = e.target as HTMLTextAreaElement;
        const start = target.selectionStart;
        const end = target.selectionEnd;
        const newValue = localValue.substring(0, start) + '\n' + localValue.substring(end);
        setLocalValue(newValue);
        // 延迟设置光标位置到换行符后
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = start + 1;
        }, 0);
      } else {
        // Enter: 保存并退出
        e.preventDefault();
        updateRowData(row.id, field.id, localValue);
        onEditComplete();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setLocalValue(String(row[field.id] || ''));
      onEditComplete();
    }
  };

  // 填充手柄拖拽事件
  const handleFillHandleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onFillStart(row.id, field.id, rowIndex);
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
      const tableContainer = cellRef.current?.closest('.table-container');
      if (!tableContainer) return;
      
      const rows = tableContainer.querySelectorAll('tbody tr[data-row-index]');
      for (let i = 0; i < rows.length; i++) {
        const rect = rows[i].getBoundingClientRect();
        if (moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
          const dataIndex = parseInt(rows[i].getAttribute('data-row-index') || '0', 10);
          onFillMove(dataIndex);
          break;
        }
      }
    };
    
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      onFillEnd();
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // 拖拽多选事件
  const handleCellMouseDown = (e: React.MouseEvent) => {
    // 如果点击的是填充手柄，不触发多选
    if ((e.target as HTMLElement).classList.contains('fill-handle')) return;
    // 如果是编辑模式，不触发多选
    if (isEditing) return;
    
    // 记录起始位置，用于判断是否拖动
    const startX = e.clientX;
    const startY = e.clientY;
    let hasDragged = false;
    
    const handleMouseMove = (moveEvent: MouseEvent) => {
      // 检测是否真正拖动（超过5像素阈值）
      if (!hasDragged) {
        const dx = Math.abs(moveEvent.clientX - startX);
        const dy = Math.abs(moveEvent.clientY - startY);
        if (dx > 5 || dy > 5) {
          hasDragged = true;
          // 开始多选
          onDragSelectStart(row.id, field.id, rowIndex);
        }
      }
      
      if (!hasDragged) return;
      
      const tableContainer = cellRef.current?.closest('.table-container');
      if (!tableContainer) return;
      
      // 查找鼠标位置对应的单元格
      const cells = tableContainer.querySelectorAll('td[data-cell-id]');
      for (let i = 0; i < cells.length; i++) {
        const rect = cells[i].getBoundingClientRect();
        if (moveEvent.clientX >= rect.left && moveEvent.clientX <= rect.right &&
            moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
          const cellId = cells[i].getAttribute('data-cell-id');
          const cellRowIndex = cells[i].getAttribute('data-row-index');
          if (cellId && cellRowIndex) {
            const [cellRowId, cellFieldId] = cellId.split('|');
            onDragSelectMove(cellRowId, cellFieldId, parseInt(cellRowIndex, 10));
          }
          break;
        }
      }
    };
    
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // 单元格样式
  const cellClassName = `p-2 border-r border-l cursor-pointer relative ${
    otherUser ? 'bg-yellow-50 border-yellow-300' : ''
  } ${isEditing ? 'ring-2 ring-blue-400' : ''} ${
    isSelected && !isEditing ? 'ring-2 ring-blue-500 bg-blue-50' : ''
  } ${isInMultiSelect ? 'bg-blue-100 ring-1 ring-blue-400' : ''} ${
    isFillTarget ? 'bg-blue-100 border-blue-300' : ''
  } ${isPinned ? 'bg-background shadow-[inset_-1px_0_0_rgba(15,23,42,0.08)]' : ''}`;

  return (
    <td 
      ref={cellRef} 
      className={cellClassName} 
      style={cellStyle}
      data-cell-id={`${row.id}|${field.id}`}
      data-row-index={rowIndex}
      onClick={(e) => onCellClick(row.id, field.id, e)}
      onDoubleClick={() => onCellDoubleClick(row.id, field.id)}
      onMouseDown={handleCellMouseDown}
    >
      {otherUser && (
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="absolute top-1 right-1 z-10">
              <div className="flex items-center gap-1 bg-yellow-400 text-yellow-900 rounded px-1 py-0.5 text-xs">
                <AlertTriangle className="w-3 h-3" />
                <span className="hidden sm:inline">{otherUser.userName}</span>
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent>
            <p>{otherUser.userName} 正在编辑此单元格</p>
          </TooltipContent>
        </Tooltip>
      )}
      
      {/* 执行状态徽章 */}
      {(isExecuting || isPending) && !otherUser && (
        <div className="absolute top-0.5 right-0.5 z-10">
          {isExecuting ? (
            <div className="flex items-center gap-1 bg-purple-500 text-white rounded-full px-1.5 py-0.5 text-xs shadow-sm">
              <Loader2 className="w-3 h-3 animate-spin" />
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-gray-400 text-white rounded-full px-1.5 py-0.5 text-xs shadow-sm">
              <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            </div>
          )}
        </div>
      )}
      
      {/* Assignee 类型单元格 */}
      {isAssigneeType ? (
        <Popover open={selectOpen} onOpenChange={(open) => {
          setSelectOpen(open);
          if (!open) handleSelectClose();
        }}>
          <PopoverTrigger asChild>
            <div
              className="flex items-center gap-2 w-full cursor-pointer min-h-[24px]"
              onClick={(e) => {
                e.stopPropagation();
                setSelectOpen(true);
              }}
            >
              {selectedAssignee ? (
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Avatar className="h-6 w-6">
                    {selectedAssignee.avatar ? (
                      <AvatarImage src={selectedAssignee.avatar} alt={selectedAssignee.name} />
                    ) : (
                      <AvatarFallback>
                        {(selectedAssignee.name?.slice(0, 1) || '?').toUpperCase()}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{selectedAssignee.name}</p>
                    {selectedAssignee.email && (
                      <p className="text-xs text-gray-500 truncate">{selectedAssignee.email}</p>
                    )}
                  </div>
                </div>
              ) : (
                assigneeValue ? (
                  <span className="truncate">{assigneeValue}</span>
                ) : (
                  <span className="text-gray-400">未分配</span>
                )
              )}
              <ChevronDown className="w-3 h-3 text-gray-400 ml-auto flex-shrink-0" />
            </div>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-0" align="start">
            <AssigneeSelect
              options={assigneeOptions}
              value={assigneeValue}
              onSelect={handleAssigneeSelect}
            />
          </PopoverContent>
        </Popover>
      ) : isSelectType ? (
        <Popover open={selectOpen} onOpenChange={(open) => {
          setSelectOpen(open);
          if (!open) handleSelectClose();
        }}>
          <PopoverTrigger asChild>
            <div 
              className="flex items-center gap-1 w-full cursor-pointer min-h-[24px]"
              onClick={(e) => {
                e.stopPropagation();
                setSelectOpen(true);
              }}
            >
              {(() => {
                const cellValue = row[field.id];
                // 解析显示值
                let displayValues: string[] = [];
                if (cellValue !== null && cellValue !== undefined) {
                  if (Array.isArray(cellValue)) {
                    // 数组中可能有数字或字符串，统一转为字符串
                    displayValues = cellValue.map(v => String(v)).filter(v => v.trim() !== '');
                  } else if (typeof cellValue === 'number') {
                    displayValues = [String(cellValue)];
                  } else if (typeof cellValue === 'string') {
                    if (cellValue.trim() === '') {
                      displayValues = [];
                    } else {
                      try {
                        const parsed = JSON.parse(cellValue);
                        if (Array.isArray(parsed)) {
                          displayValues = parsed.map(v => String(v)).filter(v => v.trim() !== '');
                        } else {
                          displayValues = [cellValue];
                        }
                      } catch {
                        // 不是 JSON，检查是否是逗号分隔的字符串
                        if (cellValue.includes(',')) {
                          displayValues = cellValue.split(',').map(v => v.trim()).filter(v => v !== '');
                        } else {
                          displayValues = [cellValue];
                        }
                      }
                    }
                  }
                }
                // 去重
                displayValues = [...new Set(displayValues)];
                
                if (displayValues.length === 0) {
                  return <span className="text-gray-400">-</span>;
                }
                
                if (isMultiSelect) {
                  // 计算可显示的标签数量，考虑单元格宽度
                  const maxVisibleTags = 2;
                  const visibleTags = displayValues.slice(0, maxVisibleTags);
                  const remainingCount = displayValues.length - maxVisibleTags;
                  
                  return (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex flex-wrap gap-1 overflow-hidden max-h-[28px]">
                          {visibleTags.map((v, i) => (
                            <Badge 
                              key={i} 
                              variant="secondary" 
                              className="text-xs px-1.5 py-0 max-w-[80px] truncate flex-shrink-0"
                              title={v}
                            >
                              {v.length > 8 ? v.slice(0, 8) + '...' : v}
                            </Badge>
                          ))}
                          {remainingCount > 0 && (
                            <Badge variant="outline" className="text-xs px-1.5 py-0 flex-shrink-0">
                              +{remainingCount}
                            </Badge>
                          )}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="max-w-[300px]">
                        <div className="flex flex-wrap gap-1">
                          {displayValues.map((v, i) => (
                            <Badge key={i} variant="secondary" className="text-xs">
                              {v}
                            </Badge>
                          ))}
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  );
                }
                
                return <span className="truncate">{displayValues[0]}</span>;
              })()}
              <ChevronDown className="w-3 h-3 text-gray-400 ml-auto flex-shrink-0" />
            </div>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-0" align="start">
            <SelectCellEditor
              field={field}
              value={row[field.id]}
              isMulti={isMultiSelect}
              onChange={handleSelectChange}
              onClose={handleSelectClose}
            />
          </PopoverContent>
        </Popover>
      ) : field.type === 'url' && row[field.id] && !isEditing ? (
        <a
          href={String(row[field.id] || '')}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline truncate block"
          onClick={(e) => e.stopPropagation()}
        >
          {String(row[field.id] || '')}
        </a>
      ) : isEditing ? (
        <textarea
          ref={inputRef}
          value={localValue}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onClick={(e) => e.stopPropagation()}
          className="w-full h-full min-h-[60px] max-h-[120px] border-0 bg-transparent focus:outline-none focus:ring-0 px-0 py-0 resize-none text-sm leading-relaxed"
          placeholder="输入内容，Cmd+Enter 换行"
        />
      ) : (
        // 根据字段类型和内容决定是否支持多行显示
        (() => {
          // 检查是否为多行类型，或者内容本身包含换行符
          const isMultilineType = field.type === 'json' || field.type === 'markdown' || field.componentType === 'textarea' || field.componentType === 'json-editor' || field.componentType === 'markdown-editor';
          const hasLineBreaks = localValue && (localValue.includes('\n') || localValue.includes('\r'));
          const shouldShowMultiline = isMultilineType || hasLineBreaks;
          
          if (shouldShowMultiline && localValue) {
            // JSON 类型尝试格式化显示
            let displayContent = localValue;
            if (field.type === 'json' || field.componentType === 'json-editor') {
              try {
                const parsed = JSON.parse(localValue);
                displayContent = JSON.stringify(parsed, null, 2);
              } catch {
                // 保持原样
              }
            }
            
            return (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div 
                    className="whitespace-pre-wrap break-words text-sm leading-relaxed max-h-[80px] overflow-hidden select-none"
                  >
                    {displayContent}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[400px] max-h-[300px] overflow-auto">
                  <pre className="text-xs whitespace-pre-wrap break-words font-mono">
                    {displayContent}
                  </pre>
                </TooltipContent>
              </Tooltip>
            );
          }
          
          return (
            <div className="truncate select-none" title={localValue}>
              {localValue || <span className="text-gray-400">-</span>}
            </div>
          );
        })()
      )}
      {/* 填充手柄 - 仅在单选中时显示 */}
      {isSelected && !isInMultiSelect && (
        <div
          className="fill-handle absolute bottom-0 right-0 w-3 h-3 bg-blue-500 cursor-crosshair z-20 hover:bg-blue-600"
          style={{ transform: 'translate(50%, 50%)' }}
          onMouseDown={handleFillHandleMouseDown}
          title="拖拽填充"
        />
      )}
    </td>
  );
}, (prev, next) => {
  // Custom comparison for performance
  // 使用 JSON.stringify 比较值，处理数组等复杂类型
  if (JSON.stringify(prev.row[prev.field.id]) !== JSON.stringify(next.row[next.field.id])) return false;
  if (prev.field.id !== next.field.id) return false;
  if (prev.field.type !== next.field.type) return false;
  if (prev.field.componentType !== next.field.componentType) return false;
  if (JSON.stringify(prev.field.config?.options) !== JSON.stringify(next.field.config?.options)) return false;
  if (prev.field.width !== next.field.width) return false;
  if (prev.isPinned !== next.isPinned) return false;
  if (prev.pinnedOffset !== next.pinnedOffset) return false;
  if (prev.assigneeOptions !== next.assigneeOptions) return false;
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.isEditing !== next.isEditing) return false;
  if (prev.isInMultiSelect !== next.isInMultiSelect) return false;
  if (prev.isFillTarget !== next.isFillTarget) return false;
  if (prev.rowIndex !== next.rowIndex) return false;
  
  // Check active users impact
  const prevUser = prev.activeUsers.find(u => u.userId !== prev.currentUserId && u.currentCell?.rowId === prev.row.id && u.currentCell?.fieldId === prev.field.id);
  const nextUser = next.activeUsers.find(u => u.userId !== next.currentUserId && u.currentCell?.rowId === next.row.id && u.currentCell?.fieldId === next.field.id);
  
  if (prevUser !== nextUser) return false;
  
  return true;
});

interface SortableRowProps {
  row: import('@/types').DataRow;
  index: number;
  visibleFields: FieldDefinition[];
  assigneeOptions: AssigneeOption[];
  selectedRowId: string | null;
  selectedFieldId: string | null;
  editingRowId: string | null;
  editingFieldId: string | null;
  multiSelectCells: Set<string>;
  executingCells: Record<string, boolean>;
  pendingCells: Record<string, boolean>;
  onCellClick: (rowId: string, fieldId: string, e: React.MouseEvent) => void;
  onCellDoubleClick: (rowId: string, fieldId: string) => void;
  onCellFocus: (rowId: string, fieldId: string) => void;
  onCellBlur: () => void;
  onEditComplete: () => void;
  updateRowData: (rowId: string, fieldId: string, value: unknown) => void;
  onDeleteRow: (rowId: string) => void;
  activeUsers: ActiveUser[];
  currentUserId: string | null;
  onFillStart: (rowId: string, fieldId: string, rowIndex: number) => void;
  onFillMove: (currentRowIndex: number) => void;
  onFillEnd: () => void;
  fillSourceRowIndex: number | null;
  fillTargetRowIndex: number | null;
  fillFieldId: string | null;
  onDragSelectStart: (rowId: string, fieldId: string, rowIndex: number) => void;
  onDragSelectMove: (rowId: string, fieldId: string, rowIndex: number) => void;
}

const SortableRow = memo(function SortableRow({ 
  row, 
  index, 
  visibleFields,
  assigneeOptions,
  selectedRowId,
  selectedFieldId,
  editingRowId,
  editingFieldId,
  multiSelectCells,
  executingCells,
  pendingCells,
  onCellClick,
  onCellDoubleClick,
  onCellFocus, 
  onCellBlur,
  onEditComplete,
  updateRowData, 
  onDeleteRow, 
  activeUsers, 
  currentUserId,
  onFillStart,
  onFillMove,
  onFillEnd,
  fillSourceRowIndex,
  fillTargetRowIndex,
  fillFieldId,
  onDragSelectStart,
  onDragSelectMove
}: SortableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // 计算当前行是否在填充范围内
  const isInFillRange = fillSourceRowIndex !== null && 
    fillTargetRowIndex !== null && 
    index > fillSourceRowIndex && 
    index <= fillTargetRowIndex;

  const renderCells = () => {
    let runningPinnedOffset = ROW_INDEX_COLUMN_WIDTH;
    return visibleFields.map((field) => {
      let pinnedOffset: number | undefined;
      if (field.isPinned) {
        pinnedOffset = runningPinnedOffset;
        runningPinnedOffset += field.width || DEFAULT_COLUMN_WIDTH;
      }
      const isSelected = selectedRowId === row.id && selectedFieldId === field.id;
      const isEditing = editingRowId === row.id && editingFieldId === field.id;
      const cellKey = `${row.id}|${field.id}`;
      const executingKey = `${row.id}-${field.id}`;
      const isInMultiSelect = multiSelectCells.has(cellKey);
      const isFillTarget = isInFillRange && fillFieldId === field.id;
      const isExecuting = !!executingCells[executingKey];
      const isPending = !!pendingCells[executingKey];
      
      return (
        <TableCell
          key={field.id}
          row={row}
          field={field}
          rowIndex={index}
          isSelected={isSelected}
          isEditing={isEditing}
          isInMultiSelect={isInMultiSelect}
          isExecuting={isExecuting}
          isPending={isPending}
          onCellClick={onCellClick}
          onCellDoubleClick={onCellDoubleClick}
          onCellFocus={onCellFocus}
          onCellBlur={onCellBlur}
          onEditComplete={onEditComplete}
          updateRowData={updateRowData}
          activeUsers={activeUsers}
          currentUserId={currentUserId}
          onFillStart={onFillStart}
          onFillMove={onFillMove}
          onFillEnd={onFillEnd}
          isFillTarget={isFillTarget}
          fillSourceRowIndex={fillSourceRowIndex}
          onDragSelectStart={onDragSelectStart}
          onDragSelectMove={onDragSelectMove}
          isPinned={Boolean(field.isPinned)}
          pinnedOffset={pinnedOffset}
          assigneeOptions={field.type === 'assignee' ? assigneeOptions : undefined}
        />
      );
    });
  };

  return (
    <tr
      ref={setNodeRef}
      style={style}
      data-row-index={index}
      className="border-b hover:bg-muted/50 transition-colors duration-150 group"
    >
      <td className="p-2 text-sm text-muted-foreground border-r border-l w-24 min-w-[96px] max-w-[96px] sticky left-0 bg-background z-20">
        <div className="flex items-center gap-2">
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing hover:bg-gray-100 p-1 rounded"
            title="Drag to reorder"
          >
            <GripVertical className="w-4 h-4 text-gray-400" />
          </button>
          <span>{index + 1}</span>
        </div>
      </td>
      {renderCells()}
      <td className="p-2 border-r border-l sticky right-0 bg-background w-12 min-w-[48px] max-w-[48px]">
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
          onClick={() => onDeleteRow(row.id)}
          title="Delete row"
        >
          <X className="w-4 h-4 text-red-600" />
        </Button>
      </td>
    </tr>
  );
});

function evaluateFilter(row: any, filter: WidgetFilter): boolean {
  const value = row[filter.fieldId];
  const filterValue = filter.value;

  if (value === undefined || value === null) return false;

  const strValue = String(value).toLowerCase();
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

export default function TableView() {
  const currentProject = useAppStore((state) => state.currentProject);
  const selectedRowId = useAppStore((state) => state.selectedRowId);
  const selectedFieldId = useAppStore((state) => state.selectedFieldId);
  const currentUser = useAppStore((state) => state.currentUser);
  const isLoading = useAppStore((state) => state.isLoading);
  const addRow = useAppStore((state) => state.addRow);
  const addField = useAppStore((state) => state.addField);
  const updateRowData = useAppStore((state) => state.updateRowData);
  const batchUpdateCells = useAppStore((state) => state.batchUpdateCells);
  const updateFieldDefinition = useAppStore((state) => state.updateFieldDefinition);
  const deleteRow = useAppStore((state) => state.deleteRow);
  const setSelectedRow = useAppStore((state) => state.setSelectedRow);
  const setSelectedField = useAppStore((state) => state.setSelectedField);
  const reorderRows = useAppStore((state) => state.reorderRows);
  const reorderFields = useAppStore((state) => state.reorderFields);
  const toggleFieldVisibility = useAppStore((state) => state.toggleFieldVisibility);
  const filterState = useAppStore((state) => state.filterState);
  const setFilterState = useAppStore((state) => state.setFilterState);
  const executingCells = useAppStore((state) => state.executingCells);
  const pendingCells = useAppStore((state) => state.pendingCells);
  const fieldExecutionProgress = useAppStore((state) => state.fieldExecutionProgress);
  // 无限滚动
  const rowsPagination = useAppStore((state) => state.rowsPagination);
  const loadMoreRows = useAppStore((state) => state.loadMoreRows);

  const [configPanelFieldId, setConfigPanelFieldId] = useState<string | null>(null);
  const [newFieldId, setNewFieldId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [editingCell, setEditingCell] = useState<{ rowId: string; fieldId: string } | null>(null);
  const [batchExecuteFieldId, setBatchExecuteFieldId] = useState<string | null>(null);
  const multiSelectCellsRef = useRef<Set<string>>(new Set());
  const [, setMultiSelectVersion] = useState(0);
  const forceMultiSelectUpdate = useCallback(() => {
    setMultiSelectVersion((v) => v + 1);
  }, []);
  const multiSelectCells = multiSelectCellsRef.current;
  const [isMultiSelecting, setIsMultiSelecting] = useState(false);
  const [multiSelectStartCell, setMultiSelectStartCell] = useState<{ rowId: string; fieldId: string; rowIndex: number } | null>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const newFieldHeaderRef = useRef<HTMLTableCellElement | null>(null);

  // 填充功能状态
  const [fillState, setFillState] = useState<{
    sourceRowId: string | null;
    sourceFieldId: string | null;
    sourceRowIndex: number | null;
    targetRowIndex: number | null;
  }>({
    sourceRowId: null,
    sourceFieldId: null,
    sourceRowIndex: null,
    targetRowIndex: null,
  });
  const fillStateRef = useRef(fillState);

  useEffect(() => {
    fillStateRef.current = fillState;
  }, [fillState]);

  // 离开页面时，如果有正在执行的任务，提示用户确认
  useEffect(() => {
    const hasExecutingTasks = Object.keys(executingCells).length > 0 || Object.keys(pendingCells).length > 0;
    
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasExecutingTasks) {
        e.preventDefault();
        e.returnValue = '有任务正在执行中，确定要离开吗？';
        return e.returnValue;
      }
    };

    if (hasExecutingTasks) {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [executingCells, pendingCells]);

  // 字段配置面板
  const handleConfigClick = (fieldId: string) => {
    setConfigPanelFieldId(fieldId);
  };

  const handleDuplicateField = (fieldId: string) => {
    const fieldToDuplicate = currentProject?.fields.find(f => f.id === fieldId);
    if (fieldToDuplicate && currentProject) {
      const newField = {
        ...fieldToDuplicate,
        id: `field-${Date.now()}`, // 确保ID唯一
        name: `${fieldToDuplicate.name} (Copy)`,
        order: currentProject.fields.length,
      };
      addField(newField);
      setConfigPanelFieldId(newField.id); // 打开新复制字段的配置
    }
  };

  // 添加字段对话框
  const [isAddFieldOpen, setIsAddFieldOpen] = useState(false);
  const currentProjectId = currentProject?.id ?? null;
  const tableFilters = currentProjectId ? filterState[currentProjectId] || [] : [];

  const handleApplyFilters = useCallback((filters: WidgetFilter[]) => {
    if (!currentProjectId) return;
    setFilterState(currentProjectId, filters);
  }, [currentProjectId, setFilterState]);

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

  // 订阅活跃用户
  useEffect(() => {
    const unsubscribe = collaborationManager.subscribe((users) => {
      setActiveUsers(users);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (newFieldId && newFieldHeaderRef.current && tableContainerRef.current) {
      newFieldHeaderRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'end'
      });

      const timer = setTimeout(() => {
        setNewFieldId(null);
      }, 2000);

      return () => clearTimeout(timer);
    }
  }, [newFieldId]);

  // 当有筛选条件时，自动加载全部数据以确保筛选准确
  useEffect(() => {
    if (tableFilters.length > 0 && rowsPagination.hasMore && !rowsPagination.isLoadingMore) {
      // 有筛选条件且还有未加载的数据，持续加载直到全部加载完
      loadMoreRows();
    }
  }, [tableFilters.length, rowsPagination.hasMore, rowsPagination.isLoadingMore, loadMoreRows]);

  const filteredData = useMemo(() => {
    if (!currentProject) return [];
    if (tableFilters.length === 0) return currentProject.data;

    return currentProject.data.filter(row => {
      // Evaluate first filter
      let result = evaluateFilter(row, tableFilters[0]);

      // Evaluate subsequent filters with logic
      for (let i = 1; i < tableFilters.length; i++) {
        const filter = tableFilters[i];
        const nextResult = evaluateFilter(row, filter);
        
        if (filter.logic === 'or') {
          result = result || nextResult;
        } else {
          result = result && nextResult;
        }
      }

      return result;
    });
  }, [currentProject, tableFilters]);

  const rowVirtualizer = useVirtualizer({
    count: filteredData.length,
    getScrollElement: () => tableContainerRef.current,
    estimateSize: () => 53, // Approximate row height
    overscan: 10,
  });

  // 无限滚动：当滚动到底部时自动加载更多
  useEffect(() => {
    const virtualItems = rowVirtualizer.getVirtualItems();
    if (virtualItems.length === 0) return;
    
    const lastItem = virtualItems[virtualItems.length - 1];
    // 当最后一个可见项接近数据末尾时，加载更多（提前 5 行触发）
    if (
      lastItem.index >= filteredData.length - 5 &&
      rowsPagination.hasMore &&
      !rowsPagination.isLoadingMore
    ) {
      loadMoreRows();
    }
  }, [rowVirtualizer.getVirtualItems(), filteredData.length, rowsPagination.hasMore, rowsPagination.isLoadingMore, loadMoreRows]);

  const currentView = currentProject?.views.find(
    (v) => v.id === currentProject.currentView
  );

  const visibleFieldIds = currentView ? currentView.visibleFields : (currentProject?.fields.map(f => f.id) || []);

  const visibleFields = useMemo(() => {
    if (!currentProject) return [];
    const baseFields = currentView
      ? currentProject.fields.filter((f) => currentView.visibleFields.includes(f.id))
      : currentProject.fields;
    const pinned = baseFields.filter((f) => Boolean(f.isPinned));
    const unpinned = baseFields.filter((f) => !f.isPinned);
    return [...pinned, ...unpinned];
  }, [currentView, currentProject]);

  const pinnedHeaderOffsets = useMemo(() => {
    let offset = ROW_INDEX_COLUMN_WIDTH;
    const map = new Map<string, number>();
    visibleFields.forEach((field) => {
      if (field.isPinned) {
        map.set(field.id, offset);
        offset += field.width || DEFAULT_COLUMN_WIDTH;
      }
    });
    return map;
  }, [visibleFields]);

  const projectMembers = currentProject?.members ?? EMPTY_PROJECT_MEMBERS;
  const assigneeOptions = useMemo<AssigneeOption[]>(() => {
    if (!projectMembers.length) return EMPTY_ASSIGNEE_OPTIONS;
    const unique = new Map<string, AssigneeOption>();
    projectMembers.forEach((member) => {
      const label = member.userName || member.userEmail || '未命名成员';
      if (!member.userId) return;
      unique.set(member.userId, {
        userId: member.userId,
        name: label,
        email: member.userEmail || undefined,
        avatar: member.avatar || undefined,
        role: member.role,
      });
    });
    return Array.from(unique.values());
  }, [projectMembers]);

  const activeField = activeFieldId
    ? visibleFields.find((f) => f.id === activeFieldId)
    : null;

  const handleCellFocus = useCallback((rowId: string, fieldId: string) => {
    // Update active user status
    if (currentUser) {
      collaborationManager.updateCurrentCell(rowId, fieldId);
    }
  }, [currentUser]);

  const handleCellBlur = useCallback(() => {
    if (currentUser) {
      collaborationManager.updateCurrentCell(null, null);
    }
  }, [currentUser]);

  // 编辑完成
  const handleEditComplete = useCallback(() => {
    setEditingCell(null);
    // 清除协作编辑状态
    if (currentUser) {
      collaborationManager.updateCurrentCell(null, null);
    }
  }, [currentUser]);

  const handleCellClick = useCallback((rowId: string, fieldId: string, e: React.MouseEvent) => {
    setSelectedRow(rowId);
    setSelectedField(fieldId);
    // 单击时清除编辑状态，如果点击的是其他单元格
    if (editingCell && (editingCell.rowId !== rowId || editingCell.fieldId !== fieldId)) {
      setEditingCell(null);
    }
    // 单击时清除多选
    const cells = multiSelectCellsRef.current;
    if (cells.size > 0) {
      cells.clear();
      forceMultiSelectUpdate();
    }
  }, [setSelectedRow, setSelectedField, editingCell, forceMultiSelectUpdate]);

  // 双击进入编辑状态
  const handleCellDoubleClick = useCallback((rowId: string, fieldId: string) => {
    setEditingCell({ rowId, fieldId });
    setSelectedRow(rowId);
    setSelectedField(fieldId);
    // 清除多选
    const cells = multiSelectCellsRef.current;
    if (cells.size > 0) {
      cells.clear();
      forceMultiSelectUpdate();
    }
    // 通知协作用户当前正在编辑的单元格
    if (currentUser) {
      collaborationManager.updateCurrentCell(rowId, fieldId);
    }
  }, [setSelectedRow, setSelectedField, currentUser, forceMultiSelectUpdate]);

  // 多选开始（鼠标按下）
  const handleMultiSelectStart = useCallback((rowId: string, fieldId: string, rowIndex: number) => {
    setIsMultiSelecting(true);
    setMultiSelectStartCell({ rowId, fieldId, rowIndex });
    const cells = multiSelectCellsRef.current;
    cells.clear();
    cells.add(`${rowId}|${fieldId}`);
    forceMultiSelectUpdate();
    // 清除编辑状态
    setEditingCell(null);
  }, [forceMultiSelectUpdate]);

  // 多选移动（鼠标移动时）
  const handleMultiSelectMove = useCallback((rowId: string, fieldId: string, rowIndex: number) => {
    if (!isMultiSelecting || !multiSelectStartCell) return;
    
    // 计算选中区域
    const startRowIndex = multiSelectStartCell.rowIndex;
    const endRowIndex = rowIndex;
    const startFieldIndex = visibleFields.findIndex(f => f.id === multiSelectStartCell.fieldId);
    const endFieldIndex = visibleFields.findIndex(f => f.id === fieldId);
    
    const minRow = Math.min(startRowIndex, endRowIndex);
    const maxRow = Math.max(startRowIndex, endRowIndex);
    const minField = Math.min(startFieldIndex, endFieldIndex);
    const maxField = Math.max(startFieldIndex, endFieldIndex);
    
    const cells = multiSelectCellsRef.current;
    cells.clear();
    for (let r = minRow; r <= maxRow; r++) {
      const rowData = filteredData[r];
      if (rowData) {
        for (let f = minField; f <= maxField; f++) {
          const field = visibleFields[f];
          if (field) {
            cells.add(`${rowData.id}|${field.id}`);
          }
        }
      }
    }
    forceMultiSelectUpdate();
  }, [isMultiSelecting, multiSelectStartCell, visibleFields, filteredData, forceMultiSelectUpdate]);

  // 多选结束（鼠标释放）
  const handleMultiSelectEnd = useCallback(() => {
    setIsMultiSelecting(false);
    setMultiSelectStartCell(null);
  }, []);

  // 键盘 Delete 键删除多选内容
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 如果焦点在输入框中，不处理 Delete/Backspace（让输入框自己处理）
      const activeElement = document.activeElement;
      const isInInput = activeElement instanceof HTMLInputElement || 
                        activeElement instanceof HTMLTextAreaElement;
      
      if ((e.key === 'Delete' || e.key === 'Backspace') && !editingCell && !isInInput) {
        // 获取字段类型以确定清空值
        const getEmptyValue = (fieldId: string) => {
          const field = currentProject?.fields.find(f => f.id === fieldId);
          if (field?.type === 'multi-select') return [];
          if (field?.type === 'single-select') return '';
          return '';
        };
        
        // 多选删除 - 使用批量更新
        const multiSelectRef = multiSelectCellsRef.current;
        if (multiSelectRef.size > 0) {
          e.preventDefault();
          // 构建批量更新数组
          const updates: Array<{ rowId: string; fieldId: string; value: unknown }> = [];
          multiSelectRef.forEach(cellKey => {
            const [rowId, fieldId] = cellKey.split('|');
            if (rowId && fieldId) {
              updates.push({ rowId, fieldId, value: getEmptyValue(fieldId) });
            }
          });
          // 批量清空选中的单元格
          if (updates.length > 0) {
            batchUpdateCells(updates);
          }
          // 清除多选
          multiSelectRef.clear();
          forceMultiSelectUpdate();
        }
        // 单选删除 - 当有选中的单元格但没有多选时
        else if (selectedRowId && selectedFieldId) {
          e.preventDefault();
          updateRowData(selectedRowId, selectedFieldId, getEmptyValue(selectedFieldId));
        }
      }
      // Escape 键取消编辑或多选
      if (e.key === 'Escape') {
        setEditingCell(null);
        const cells = multiSelectCellsRef.current;
        if (cells.size > 0) {
          cells.clear();
          forceMultiSelectUpdate();
        }
        // 清除协作编辑状态
        if (currentUser) {
          collaborationManager.updateCurrentCell(null, null);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [editingCell, updateRowData, batchUpdateCells, currentUser, selectedRowId, selectedFieldId, forceMultiSelectUpdate, currentProject]);

  const handleAddField = useCallback((field: FieldDefinition) => {
    addField(field);
    setNewFieldId(field.id);
  }, [addField]);

  const handleQuickAddField = useCallback(() => {
    if (!currentProject) return;
    const newField: FieldDefinition = {
      id: `field-${Date.now()}`,
      name: 'New Field',
      type: 'text',
      componentType: 'input',
      isPinned: false,
      config: {
        tool: 'user-input',
        reasoningEffort: 'Low',
        aiCitations: false,
        prompt: ''
      },
      layout: {
        x: (currentProject.fields.length * 4) % 12,
        y: Math.floor(currentProject.fields.length * 4 / 12) * 4,
        w: 4,
        h: 4
      }
    };
    handleAddField(newField);
  }, [currentProject?.fields.length, handleAddField]);

  const handleResizeColumn = useCallback((fieldId: string, newWidth: number) => {
    updateFieldDefinition(fieldId, { width: newWidth });
  }, [updateFieldDefinition]);

  // Drag and drop for columns (fields)
  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveFieldId(event.active.id as string);
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    if (!currentProject) return;
    const { active, over } = event;
    setActiveFieldId(null);

    if (over && active.id !== over.id) {
      const oldIndex = visibleFields.findIndex((f) => f.id === active.id);
      const newIndex = visibleFields.findIndex((f) => f.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        // Find the actual indices in the full fields array
        const fullOldIndex = currentProject.fields.findIndex((f) => f.id === active.id);
        const fullNewIndex = currentProject.fields.findIndex((f) => f.id === over.id);
        reorderFields(fullOldIndex, fullNewIndex);
      }
    }
  }, [visibleFields, currentProject, reorderFields]);

  // Drag and drop for rows (optional, keep as before)
  const handleRowDragEnd = useCallback((event: DragEndEvent) => {
    if (!currentProject) return;
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = currentProject.data.findIndex((row) => row.id === active.id);
      const newIndex = currentProject.data.findIndex((row) => row.id === over.id);

      if (oldIndex !== -1 && newIndex !== -1) {
        reorderRows(oldIndex, newIndex);
      }
    }
  }, [currentProject, reorderRows]);

  // 填充拖拽处理
  const handleFillStart = useCallback((rowId: string, fieldId: string, rowIndex: number) => {
    setFillState({
      sourceRowId: rowId,
      sourceFieldId: fieldId,
      sourceRowIndex: rowIndex,
      targetRowIndex: rowIndex
    });
  }, []);

  const handleFillMove = useCallback((currentRowIndex: number) => {
    setFillState(prev => ({
      ...prev,
      targetRowIndex: currentRowIndex > (prev.sourceRowIndex ?? 0) ? currentRowIndex : prev.sourceRowIndex
    }));
  }, []);

  const handleFillEnd = useCallback(() => {
    // 使用 ref 获取最新的填充状态
    const currentFillState = fillStateRef.current;
    
    if (!currentProject || !currentFillState.sourceRowId || !currentFillState.sourceFieldId || 
        currentFillState.sourceRowIndex === null || currentFillState.targetRowIndex === null) {
      setFillState({ sourceRowId: null, sourceFieldId: null, sourceRowIndex: null, targetRowIndex: null });
      return;
    }

    // 如果没有拖动（源和目标相同），直接返回
    if (currentFillState.sourceRowIndex >= currentFillState.targetRowIndex) {
      setFillState({ sourceRowId: null, sourceFieldId: null, sourceRowIndex: null, targetRowIndex: null });
      return;
    }

    const sourceRow = filteredData.find(r => r.id === currentFillState.sourceRowId);
    if (!sourceRow) {
      setFillState({ sourceRowId: null, sourceFieldId: null, sourceRowIndex: null, targetRowIndex: null });
      return;
    }

    const sourceValue = sourceRow[currentFillState.sourceFieldId];
    
    // 填充源行之后的所有目标行
    for (let i = currentFillState.sourceRowIndex + 1; i <= currentFillState.targetRowIndex; i++) {
      const targetRow = filteredData[i];
      if (targetRow) {
        updateRowData(targetRow.id, currentFillState.sourceFieldId, sourceValue);
      }
    }

    setFillState({ sourceRowId: null, sourceFieldId: null, sourceRowIndex: null, targetRowIndex: null });
  }, [currentProject, filteredData, updateRowData]);

  // 加载状态显示
  if (isLoading && !currentProject) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full" />
          <span>加载中...</span>
        </div>
      </div>
    );
  }

  if (!currentProject) {
    return null;
  }

  return (
    <TooltipProvider>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex-1 flex overflow-hidden flex-col">
          {/* View badges - Fixed width container */}
          <div className="flex items-center gap-2 p-4 border-b overflow-hidden">
            {currentProject.views.map((view) => (
              <Badge
                key={view.id}
                variant={view.id === currentProject.currentView ? 'default' : 'outline'}
                className="cursor-pointer whitespace-nowrap"
                onClick={() => {
                  // TODO: Implement view switching
                }}
              >
                {view.name}
              </Badge>
            ))}
            <Button variant="ghost" size="sm" className="h-6 w-6 p-0 rounded-full">
              <Plus className="w-4 h-4" />
            </Button>
          </div>

          {/* Toolbar - Fixed width container */}
          <div className="flex items-center justify-between p-4 border-b overflow-hidden">
            <div className="flex items-center gap-2">
              <FilterPopover
                fields={currentProject.fields}
                rows={currentProject.data}
                filters={tableFilters}
                onApply={handleApplyFilters}
                members={currentProject.members}
              />
              <FieldVisibilityToggle
                fields={currentProject.fields}
                visibleFields={visibleFieldIds}
                onToggle={toggleFieldVisibility}
              />
              <HistoryButton />
            </div>
          </div>

          {/* Main table container */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 flex overflow-hidden relative pr-12">


              {/* Scrollable table area with virtual scrolling */}
              <div className="flex-1 min-h-0 w-full max-w-full relative">
                <div
                  ref={tableContainerRef}
                  className="h-full w-full overflow-auto table-container"
                >
                  <table
                    className="border-collapse w-full"
                    style={{ tableLayout: 'fixed' }}
                  >
                    <thead className="sticky top-0 bg-background z-40">
                      <tr className="border-b">
                        <th className="text-left px-2 py-3 font-semibold text-sm w-24 border-r border-l min-w-[96px] max-w-[96px] sticky left-0 bg-background z-50">#</th>
                        <SortableContext
                          items={visibleFields.map((f) => f.id)}
                          strategy={horizontalListSortingStrategy}
                        >
                          {visibleFields.map((field) => (
                            <SortableHeader
                              key={field.id}
                              field={field}
                              isNew={field.id === newFieldId}
                              isConfigOpen={configPanelFieldId === field.id}
                              onOpenConfig={() => handleConfigClick(field.id)}
                              onCloseConfig={() => setConfigPanelFieldId(null)}
                              onDuplicateField={() => handleDuplicateField(field.id)}
                              onResizeColumn={handleResizeColumn}
                              registerNewFieldRef={field.id === newFieldId ? (node) => {
                                if (node) {
                                  newFieldHeaderRef.current = node;
                                }
                              } : undefined}
                              pinnedOffset={pinnedHeaderOffsets.get(field.id)}
                              onBatchExecute={() => setBatchExecuteFieldId(field.id)}
                              executionProgress={fieldExecutionProgress[field.id] || null}
                            />
                          ))}
                        </SortableContext>
                      </tr>
                    </thead>
                    <tbody>
                      {rowVirtualizer.getVirtualItems().length > 0 && (
                        <tr style={{ height: `${rowVirtualizer.getVirtualItems()[0].start}px` }}>
                          <td colSpan={visibleFields.length + 1} />
                        </tr>
                      )}
                      {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                        const row = filteredData[virtualRow.index];
                        return (
                          <SortableRow
                            key={row.id}
                            row={row}
                            index={virtualRow.index}
                            visibleFields={visibleFields}
                            assigneeOptions={assigneeOptions}
                            selectedRowId={selectedRowId}
                            selectedFieldId={selectedFieldId}
                            onCellClick={handleCellClick}
                            onCellFocus={handleCellFocus}
                            onCellBlur={handleCellBlur}
                            updateRowData={updateRowData}
                            onDeleteRow={deleteRow}
                            activeUsers={activeUsers}
                            currentUserId={currentUser?.id || null}
                            onFillStart={handleFillStart}
                            onFillMove={handleFillMove}
                            onFillEnd={handleFillEnd}
                            fillSourceRowIndex={fillState.sourceRowIndex}
                            fillTargetRowIndex={fillState.targetRowIndex}
                            fillFieldId={fillState.sourceFieldId}
                            editingRowId={editingCell?.rowId || null}
                            editingFieldId={editingCell?.fieldId || null}
                            multiSelectCells={multiSelectCells}
                            onCellDoubleClick={handleCellDoubleClick}
                            onEditComplete={handleEditComplete}
                            onDragSelectStart={handleMultiSelectStart}
                            onDragSelectMove={handleMultiSelectMove}
                            executingCells={executingCells}
                            pendingCells={pendingCells}
                          />
                        );
                      })}
                      {rowVirtualizer.getVirtualItems().length > 0 && (
                        <tr style={{ height: `${rowVirtualizer.getTotalSize() - rowVirtualizer.getVirtualItems()[rowVirtualizer.getVirtualItems().length - 1].end}px` }}>
                          <td colSpan={visibleFields.length + 1} />
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              {/* Fixed add field button - Always visible at right, outside scroll area */}
              <div className="w-12 flex-shrink-0 border-l bg-background flex flex-col z-30 pointer-events-none">
                <div className="h-[49px] border-b flex items-center justify-center shadow-[-2px_0_4px_rgba(0,0,0,0.05)]">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 hover:bg-blue-50 hover:text-blue-600 transition-colors pointer-events-auto"
                    onClick={handleQuickAddField}
                    title="添加字段"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* 无限滚动加载指示器 */}
            {rowsPagination.isLoadingMore && (
              <div className="p-3 border-t bg-muted/30 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                <span>
                  {tableFilters.length > 0 
                    ? '加载完整数据以完成筛选...' 
                    : '加载更多数据...'}
                </span>
              </div>
            )}
            
            {/* 数据加载进度提示 */}
            {rowsPagination.total > 0 && currentProject && (
              <div className="px-4 py-1 text-xs text-muted-foreground border-t bg-muted/20 flex items-center justify-between">
                <span>
                  已加载 {currentProject.data.length} / {rowsPagination.total} 行
                </span>
                {rowsPagination.hasMore && !rowsPagination.isLoadingMore && (
                  <span className="text-blue-500">滚动加载更多</span>
                )}
              </div>
            )}

            {/* Fixed add new row button - Always visible at bottom */}
            <div className="p-4 border-t bg-background flex-shrink-0">
              <Button variant="outline" onClick={addRow} className="w-full">
                <Plus className="h-4 w-4 mr-2" />
                New entity
              </Button>
            </div>
          </div>

        </div >

        {/* Drag Overlay for columns */}
        <DragOverlay>
          {
            activeField ? (
              <div className="bg-white border-2 border-blue-500 rounded px-4 py-2 shadow-lg">
                <div className="flex items-center gap-2">
                  <GripVertical className="w-4 h-4 text-gray-400" />
                  <span className="font-semibold text-sm">{activeField.name}</span>
                </div>
              </div>
            ) : null
          }
        </DragOverlay>
      </DndContext >

      {/* Batch Execute Dialog */}
      <BatchExecuteDialog
        open={batchExecuteFieldId !== null}
        onOpenChange={(open) => {
          if (!open) setBatchExecuteFieldId(null);
        }}
        field={currentProject?.fields.find(f => f.id === batchExecuteFieldId) || null}
      />
    </TooltipProvider >
  );
}

