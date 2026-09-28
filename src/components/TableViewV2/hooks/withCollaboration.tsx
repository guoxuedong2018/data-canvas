/**
 * 协作单元格包装 HOC
 *
 * 为单元格添加：
 * 1. 协作高亮效果 - 显示其他用户正在编辑的单元格
 * 2. 持久锁视觉样式 - 显示被管理员锁定的单元格（斜纹背景）
 */

'use client';

import { useAppStore } from '@/lib/store';
import type { ActiveUser, DataRow } from '@/types';
import { useMemo } from 'react';
import type { RenderCellProps } from 'react-data-grid';
import { useCollaboratorAt } from './useCollaboration';

// 协作者颜色映射
const COLLABORATOR_COLORS = [
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#ec4899', // pink
];

function getCollaboratorColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = userId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLLABORATOR_COLORS[Math.abs(hash) % COLLABORATOR_COLORS.length];
}

interface CollaborativeCellWrapperProps {
  rowId: string;
  fieldId: string;
  children: React.ReactNode;
}

/**
 * 协作单元格包装器组件
 *
 * 显示：
 * 1. 持久锁定样式（斜纹背景 + 锁图标）- 管理员设置的锁
 *    - 红色：被他人锁定（不可编辑）
 *    - 蓝色：由我锁定（可编辑，作为提醒）
 * 2. 协作者高亮边框 - 其他用户正在编辑
 */
export function CollaborativeCellWrapper({ rowId, fieldId, children }: CollaborativeCellWrapperProps) {
  const collaborator = useCollaboratorAt(rowId, fieldId);

  // 检查持久锁定状态
  // 订阅 cellLocks 数组确保锁定状态变化时重新渲染
  const cellLocks = useAppStore((state) => state.cellLocks);
  const isCellLocked = useAppStore((state) => state.isCellLocked);
  const isLockedByMe = useAppStore((state) => state.isLockedByMe);
  const canEditCell = useAppStore((state) => state.canEditCell);

  // 使用 useMemo 依赖 cellLocks 确保锁定状态更新时重新计算
  const { isLocked, lockedByMe, canEdit } = useMemo(() => {
    return {
      isLocked: isCellLocked(rowId, fieldId),
      lockedByMe: isLockedByMe(rowId, fieldId),
      canEdit: canEditCell(rowId, fieldId),
    };
  }, [cellLocks, rowId, fieldId, isCellLocked, isLockedByMe, canEditCell]);

  // 如果没有协作者且没有锁定，直接返回子元素
  if (!collaborator && !isLocked) {
    return <>{children}</>;
  }

  // 持久锁定样式
  // - 蓝色：由我锁定（仍可编辑，作为提醒）
  // - 红色：被他人锁定（不可编辑）
  const lockedStyle = isLocked
    ? lockedByMe
      ? {
          // 蓝色斜纹 - 由我锁定
          backgroundImage: `repeating-linear-gradient(
      135deg,
      transparent,
      transparent 3px,
      rgba(59, 130, 246, 0.08) 3px,
      rgba(59, 130, 246, 0.08) 6px
    )`,
        }
      : !canEdit
        ? {
            // 红色斜纹 - 被他人锁定
            backgroundImage: `repeating-linear-gradient(
      135deg,
      transparent,
      transparent 3px,
      rgba(239, 68, 68, 0.08) 3px,
      rgba(239, 68, 68, 0.08) 6px
    )`,
            cursor: 'not-allowed',
          }
        : {}
    : {};

  const color = collaborator ? getCollaboratorColor(collaborator.userId) : '';

  return (
    <div
      className="relative w-full h-full overflow-visible"
      style={lockedStyle}
      title={isLocked ? (lockedByMe ? '此单元格由您锁定' : '此单元格已被锁定') : undefined}
    >
      {/* 协作者边框 */}
      {collaborator && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 0 2px ${color}`,
            borderRadius: '2px',
            zIndex: 5,
          }}
        />
      )}

      {/* 协作者标签 - 显示在单元格左上角内部 */}
      {collaborator && (
        <div
          className="absolute top-0 left-0 px-1 py-0.5 text-[10px] leading-none text-white truncate max-w-[80px]"
          style={{
            backgroundColor: color,
            borderRadius: '0 0 4px 0',
            zIndex: 6,
          }}
          title={collaborator.userName}
        >
          {collaborator.userName}
        </div>
      )}

      {/* 原始内容 */}
      {children}
    </div>
  );
}

/**
 * 高阶组件：为单元格添加协作功能
 */
export function withCollaboration<P extends RenderCellProps<DataRow>>(CellComponent: React.ComponentType<P>) {
  return function CollaborativeCell(props: P) {
    const { row, column } = props;

    return (
      <CollaborativeCellWrapper rowId={row.id} fieldId={column.key as string}>
        <CellComponent {...props} />
      </CollaborativeCellWrapper>
    );
  };
}
