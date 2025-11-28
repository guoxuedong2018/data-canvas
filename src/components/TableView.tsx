import { useState, useEffect, useRef, memo, useMemo, useCallback } from 'react';
import { Plus, Filter, ChevronDown, Settings2, GripVertical, AlertTriangle, Eye, Check, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
import type { FieldDefinition } from '@/types';
import type { ActiveUser } from '@/types';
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

interface SortableHeaderProps {
  field: FieldDefinition;
  isNew: boolean;
  onConfigClick: () => void;
  onResizeColumn: (fieldId: string, newWidth: number) => void;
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

function SortableHeader({ field, isNew, onConfigClick, onResizeColumn }: SortableHeaderProps) {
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

  const columnWidth = field.width || 200;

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

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
    background: isDragging ? 'rgba(59,130,246,0.1)' : undefined,
    width: `${columnWidth}px`,
    minWidth: `${columnWidth}px`,
    maxWidth: `${columnWidth}px`,
  };

  // 获取字段类型的显示文本
  const fieldTypeOptions = [
    { value: 'auto', label: 'Auto', icon: '⚡' },
    { value: 'text', label: 'Text', icon: '📝' },
    { value: 'markdown', label: 'Markdown', icon: '📄' },
    { value: 'file', label: 'File', icon: '📁' },
    { value: 'number', label: 'Number', icon: '#' },
    { value: 'collection', label: 'Collection', icon: '📚' },
    { value: 'single-select', label: 'Single Select', icon: '◎' },
    { value: 'multi-select', label: 'Multi Select', icon: '☑' },
    { value: 'url', label: 'URL', icon: '🔗' },
    { value: 'image', label: 'Image', icon: '🖼️' },
    { value: 'video', label: 'Video', icon: '🎥' },
    { value: 'iframe', label: 'iFrame', icon: '📺' },
    { value: 'reference', label: 'Reference', icon: '↗' },
    { value: 'json', label: 'JSON', icon: '{}' },
    { value: 'hub', label: 'Hub', icon: '⚙' },
    { value: 'page-splitter', label: 'Page Splitter', icon: '📄' },
  ];
  const typeInfo = fieldTypeOptions.find(t => t.value === field.type);

  return (
    <th
      ref={setNodeRef}
      style={style}
      className={`text-left px-2 py-3 font-semibold text-sm border-r border-l group relative ${isNew ? 'bg-blue-50 animate-pulse' : ''
        }`}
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
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
          onClick={onConfigClick}
        >
          <Settings2 className="w-3 h-3" />
        </Button>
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

interface TableCellProps {
  row: import('@/types').DataRow;
  field: FieldDefinition;
  rowIndex: number;
  isSelected: boolean;
  isEditing: boolean;
  isInMultiSelect: boolean;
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
}

const TableCell = memo(function TableCell({ 
  row, 
  field, 
  rowIndex,
  isSelected,
  isEditing,
  isInMultiSelect,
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
  onDragSelectMove
}: TableCellProps) {
  const [localValue, setLocalValue] = useState(String(row[field.id] || ''));
  const inputRef = useRef<HTMLInputElement>(null);
  const cellRef = useRef<HTMLTableCellElement>(null);

  // 当row数据变化时同步到localValue
  useEffect(() => {
    setLocalValue(String(row[field.id] || ''));
  }, [row, field.id]);

  // 进入编辑模式时自动聚焦输入框
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // 检查是否有其他用户正在编辑这个单元格
  const otherUser = activeUsers.find(
    u => u.userId !== currentUserId &&
      u.currentCell?.rowId === row.id &&
      u.currentCell?.fieldId === field.id
  );

  const handleBlur = () => {
    onCellBlur();
    // 失焦时保存并退出编辑模式
    if (isEditing) {
      updateRowData(row.id, field.id, localValue);
      onEditComplete();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      updateRowData(row.id, field.id, localValue);
      onEditComplete();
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
  const cellClassName = `p-2 border-r border-l cursor-pointer relative w-[200px] min-w-[200px] max-w-[200px] ${
    otherUser ? 'bg-yellow-50 border-yellow-300' : ''
  } ${isEditing ? 'ring-2 ring-blue-400' : ''} ${
    isSelected && !isEditing ? 'ring-2 ring-blue-500 bg-blue-50' : ''
  } ${isInMultiSelect ? 'bg-blue-100 ring-1 ring-blue-400' : ''} ${
    isFillTarget ? 'bg-blue-100 border-blue-300' : ''
  }`;

  return (
    <td 
      ref={cellRef} 
      className={cellClassName} 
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
      {field.type === 'url' && row[field.id] && !isEditing ? (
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
        <Input
          ref={inputRef}
          value={localValue}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onClick={(e) => e.stopPropagation()}
          className="border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 px-0"
        />
      ) : (
        <div className="truncate select-none" title={localValue}>
          {localValue || <span className="text-gray-400">-</span>}
        </div>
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
  if (prev.row[prev.field.id] !== next.row[next.field.id]) return false;
  if (prev.field.id !== next.field.id) return false;
  if (prev.field.width !== next.field.width) return false;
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
  selectedRowId: string | null;
  selectedFieldId: string | null;
  editingRowId: string | null;
  editingFieldId: string | null;
  multiSelectCells: Set<string>;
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
  selectedRowId,
  selectedFieldId,
  editingRowId,
  editingFieldId,
  multiSelectCells,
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
      {visibleFields.map((field) => {
        const isSelected = selectedRowId === row.id && selectedFieldId === field.id;
        const isEditing = editingRowId === row.id && editingFieldId === field.id;
        const cellKey = `${row.id}|${field.id}`;
        const isInMultiSelect = multiSelectCells.has(cellKey);
        const isFillTarget = isInFillRange && fillFieldId === field.id;
        
        return (
          <TableCell
            key={field.id}
            row={row}
            field={field}
            rowIndex={index}
            isSelected={isSelected}
            isEditing={isEditing}
            isInMultiSelect={isInMultiSelect}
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
          />
        );
      })}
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
  const {
    currentProject,
    viewMode,
    selectedRowId,
    selectedFieldId,
    currentUser,
    registeredUsers,
    isLoading,
    addRow,
    addField,
    updateRowData,
    batchUpdateCells,
    updateFieldDefinition,
    deleteField,
    deleteRow,
    setSelectedRow,
    setViewMode,
    setSelectedField,
    reorderRows,
    reorderFields,
    navigateRow,
    toggleFieldVisibility,
    filterState,
    setFilterState
  } = useAppStore();

  const [configPanelFieldId, setConfigPanelFieldId] = useState<string | null>(null);
  const [newFieldId, setNewFieldId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  
  // 编辑状态
  const [editingCell, setEditingCell] = useState<{ rowId: string; fieldId: string } | null>(null);
  
  // 多选状态
  const [multiSelectCells, setMultiSelectCells] = useState<Set<string>>(new Set());
  const [multiSelectStartCell, setMultiSelectStartCell] = useState<{ rowId: string; fieldId: string; rowIndex: number } | null>(null);
  const [isMultiSelecting, setIsMultiSelecting] = useState(false);
  
  // 填充拖拽状态
  const [fillState, setFillState] = useState<{
    sourceRowId: string | null;
    sourceFieldId: string | null;
    sourceRowIndex: number | null;
    targetRowIndex: number | null;
  }>({
    sourceRowId: null,
    sourceFieldId: null,
    sourceRowIndex: null,
    targetRowIndex: null
  });
  
  // 使用 ref 保存填充状态，避免闭包问题
  const fillStateRef = useRef(fillState);
  fillStateRef.current = fillState;
  
  const tableFilters = currentProject ? (filterState[currentProject.id] || []) : [];
  const setTableFilters = (filters: WidgetFilter[]) => {
    if (currentProject) {
      setFilterState(currentProject.id, filters);
    }
  };

  const tableContainerRef = useRef<HTMLDivElement>(null);
  const newFieldHeaderRef = useRef<HTMLTableCellElement>(null);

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

  // 不再使用虚拟滚动，直接渲染所有行

  const filteredData = useMemo(() => {
    if (!currentProject) return [];
    return currentProject.data.filter(row => {
      if (tableFilters.length === 0) return true;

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

  const currentView = currentProject?.views.find(
    (v) => v.id === currentProject.currentView
  );

  const visibleFieldIds = currentView ? currentView.visibleFields : (currentProject?.fields.map(f => f.id) || []);

  const visibleFields = useMemo(() => {
    if (!currentProject) return [];
    return currentView
      ? currentProject.fields.filter((f) => currentView.visibleFields.includes(f.id))
      : currentProject.fields;
  }, [currentView, currentProject]);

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
    setMultiSelectCells(new Set());
  }, [setSelectedRow, setSelectedField, editingCell]);

  // 双击进入编辑状态
  const handleCellDoubleClick = useCallback((rowId: string, fieldId: string) => {
    setEditingCell({ rowId, fieldId });
    setSelectedRow(rowId);
    setSelectedField(fieldId);
    // 清除多选
    setMultiSelectCells(new Set());
    // 通知协作用户当前正在编辑的单元格
    if (currentUser) {
      collaborationManager.updateCurrentCell(rowId, fieldId);
    }
  }, [setSelectedRow, setSelectedField, currentUser]);

  // 多选开始（鼠标按下）
  const handleMultiSelectStart = useCallback((rowId: string, fieldId: string, rowIndex: number) => {
    setIsMultiSelecting(true);
    setMultiSelectStartCell({ rowId, fieldId, rowIndex });
    setMultiSelectCells(new Set([`${rowId}|${fieldId}`]));
    // 清除编辑状态
    setEditingCell(null);
  }, []);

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
    
    const newSelection = new Set<string>();
    for (let r = minRow; r <= maxRow; r++) {
      const rowData = filteredData[r];
      if (rowData) {
        for (let f = minField; f <= maxField; f++) {
          const field = visibleFields[f];
          if (field) {
            newSelection.add(`${rowData.id}|${field.id}`);
          }
        }
      }
    }
    setMultiSelectCells(newSelection);
  }, [isMultiSelecting, multiSelectStartCell, visibleFields, filteredData]);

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
        // 多选删除 - 使用批量更新
        if (multiSelectCells.size > 0) {
          e.preventDefault();
          // 构建批量更新数组
          const updates: Array<{ rowId: string; fieldId: string; value: unknown }> = [];
          multiSelectCells.forEach(cellKey => {
            const [rowId, fieldId] = cellKey.split('|');
            if (rowId && fieldId) {
              updates.push({ rowId, fieldId, value: '' });
            }
          });
          // 批量清空选中的单元格
          if (updates.length > 0) {
            batchUpdateCells(updates);
          }
          // 清除多选
          setMultiSelectCells(new Set());
        }
        // 单选删除 - 当有选中的单元格但没有多选时
        else if (selectedRowId && selectedFieldId) {
          e.preventDefault();
          updateRowData(selectedRowId, selectedFieldId, '');
        }
      }
      // Escape 键取消编辑或多选
      if (e.key === 'Escape') {
        setEditingCell(null);
        setMultiSelectCells(new Set());
        // 清除协作编辑状态
        if (currentUser) {
          collaborationManager.updateCurrentCell(null, null);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [multiSelectCells, editingCell, updateRowData, batchUpdateCells, currentUser, selectedRowId, selectedFieldId]);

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
      config: {
        tool: 'GPT-5',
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
                onApply={setTableFilters}
              />
              <FieldVisibilityToggle
                fields={currentProject.fields}
                visibleFields={visibleFieldIds}
                onToggle={toggleFieldVisibility}
              />
              <HistoryButton />
            </div>

            {/* Total rows info */}
            <div className="flex items-center gap-4 flex-shrink-0">
              <span className="text-sm text-gray-600">
                {filteredData.length} rows total
                {tableFilters.length > 0 && <span className="text-xs text-gray-400 ml-1">(filtered from {currentProject.data.length})</span>}
              </span>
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
                              onConfigClick={() => setConfigPanelFieldId(field.id)}
                              onResizeColumn={handleResizeColumn}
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

            {/* Fixed add new row button - Always visible at bottom */}
            <div className="p-4 border-t bg-background flex-shrink-0">
              <Button variant="outline" onClick={addRow} className="w-full">
                <Plus className="h-4 w-4 mr-2" />
                New entity
              </Button>
            </div>
          </div>

          {/* Field Config Panel */}
          {
            configPanelFieldId && (
              <>
                {/* Backdrop */}
                <div
                  className="fixed inset-0 bg-black/20 z-40"
                  onClick={() => setConfigPanelFieldId(null)}
                />
                {/* Panel */}
                <div className="relative z-50">
                  <FieldConfigPanel
                    fieldId={configPanelFieldId}
                    onClose={() => setConfigPanelFieldId(null)}
                  />
                </div>
              </>
            )
          }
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
    </TooltipProvider >
  );
}

