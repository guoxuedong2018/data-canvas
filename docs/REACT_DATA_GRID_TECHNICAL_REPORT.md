# react-data-grid 技术摸底报告

> **文档版本**: v1.0  
> **更新日期**: 2025-12-29  
> **维护团队**: Data Canvas 前端团队

---

## 📋 目录

1. [概述](#概述)
2. [组件版本与依赖](#组件版本与依赖)
3. [核心能力特性](#核心能力特性)
4. [架构设计](#架构设计)
5. [增删改查实现](#增删改查实现)
6. [二次开发功能](#二次开发功能)
7. [性能优化](#性能优化)
8. [最佳实践](#最佳实践)
9. [已知问题与解决方案](#已知问题与解决方案)

---

## 概述

### 项目背景

本项目在 Build 模式的表格视图中采用了 **react-data-grid** 作为核心表格组件，替代了原有的自定义表格实现。该组件提供了高性能的虚拟滚动、丰富的交互能力和良好的扩展性。

### 迁移历程

- **迁移时间**: 2025-12-11
- **迁移范围**: Build 模式表格核心区域
- **迁移文档**: `docs/TABLE_MIGRATION_PLAN.md`
- **迁移状态**: ✅ 已完成（Phase 1-5）

### 技术选型理由

| 特性 | 自定义实现 | react-data-grid |
|------|-----------|-----------------|
| 虚拟滚动 | 需自行实现 | ✅ 内置支持 |
| 列拖拽排序 | 需自行实现 | ✅ 内置支持 |
| 单元格编辑 | 需自行实现 | ✅ 内置支持 |
| 性能优化 | 需持续优化 | ✅ 已优化 |
| 维护成本 | 高 | 低 |
| 社区支持 | 无 | ✅ 活跃 |

---

## 组件版本与依赖

### 核心依赖

```json
{
  "react-data-grid": "^7.0.0-beta.47",
  "react": "^18.3.1",
  "react-dom": "^18.3.1"
}
```

### 相关类型定义

```json
{
  "@types/react": "^18.3.22",
  "@types/react-dom": "^18.3.7"
}
```

### 样式依赖

```typescript
import 'react-data-grid/lib/styles.css';  // 官方样式
import './styles.css';                     // 自定义样式覆盖
```

---

## 核心能力特性

### 1. 原生功能

react-data-grid 提供的开箱即用功能：

#### 1.1 虚拟滚动

- **实现方式**: 内置虚拟滚动引擎
- **性能**: 支持 10 万+ 行数据流畅滚动
- **配置**: 无需额外配置，自动启用

```typescript
<DataGrid
  rows={rows}           // 完整数据集
  columns={columns}     // 列配置
  // 虚拟滚动自动生效
/>
```

#### 1.2 列操作

| 功能 | API | 说明 |
|------|-----|------|
| 列宽调整 | `resizable: true` | 拖拽列边界调整宽度 |
| 列冻结 | `frozen: true` | 固定列到左侧 |
| 列拖拽排序 | `onColumnsReorder` | 拖拽列头重新排序 |
| 列显隐 | 动态过滤 columns | 控制列的显示/隐藏 |

```typescript
const column: Column<DataRow> = {
  key: 'fieldId',
  name: '字段名',
  width: 200,
  minWidth: 100,
  maxWidth: 600,
  frozen: false,      // 是否冻结
  resizable: true,    // 是否可调整宽度
  sortable: true,     // 是否可排序
  draggable: true,    // 是否可拖拽
};
```

#### 1.3 行操作

| 功能 | API | 说明 |
|------|-----|------|
| 行选择 | `SelectColumn` | 内置多选列 |
| 行点击 | `onCellClick` | 单元格点击事件 |
| 行更新 | `onRowsChange` | 行数据变更回调 |

```typescript
<DataGrid
  rows={rows}
  columns={[SelectColumn, ...dataColumns]}  // 添加选择列
  selectedRows={selectedRows}
  onSelectedRowsChange={setSelectedRows}
  onRowsChange={handleRowsChange}
/>
```

#### 1.4 单元格编辑

| 功能 | API | 说明 |
|------|-----|------|
| 内联编辑 | `renderEditCell` | 自定义编辑器 |
| 编辑提交 | `onRowsChange` | 编辑完成回调 |
| 编辑取消 | `onClose(false)` | 取消编辑 |

```typescript
const column: Column<DataRow> = {
  key: 'fieldId',
  name: '字段名',
  renderEditCell: (props) => <TextEditor {...props} />,
};
```

#### 1.5 复制粘贴

| 功能 | API | 说明 |
|------|-----|------|
| 复制 | `onCopy` | 复制选中单元格 |
| 粘贴 | `onPaste` | 粘贴到选中单元格 |
| 拖拽填充 | `onFill` | Excel 风格填充 |

```typescript
<DataGrid
  onCopy={handleCopy}
  onPaste={handlePaste}
  onFill={handleFill}
/>
```

### 2. 支持的字段类型

项目中实现的字段类型及其对应的渲染器/编辑器：

| 字段类型 | 渲染器 | 编辑器 | 说明 |
|---------|--------|--------|------|
| `text` | TextCell | TextEditor | 文本字段 |
| `markdown` | TextCell | TextEditor | Markdown 文本 |
| `json` | TextCell | TextEditor | JSON 数据 |
| `url` | UrlCell | TextEditor | URL 链接 |
| `number` | NumberCell | NumberEditor | 数字字段 |
| `single-select` | SelectCell | SelectEditor | 单选下拉 |
| `multi-select` | MultiSelectCell | TagsEditor | 多选标签 |
| `assignee` | AssigneeCell | AssigneeEditor | 成员分配 |
| `image` | MediaCell | - | 图片展示（只读） |
| `video` | MediaCell | - | 视频展示（只读） |
| `iframe` | MediaCell | - | 嵌入框架（只读） |

---

## 架构设计

### 1. 目录结构

```
src/components/TableViewV2/
├── index.tsx                    # 主入口，DataGrid 集成
├── columns.tsx                  # 列定义映射逻辑
├── types.ts                     # 类型定义
├── styles.css                   # 自定义样式
├── cells/                       # 单元格渲染器
│   ├── TextCell.tsx            # 文本单元格
│   ├── SelectCell.tsx          # 单选单元格
│   ├── MultiSelectCell.tsx     # 多选单元格
│   ├── AssigneeCell.tsx        # 成员单元格
│   ├── NumberCell.tsx          # 数字单元格
│   ├── UrlCell.tsx             # URL 单元格
│   ├── MediaCell.tsx           # 媒体单元格
│   ├── FieldHeader.tsx         # 列头组件
│   ├── CellTooltip.tsx         # 单元格提示
│   └── CellTypingWrapper.tsx   # 输入状态包装器
├── editors/                     # 单元格编辑器
│   ├── TextEditor.tsx          # 文本编辑器
│   ├── SelectEditor.tsx        # 单选编辑器
│   ├── TagsEditor.tsx          # 多选编辑器
│   ├── AssigneeEditor.tsx      # 成员编辑器
│   ├── NumberEditor.tsx        # 数字编辑器
│   ├── withCellLock.tsx        # 锁定 HOC
│   └── useEditorBase.ts        # 编辑器基类 Hook
└── hooks/                       # 自定义 Hooks
    ├── useCollaboration.tsx    # 协作状态管理
    ├── withCollaboration.tsx   # 协作高亮 HOC
    └── useColumnDragIndicator.ts # 列拖拽指示器
```

### 2. 组件层级

```
TableView (容器组件)
├── Toolbar (工具栏)
│   ├── FilterPopover (筛选)
│   ├── FieldVisibilityToggle (字段显隐)
│   └── HistoryButton (历史记录)
├── TableViewV2 (核心表格)
│   ├── CollaborationProvider (协作上下文)
│   │   └── DataGrid (react-data-grid)
│   │       ├── SelectColumn (选择列)
│   │       ├── IndexColumn (序号列)
│   │       └── DataColumns (数据列)
│   │           ├── FieldHeader (列头)
│   │           ├── Cell (单元格渲染器)
│   │           └── Editor (单元格编辑器)
├── AddFieldButton (添加字段)
├── AddRowButton (添加行)
└── BatchExecuteDialog (批量执行)
```

### 3. 数据流

```
用户操作
    ↓
DataGrid 事件 (onRowsChange, onCellClick, etc.)
    ↓
TableViewV2 事件处理
    ↓
乐观更新 (optimisticUpdateManager)
    ↓
API 调用 (updateCell, addRow, etc.)
    ↓
Store 更新 (Zustand)
    ↓
WebSocket 广播 (协作)
    ↓
其他用户接收更新
    ↓
DataGrid 重新渲染
```

---

## 增删改查实现

### 1. 查询（Read）

#### 1.1 数据获取

```typescript
// src/components/TableView.tsx
const rows = useAppStore(state => state.rows);
const fields = useAppStore(state => state.fields);

// 应用筛选
const filteredRows = useMemo(() => {
  if (!activeFilter) return rows;
  return rows.filter(row => evaluateFilter(row, activeFilter, fields));
}, [rows, activeFilter, fields]);
```

#### 1.2 虚拟滚动渲染

```typescript
// src/components/TableViewV2/index.tsx
<DataGrid
  rows={localRows}              // 本地行状态
  columns={columns}             // 列配置
  rowHeight={35}                // 行高
  headerRowHeight={40}          // 表头高度
  // 虚拟滚动自动处理
/>
```

### 2. 新增（Create）

#### 2.1 添加行

```typescript
// src/components/TableView.tsx
const handleAddRow = useCallback(async () => {
  const newRow: DataRow = {
    id: `temp-${Date.now()}`,
    ...Object.fromEntries(fields.map(f => [f.id, ''])),
  };
  
  // 乐观更新
  addRow(newRow);
  
  // API 调用
  const result = await fetch('/api/rows', {
    method: 'POST',
    body: JSON.stringify(newRow),
  });
  
  // 更新真实 ID
  if (result.ok) {
    const { id } = await result.json();
    updateRowId(newRow.id, id);
  }
}, [fields, addRow, updateRowId]);
```

#### 2.2 在指定行后插入

```typescript
// src/components/TableViewV2/columns.tsx
export function createIndexColumn(
  onGoToReview?: (rowId: string) => void,
  onInsertRowAfter?: (afterRowId: string) => void
): Column<DataRow> {
  return {
    key: '__index__',
    name: '#',
    renderCell: ({ row, rowIdx }) => (
      <div className="group">
        <button
          onClick={() => onInsertRowAfter?.(row.id)}
          className="opacity-0 group-hover:opacity-100"
        >
          +
        </button>
        <span>{rowIdx + 1}</span>
      </div>
    ),
  };
}
```

### 3. 更新（Update）

#### 3.1 单元格编辑

```typescript
// src/components/TableViewV2/index.tsx
const handleRowsChange = useCallback((
  newRows: DataRow[], 
  { indexes, column }: { indexes: number[]; column: Column<DataRow> }
) => {
  setLocalRows(newRows);
  
  // 通知外部更新
  if (onCellUpdate && column) {
    for (const idx of indexes) {
      const row = newRows[idx];
      if (row) {
        onCellUpdate(row.id, column.key as string, row[column.key]);
      }
    }
  }
}, [onCellUpdate]);
```

#### 3.2 乐观更新机制

```typescript
// src/lib/optimisticUpdateManager.ts
class OptimisticUpdateManager {
  private pendingUpdates = new Map<string, {
    value: unknown;
    timestamp: number;
  }>();
  
  // 记录待提交的更新
  recordUpdate(rowId: string, fieldId: string, value: unknown) {
    const key = `${rowId}:${fieldId}`;
    this.pendingUpdates.set(key, {
      value,
      timestamp: Date.now(),
    });
  }
  
  // 合并外部数据，保留 pending 的本地值
  mergeExternalData(localRows: DataRow[], externalRows: DataRow[]): DataRow[] {
    return externalRows.map(externalRow => {
      const localRow = localRows.find(r => r.id === externalRow.id);
      if (!localRow) return externalRow;
      
      const mergedRow = { ...externalRow };
      
      // 保留有 pending 更新的字段的本地值
      for (const [key, update] of this.pendingUpdates) {
        const [rowId, fieldId] = key.split(':');
        if (rowId === externalRow.id) {
          mergedRow[fieldId] = update.value;
        }
      }
      
      return mergedRow;
    });
  }
  
  // 清除已提交的更新
  clearUpdate(rowId: string, fieldId: string) {
    const key = `${rowId}:${fieldId}`;
    this.pendingUpdates.delete(key);
  }
}
```

#### 3.3 防抖更新

```typescript
// src/components/TableViewV2/editors/TextEditor.tsx
const debouncedRowChange = useDebouncedCallback(
  (newRow: DataRow) => {
    onRowChange(newRow);
  },
  300  // 300ms 防抖
);

const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
  const newValue = e.target.value;
  
  // 立即更新本地状态
  setLocalValue(newValue);
  
  // 记录乐观更新
  recordOptimisticUpdate(newValue);
  
  // 防抖提交
  debouncedRowChange({ ...getLatestRow(), [column.key]: newValue });
};
```

### 4. 删除（Delete）

#### 4.1 删除单行

```typescript
// src/components/TableView.tsx
const handleDeleteRow = useCallback(async (rowId: string) => {
  // 乐观删除
  deleteRow(rowId);
  
  // API 调用
  await fetch(`/api/rows/${rowId}`, {
    method: 'DELETE',
  });
}, [deleteRow]);
```

#### 4.2 批量删除

```typescript
// src/components/TableViewV2/index.tsx
const handleDeleteSelectedRows = useCallback(() => {
  const rowIds = Array.from(selectedRows);
  
  if (rowIds.length === 0) {
    notify.warning('请先选择要删除的行');
    return;
  }
  
  // 确认对话框
  if (confirm(`确定要删除 ${rowIds.length} 行数据吗？`)) {
    onDeleteRows?.(rowIds);
    setSelectedRows(new Set());
  }
}, [selectedRows, onDeleteRows]);
```

---

## 二次开发功能

### 1. 实时协作

#### 1.1 协作上下文

```typescript
// src/components/TableViewV2/hooks/useCollaboration.tsx
interface CollaborationContextType {
  currentUserId: string;
  currentUserName: string;
  activeUsers: ActiveUser[];
  getCollaboratorAt: (rowId: string, fieldId: string) => ActiveUser | null;
  broadcastCellFocus: (rowId: string, fieldId: string) => void;
  broadcastCellBlur: () => void;
  requestLock: (rowId: string, fieldId: string) => Promise<LockResult>;
  releaseLock: (rowId: string, fieldId: string) => void;
  getCellLock: (rowId: string, fieldId: string) => CellLockInfo | null;
}
```

#### 1.2 协作高亮

```typescript
// src/components/TableViewV2/hooks/withCollaboration.tsx
export function CollaborativeCellWrapper({ 
  rowId, 
  fieldId, 
  children 
}: CollaborativeCellWrapperProps) {
  const collaborator = useCollaboratorAt(rowId, fieldId);
  
  if (!collaborator) {
    return <>{children}</>;
  }
  
  return (
    <div className="relative">
      {children}
      {/* 协作者标签 */}
      <div 
        className="absolute top-0 left-0 px-1 text-xs text-white rounded-br"
        style={{ backgroundColor: collaborator.color }}
      >
        {collaborator.userName}
      </div>
    </div>
  );
}
```

#### 1.3 输入状态广播

```typescript
// src/components/TableViewV2/cells/CellTypingWrapper.tsx
export function CellTypingWrapper({ 
  rowId, 
  fieldId, 
  children 
}: CellTypingWrapperProps) {
  const typingUsers = useTypingUsers(rowId, fieldId);
  
  if (typingUsers.length === 0) {
    return <>{children}</>;
  }
  
  return (
    <div className="relative">
      {children}
      {/* 输入指示器 */}
      <div className="absolute bottom-0 right-0">
        <div className="flex gap-0.5">
          <div className="w-1 h-1 bg-blue-500 rounded-full animate-bounce" />
          <div className="w-1 h-1 bg-blue-500 rounded-full animate-bounce delay-100" />
          <div className="w-1 h-1 bg-blue-500 rounded-full animate-bounce delay-200" />
        </div>
      </div>
    </div>
  );
}
```

### 2. 单元格锁定

#### 2.1 协作临时锁

```typescript
// src/components/TableViewV2/editors/withCellLock.tsx
export function withCellLock<P extends WithCellLockProps>(
  WrappedEditor: ComponentType<P>
) {
  return function CellLockEditor(props: P) {
    const { row, column, onClose } = props;
    const { requestLock, releaseLock } = useCollaboration();
    const [lockState, setLockState] = useState<'pending' | 'acquired' | 'denied'>('pending');
    
    useEffect(() => {
      async function acquireLock() {
        const result = await requestLock(row.id, column.key as string);
        if (result.success) {
          setLockState('acquired');
        } else {
          setLockState('denied');
          notify.warning(`单元格正被 ${result.holder?.name} 编辑中`);
        }
      }
      acquireLock();
      
      return () => {
        if (lockState === 'acquired') {
          releaseLock(row.id, column.key as string);
        }
      };
    }, []);
    
    if (lockState === 'denied') {
      return <CollaborativeLockIndicator />;
    }
    
    return <WrappedEditor {...props} />;
  };
}
```

#### 2.2 持久权限锁

```typescript
// src/lib/store.ts (Zustand)
interface AppState {
  cellLocks: CellLock[];
  canEditCell: (rowId: string, fieldId: string) => boolean;
}

const useAppStore = create<AppState>((set, get) => ({
  cellLocks: [],
  
  canEditCell: (rowId, fieldId) => {
    const { cellLocks, currentUser } = get();
    
    // 检查是否有锁定
    const lock = cellLocks.find(l => {
      switch (l.lockType) {
        case 'row': return l.targetId === rowId;
        case 'column': return l.targetId === fieldId;
        case 'cell': return l.targetId === `${rowId}:${fieldId}`;
        default: return false;
      }
    });
    
    if (!lock) return true;
    
    // 管理员可以编辑
    if (currentUser?.role === 'admin') return true;
    
    return false;
  },
}));
```

### 3. 自定义编辑器

#### 3.1 扩展编辑框

```typescript
// src/components/TableViewV2/editors/TextEditor.tsx
export function TextEditor({ row, column, onRowChange, onClose }: TextEditorProps) {
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  
  // 获取单元格位置
  useEffect(() => {
    const cell = containerRef.current?.closest('.rdg-cell');
    if (cell) {
      const rect = cell.getBoundingClientRect();
      setPosition({
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
      });
    }
  }, []);
  
  // 使用 Portal 渲染到 body
  if (!position) return null;
  
  return createPortal(
    <textarea
      style={{
        position: 'absolute',
        top: position.top,
        left: position.left,
        minWidth: position.width,
        maxWidth: 400,
        minHeight: 32,
        maxHeight: 300,
        zIndex: 9999,
      }}
      autoFocus
      onBlur={() => onClose(true)}
    />,
    document.body
  );
}
```

#### 3.2 下拉选择器

```typescript
// src/components/TableViewV2/editors/SelectEditor.tsx
export function SelectEditor({ 
  row, 
  column, 
  onRowChange, 
  onClose, 
  options 
}: SelectEditorProps) {
  const [isOpen, setIsOpen] = useState(true);
  
  const handleSelect = (value: string) => {
    onRowChange({ ...row, [column.key]: value }, true);
    onClose(true);
  };
  
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <div className="w-full h-full" />
      </PopoverTrigger>
      <PopoverContent>
        {options.map(option => (
          <div
            key={option}
            onClick={() => handleSelect(option)}
            className="cursor-pointer hover:bg-gray-100"
          >
            {option}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
```

### 4. 字段配置入口

#### 4.1 自定义列头

```typescript
// src/components/TableViewV2/cells/FieldHeader.tsx
export function FieldHeader({ 
  column, 
  field, 
  onOpenConfig, 
  onBatchExecute 
}: FieldHeaderProps) {
  return (
    <div className="flex items-center justify-between w-full group">
      {/* 列名 */}
      <span className="truncate">{column.name}</span>
      
      {/* 配置按钮 */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
        {/* AI/Python 工具执行按钮 */}
        {field.config?.tool && (
          <button
            onClick={() => onBatchExecute?.(field.id)}
            className="p-1 hover:bg-gray-200 rounded"
            title="批量执行"
          >
            <Zap className="w-3 h-3" />
          </button>
        )}
        
        {/* 字段配置按钮 */}
        <button
          onClick={() => onOpenConfig?.(field.id)}
          className="p-1 hover:bg-gray-200 rounded"
          title="字段配置"
        >
          <Settings className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
```

### 5. 多单元格选择

#### 5.1 选择逻辑

```typescript
// src/components/TableViewV2/index.tsx
const handleCellClick = useCallback((
  args: CellClickArgs<DataRow, unknown>, 
  event: React.MouseEvent
) => {
  const { row, column } = args;
  const cellKey = `${row.id}|${column.key}`;
  
  if (event.shiftKey && anchorCell) {
    // Shift+Click: 范围选择
    const newSelection = calculateSelectionRange(anchorCell, row, column);
    setSelectedCells(newSelection);
  } else if (event.metaKey || event.ctrlKey) {
    // Cmd/Ctrl+Click: 切换单个单元格
    const newSelection = new Set(selectedCells);
    if (newSelection.has(cellKey)) {
      newSelection.delete(cellKey);
    } else {
      newSelection.add(cellKey);
    }
    setSelectedCells(newSelection);
  } else {
    // 普通点击: 单选
    setSelectedCells(new Set([cellKey]));
    setAnchorCell({ row, column });
  }
}, [anchorCell, selectedCells]);
```

#### 5.2 复制粘贴

```typescript
// src/components/TableViewV2/index.tsx
const handleCopy = useCallback((args: CopyEvent<DataRow>) => {
  const { sourceRow, sourceColumnKey } = args;
  const value = sourceRow[sourceColumnKey];
  
  // 写入剪贴板
  writeToClipboard(String(value || ''));
  
  notify.success('已复制到剪贴板');
}, []);

const handlePaste = useCallback(async (args: PasteEvent<DataRow>) => {
  const { targetRow, targetColumnKey } = args;
  
  // 读取剪贴板
  const text = await readFromClipboard();
  
  // 更新单元格
  onCellUpdate?.(targetRow.id, targetColumnKey as string, text);
}, [onCellUpdate]);
```

### 6. 列拖拽指示器

```typescript
// src/components/TableViewV2/hooks/useColumnDragIndicator.ts
export function useColumnDragIndicator() {
  const [dragState, setDragState] = useState<{
    sourceIdx: number;
    targetIdx: number;
  } | null>(null);
  
  const handleColumnsReorder = useCallback((
    sourceKey: string, 
    targetKey: string
  ) => {
    // 更新字段顺序
    onReorderFields?.(sourceKey, targetKey);
    
    // 清除拖拽状态
    setDragState(null);
  }, [onReorderFields]);
  
  return {
    dragState,
    handleColumnsReorder,
  };
}
```

### 7. 右键菜单

```typescript
// src/components/TableViewV2/index.tsx
const handleCellContextMenu = useCallback((
  args: CellClickArgs<DataRow, unknown>,
  event: React.MouseEvent
) => {
  event.preventDefault();
  
  const { row, column } = args;
  const rowIndex = localRows.findIndex(r => r.id === row.id);
  
  setContextMenuTarget({
    rowId: row.id,
    rowIndex,
    fieldId: column.key as string,
    fieldName: column.name,
  });
}, [localRows]);

// 右键菜单组件
<CellContextMenu
  target={contextMenuTarget}
  onClose={() => setContextMenuTarget(null)}
  onInsertRowAfter={() => onInsertRowAfter?.(contextMenuTarget.rowId)}
  onDeleteRow={() => handleDeleteRow(contextMenuTarget.rowId)}
/>
```

---

## 性能优化

### 1. 虚拟滚动

- **内置支持**: react-data-grid 自带虚拟滚动
- **性能**: 10 万+ 行数据流畅滚动
- **内存占用**: 仅渲染可见行 + 缓冲区

### 2. 乐观更新

- **目的**: 提升用户体验，减少等待时间
- **实现**: 本地立即更新 + 后台 API 调用
- **冲突处理**: 保留 pending 更新，避免被外部数据覆盖

```typescript
// 乐观更新流程
用户输入 → 立即更新本地状态 → 记录 pending 更新 → 防抖 API 调用 → 清除 pending
```

### 3. 防抖更新

- **目的**: 减少 API 调用频率
- **延迟**: 300ms
- **取消机制**: 编辑器关闭时取消防抖，立即提交

### 4. 智能合并

```typescript
// src/lib/optimisticUpdateManager.ts
mergeExternalData(localRows: DataRow[], externalRows: DataRow[]): DataRow[] {
  return externalRows.map(externalRow => {
    const mergedRow = { ...externalRow };
    
    // 保留有 pending 更新的字段的本地值
    for (const [key, update] of this.pendingUpdates) {
      const [rowId, fieldId] = key.split(':');
      if (rowId === externalRow.id) {
        mergedRow[fieldId] = update.value;
      }
    }
    
    return mergedRow;
  });
}
```

### 5. 列配置缓存

```typescript
// src/components/TableViewV2/index.tsx
const columns = useMemo(() => {
  return fieldsToColumns(fields, {
    visibleFieldIds,
    onOpenConfig,
    onCellUpdate,
    onBatchExecute,
  });
}, [fields, visibleFieldIds, onOpenConfig, onCellUpdate, onBatchExecute]);
```

---

## 最佳实践

### 1. 字段定义映射

```typescript
// src/components/TableViewV2/columns.tsx
export function fieldToColumn(
  field: FieldDefinition,
  options?: ColumnOptions
): ExtendedColumn {
  const CellRenderer = getCellRenderer(field);
  const Editor = getEditor(field);
  
  return {
    key: field.id,
    name: field.name,
    width: field.width || 200,
    frozen: field.isPinned || false,
    resizable: true,
    sortable: true,
    draggable: true,
    renderHeaderCell: (props) => (
      <FieldHeader {...props} field={field} />
    ),
    renderCell: (props) => (
      <CollaborativeCellWrapper rowId={props.row.id} fieldId={field.id}>
        <CellRenderer {...props} field={field} />
      </CollaborativeCellWrapper>
    ),
    renderEditCell: Editor ? (props) => (
      <Editor {...props} field={field} />
    ) : undefined,
    fieldDefinition: field,
  };
}
```

### 2. 编辑器实现

```typescript
// 编辑器必须实现的接口
interface EditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  onTyping?: () => void;      // 输入状态广播
  onTypingStop?: () => void;  // 停止输入广播
}

// 编辑器必须处理的事件
- onClose(true)   // 提交编辑
- onClose(false)  // 取消编辑
- onRowChange()   // 更新行数据
```

### 3. 协作集成

```typescript
// 1. 包装 Provider
<CollaborationProvider projectId={projectId}>
  <DataGrid ... />
</CollaborationProvider>

// 2. 使用协作 Hook
const { broadcastCellFocus, broadcastCellBlur } = useCollaboration();

// 3. 广播编辑位置
const handleCellClick = (args) => {
  broadcastCellFocus(args.row.id, args.column.key);
};

// 4. 清除编辑位置
useEffect(() => {
  return () => {
    broadcastCellBlur();
  };
}, []);
```

### 4. 锁定机制

```typescript
// 1. 使用 withCellLock HOC 包装编辑器
const LockedTextEditor = withCellLock(TextEditor);

// 2. 在列配置中使用
renderEditCell: (props) => <LockedTextEditor {...props} />

// 3. 编辑器自动处理锁定逻辑
- 打开时请求锁
- 关闭时释放锁
- 锁定失败时显示提示
```

---

## 已知问题与解决方案

### 1. 编辑器 row prop 不更新

**问题**: react-data-grid 的编辑器一旦挂载，row prop 就不再更新。

**解决方案**: 使用 `useEditorBase` Hook 从 store 获取最新行数据。

```typescript
// src/components/TableViewV2/editors/useEditorBase.ts
export function useEditorBase<T>({ rowId, fieldId, row }: UseEditorBaseProps) {
  const getLatestRow = useCallback(() => {
    const rows = useAppStore.getState().rows;
    return rows.find(r => r.id === rowId) || row;
  }, [rowId, row]);
  
  return { getLatestRow };
}
```

### 2. 防抖期间数据被覆盖

**问题**: 用户输入时，外部数据更新会覆盖本地输入。

**解决方案**: 使用 `optimisticUpdateManager` 记录 pending 更新。

```typescript
// 记录乐观更新
recordOptimisticUpdate(newValue);

// 合并外部数据时保留 pending 更新
const mergedRows = optimisticUpdateManager.mergeExternalData(localRows, externalRows);
```

### 3. Blur 保存失败

**问题**: 编辑器失焦时，防抖更新被取消，数据丢失。

**解决方案**: 在 `onClose(true)` 时取消防抖，立即提交最终值。

```typescript
const handleClose = (commit?: boolean) => {
  if (commit) {
    debouncedRowChange.cancel?.();
    onRowChange({ ...getLatestRow(), [column.key]: latestValueRef.current }, true);
  }
  onClose(commit);
};
```

### 4. 单元格长度限制

**问题**: 超长内容导致性能问题。

**解决方案**: 限制单元格最大长度为 10,000 字符。

```typescript
// src/lib/cellLimits.ts
export const MAX_CELL_LENGTH = 10000;

export function truncateToLimit(value: string): {
  value: string;
  truncated: boolean;
  originalLength: number;
  truncatedLength: number;
} {
  if (value.length <= MAX_CELL_LENGTH) {
    return {
      value,
      truncated: false,
      originalLength: value.length,
      truncatedLength: value.length,
    };
  }
  
  return {
    value: value.slice(0, MAX_CELL_LENGTH),
    truncated: true,
    originalLength: value.length,
    truncatedLength: MAX_CELL_LENGTH,
  };
}
```

### 5. 键盘事件冲突

**问题**: 编辑器内的键盘事件被 react-data-grid 拦截。

**解决方案**: 在编辑器内阻止事件冒泡。

```typescript
const handleKeyDown = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    e.stopPropagation(); // 阻止冒泡到 react-data-grid
    // 处理换行
  }
};
```

### 6. Portal 编辑器定位

**问题**: 使用 Portal 渲染的编辑器定位不准确。

**解决方案**: 获取单元格的 `getBoundingClientRect()` 并加上滚动偏移。

```typescript
const cell = containerRef.current?.closest('.rdg-cell');
if (cell) {
  const rect = cell.getBoundingClientRect();
  setPosition({
    top: rect.top + window.scrollY,
    left: rect.left + window.scrollX,
    width: rect.width,
  });
}
```

---

## 附录

### A. 相关文档

- [react-data-grid 官方文档](https://adazzle.github.io/react-data-grid/)
- [迁移计划文档](./TABLE_MIGRATION_PLAN.md)
- [性能优化文档](./PERFORMANCE_OPTIMIZATION.md)
- [协作功能文档](./COLLABORATION_OPTIMIZATION.md)

### B. 核心文件清单

| 文件路径 | 说明 |
|---------|------|
| `src/components/TableViewV2/index.tsx` | 主入口 |
| `src/components/TableViewV2/columns.tsx` | 列映射 |
| `src/components/TableViewV2/types.ts` | 类型定义 |
| `src/components/TableViewV2/hooks/useCollaboration.tsx` | 协作 Hook |
| `src/components/TableViewV2/editors/withCellLock.tsx` | 锁定 HOC |
| `src/lib/optimisticUpdateManager.ts` | 乐观更新管理器 |
| `src/lib/cellLimits.ts` | 单元格限制 |

### C. 版本历史

| 版本 | 日期 | 变更内容 |
|------|------|---------|
| v1.0 | 2025-12-29 | 初始版本，完整技术摸底 |

---

**文档维护**: Data Canvas 前端团队  
**最后更新**: 2025-12-29  
**反馈渠道**: 项目 Issue 或团队群组

### 7. 数据源一致性

**问题**: 编辑器运行时存在三层数据源：
- Store (`useAppStore.getState().currentProject.data`)
- LocalRows (`TableViewV2.localRows`)  
- Editor Props (`props.row`)

```
graph LR
    %% 根节点
    A[数据源层级]:::rootNode -->|全局数据分发| ALL
    
    %% 模块分组 - 数据存储层
    subgraph 数据存储层
        B[Zustand Store<br/>currentProject.data]:::storeNode
        E[optimisticUpdate Manager]:::coreNode
    end
    
    %% 模块分组 - 表格展示层
    subgraph 表格展示层
        C[TableViewV2<br/>localRows]:::compNode
        F[useEffect<br/>mergeExternal]:::logicNode
    end
    
    %% 模块分组 - 编辑操作层
    subgraph 编辑操作层
        D[DataGrid<br/>rows]:::compNode
        G[Editor<br/>row prop]:::compNode
        H[useEditorBase<br/>getLatestRow 读Store]:::hookNode
    end

    %% 核心链路关联
    B --> E
    C --> F
    D --> G
    E --> F
    F --> G
    G --> H
    H --> E
    
    %% 样式定义（美化节点，MD中生效）
    classDef rootNode fill:#f0f8ff,stroke:#2c7fb8,stroke-width:2px;
    classDef storeNode fill:#f0fff0,stroke:#34a853,stroke-width:1.5px;
    classDef coreNode fill:#fff8f0,stroke:#f57c00,stroke-width:1.5px;
    classDef compNode fill:#f9f0ff,stroke:#9c27b0,stroke-width:1px;
    classDef logicNode fill:#fff0f0,stroke:#d93025,stroke-width:1px;
    classDef hookNode fill:#f0f9ff,stroke:#1976d2,stroke-width:1px;
```
![alt text](image.png)

**解决方案**: 
- Editor 提交时使用 `getLatestRow()` 从 Store 读取，确保不覆盖其他单元格
- `optimisticUpdateManager.mergeExternalData()` 保证外部更新不覆盖本地 pending
- Store 的 `updateRowData` 同步更新状态，确保 `getLatestRow` 立即可见