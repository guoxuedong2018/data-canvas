/**
 * 字段定义到 DataGrid 列配置的映射
 * 
 * 核心转换逻辑：FieldDefinition → Column<DataRow>
 */

import type { Column } from 'react-data-grid';
import type { DataRow, FieldDefinition, FieldType } from '@/types';
import type { ExtendedColumn } from './types';

// ============= 渲染器和编辑器导入 =============

import { TextCell } from './cells/TextCell';
import { SelectCell } from './cells/SelectCell';
import { MultiSelectCell } from './cells/MultiSelectCell';
import { AssigneeCell } from './cells/AssigneeCell';
import { NumberCell } from './cells/NumberCell';
import { UrlCell } from './cells/UrlCell';
import { MediaCell } from './cells/MediaCell';
import { AttachmentCell } from './cells/AttachmentCell';
import { ButtonCell } from './cells/ButtonCell';
import { FieldHeader } from './cells/FieldHeader';

import { TextEditor } from './editors/TextEditor';
import { SelectEditor } from './editors/SelectEditor';
import { TagsEditor } from './editors/TagsEditor';
import { AssigneeEditor } from './editors/AssigneeEditor';
import { NumberEditor } from './editors/NumberEditor';
import { withCellLock } from './editors/withCellLock';

// 协作高亮包装器
import { CollaborativeCellWrapper } from './hooks';

// ============= 带锁的编辑器 =============
const LockedTextEditor = withCellLock(TextEditor);
const LockedSelectEditor = withCellLock(SelectEditor);
const LockedTagsEditor = withCellLock(TagsEditor);
const LockedNumberEditor = withCellLock(NumberEditor);
const LockedAssigneeEditor = withCellLock(AssigneeEditor);

// ============= 渲染器映射 =============

/**
 * 根据字段类型获取单元格渲染器
 */
function getCellRenderer(field: FieldDefinition) {
  const type = field.type;
  
  switch (type) {
    case 'text':
    case 'markdown':
    case 'json':
      return TextCell;
    
    case 'url':
      return UrlCell;
    
    case 'image':
    case 'video':
    case 'iframe':
      return MediaCell;
    
    case 'single-select':
      return SelectCell;
    
    case 'multi-select':
      return MultiSelectCell;
    
    case 'number':
      return NumberCell;

    case 'assignee':
      return AssigneeCell;

    case 'attachment':
      return AttachmentCell;  // Popover 式上传/管理

    case 'button':
      return ButtonCell;  // 触发工作流执行

    default:
      return TextCell;
  }
}

/**
 * 根据字段类型获取编辑器（带锁版本）
 */
function getEditor(field: FieldDefinition) {
  const type = field.type;
  
  // iframe / attachment / button 类型不走 editor 机制
  // （iframe 只读；attachment 用 Popover 自管理；button 触发工作流，非可编辑值）
  if (type === 'iframe' || type === 'attachment' || type === 'button') {
    return undefined;
  }
  
  switch (type) {
    case 'text':
    case 'markdown':
    case 'json':
    case 'url':
    case 'image':  // 图片类型可编辑 URL
    case 'video':  // 视频类型可编辑 URL
      return LockedTextEditor;
    
    case 'single-select':
      return LockedSelectEditor;
    
    case 'multi-select':
      return LockedTagsEditor;
    
    case 'number':
      return LockedNumberEditor;
    
    case 'assignee':
      return LockedAssigneeEditor;
    
    default:
      return LockedTextEditor;
  }
}

// ============= 核心映射函数 =============

/**
 * 将 FieldDefinition 转换为 react-data-grid 的 Column 配置
 */
