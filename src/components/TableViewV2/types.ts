/**
 * TableViewV2 类型定义
 * 
 * 定义 react-data-grid 与现有系统的类型映射
 */

import type { Column, RenderCellProps, RenderEditCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition, FieldType, ActiveUser } from '@/types';

// ============= 列配置扩展 =============

/**
 * 扩展的列定义，包含字段元数据
 */
export interface ExtendedColumn extends Column<DataRow> {
  /** 原始字段定义 */
  fieldDefinition: FieldDefinition;
}

// ============= 单元格渲染器 Props =============

/**
 * 基础单元格渲染器 Props
 */
export interface BaseCellProps extends RenderCellProps<DataRow> {
  /** 字段定义 */
  field: FieldDefinition;
}

/**
 * 带协作信息的单元格 Props
 */
export interface CollaborativeCellProps extends BaseCellProps {
  /** 当前正在编辑此单元格的协作者 */
  collaborator?: ActiveUser | null;
}

// ============= 编辑器 Props =============

/**
 * 基础编辑器 Props
 */
export interface BaseEditorProps extends RenderEditCellProps<DataRow> {
  /** 字段定义 */
  field: FieldDefinition;
}

/**
 * 选择编辑器 Props
 */
export interface SelectEditorProps extends BaseEditorProps {
  /** 选项列表 */
  options: string[];
}

/**
 * 多选编辑器 Props
 */
export interface TagsEditorProps extends BaseEditorProps {
  /** 选项列表 */
  options: string[];
}

// ============= 协作上下文 =============

/**
 * 单元格锁定信息
 */
export interface CellLockInfo {
  rowId: string;
  fieldId: string;
  userId: string;
  userName: string;
}

/**
 * 协作上下文类型
 */
export interface CollaborationContextType {
  /** 当前用户 ID */
  currentUserId: string;
  /** 当前用户名 */
  currentUserName: string;
  /** 在线用户列表 */
  activeUsers: ActiveUser[];
  /** 获取指定单元格的协作者 */
  getCollaboratorAt: (rowId: string, fieldId: string) => ActiveUser | null;
  /** 广播当前用户聚焦的单元格 */
  broadcastCellFocus: (rowId: string, fieldId: string) => void;
  /** 广播当前用户离开单元格 */
  broadcastCellBlur: () => void;
  /** 请求单元格编辑锁 */
  requestLock: (rowId: string, fieldId: string) => Promise<{ success: boolean; holder?: { id: string; name: string } }>;
  /** 释放单元格编辑锁 */
  releaseLock: (rowId: string, fieldId: string) => void;
  /** 获取单元格锁定状态 */
  getCellLock: (rowId: string, fieldId: string) => CellLockInfo | null;
  /** 所有锁定的单元格 */
  lockedCells: Map<string, CellLockInfo>;
}

// ============= 单元格渲染器注册表 =============

/**
 * 单元格渲染器工厂函数类型
 */
export type CellRendererFactory = (field: FieldDefinition) => React.ComponentType<RenderCellProps<DataRow>>;

/**
 * 编辑器工厂函数类型
 */
export type EditorFactory = (field: FieldDefinition) => React.ComponentType<RenderEditCellProps<DataRow>> | undefined;

// ============= 事件回调 =============

/**
 * 单元格更新回调
 */
export type OnCellUpdate = (rowId: string, fieldId: string, value: unknown) => void;

/**
 * 行添加回调
 */
export type OnRowAdd = () => void;

/**
 * 行删除回调
 */
export type OnRowDelete = (rowId: string) => void;

/**
 * 字段排序回调
 */
export type OnFieldsReorder = (sourceIndex: number, targetIndex: number) => void;

/**
 * 行排序回调
 */
export type OnRowsReorder = (sourceIndex: number, targetIndex: number) => void;

// ============= 工具函数类型 =============

/**
 * 字段类型到渲染器的映射
 */
export type FieldTypeRendererMap = {
  [K in FieldType]: React.ComponentType<BaseCellProps>;
};

/**
 * 字段类型到编辑器的映射
 */
export type FieldTypeEditorMap = {
  [K in FieldType]?: React.ComponentType<BaseEditorProps>;
};