export function fieldToColumn(
  field: FieldDefinition,
  options?: {
    onOpenConfig?: (fieldId: string) => void;
    onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
    onBatchExecute?: (fieldId: string) => void;
  }
): ExtendedColumn {
  const CellRenderer = getCellRenderer(field);
  const Editor = getEditor(field);
  
  return {
    key: field.id,
    name: field.name,
    width: field.width || 200,
    minWidth: 100,
    maxWidth: 600,
    frozen: field.isPinned || false,
    resizable: true,
    sortable: true,
    draggable: true,
    
    // 🆕 自定义列头（显示配置入口 + AI工具执行按钮）
    renderHeaderCell: (props) => {
      return (
        <FieldHeader 
          {...props} 
          field={field}
          onOpenConfig={options?.onOpenConfig}
          onBatchExecute={options?.onBatchExecute}
        />
      );
    },
    
    // 单元格渲染器（包含协作高亮）
    renderCell: (props) => {
      const cellContent = (field.type === 'single-select' || field.type === 'multi-select' || field.type === 'assignee' || field.type === 'attachment')
        ? <CellRenderer {...props} field={field} onCellUpdate={options?.onCellUpdate} />
        : <CellRenderer {...props} field={field} />;
      
      // 使用协作高亮包装器
      return (
        <CollaborativeCellWrapper rowId={props.row.id} fieldId={field.id}>
          {cellContent}
        </CollaborativeCellWrapper>
      );
    },
    
    // 编辑器（如果有）
    renderEditCell: Editor ? (props) => {
      return <Editor {...props} field={field} options={field.config?.options || []} />;
    } : undefined,
    
    // 保存原始字段定义
    fieldDefinition: field,
  };
}

/**
 * 批量转换字段定义为列配置
 */
export function fieldsToColumns(
  fields: FieldDefinition[],
  options?: {
    visibleFieldIds?: string[];
    onOpenConfig?: (fieldId: string) => void;
    onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
    onBatchExecute?: (fieldId: string) => void;
  }
): ExtendedColumn[] {
  // 如果指定了可见字段，则过滤
  const visibleFields = options?.visibleFieldIds
    ? fields.filter(f => options.visibleFieldIds!.includes(f.id))
    : fields;
  
  // 置顶字段排在前面
  const sortedFields = [...visibleFields].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return 0;
  });
  
  return sortedFields.map(field => fieldToColumn(field, options));
}

/**
 * 创建序号列（固定在最左侧）
 * @param onGoToReview 点击序号时跳转到 Review 视图的回调
 * @param onInsertRowAfter 在当前行后插入新行的回调
 */
export function createIndexColumn(
  onGoToReview?: (rowId: string) => void,
  onInsertRowAfter?: (afterRowId: string) => void
): Column<DataRow> {
  return {
    key: '__index__',
    name: '#',
    width: 70,
    minWidth: 70,
    maxWidth: 70,
    frozen: true,
    resizable: false,
    sortable: false,
    draggable: false,
    renderCell: ({ row, rowIdx }) => (
      <div className="group flex items-center h-full text-sm px-1">
        {/* 插入按钮区域 - hover 时显示 */}
        <div className="w-5 flex-shrink-0 flex items-center justify-center">
          {onInsertRowAfter && (
            <button
              className="w-4 h-4 rounded-full bg-blue-500 text-white
                         flex items-center justify-center text-xs
                         opacity-0 group-hover:opacity-100 transition-opacity
                         hover:bg-blue-600"
              onClick={(e) => {
                e.stopPropagation();
                onInsertRowAfter(row.id);
              }}
              title="在此行下方插入新行"
            >
              +
            </button>
          )}
        </div>
        
        {/* 序号 */}
        <div className="flex-1 text-center">
          {onGoToReview ? (
            <span
              className="cursor-pointer text-gray-400 hover:text-blue-600 hover:underline transition-colors"
              onClick={() => onGoToReview(row.id)}
              title="在 Review 视图中查看"
            >
              {rowIdx + 1}
            </span>
          ) : (
            <span className="text-gray-400">{rowIdx + 1}</span>
          )}
        </div>
      </div>
    ),
  };
}

/**
 * 创建选择列（多选行）- 现已弃用，使用 index.tsx 中的自定义 SelectColumn
 * @deprecated 使用 react-data-grid 内置 SelectColumn 并自定义宽度
 */
export function createSelectColumn(): Column<DataRow> {
  return {
    key: '__select__',
    name: '',
    width: 35,
    minWidth: 35,
    maxWidth: 35,
    frozen: true,
    resizable: false,
    sortable: false,
    draggable: false,
  };
}
