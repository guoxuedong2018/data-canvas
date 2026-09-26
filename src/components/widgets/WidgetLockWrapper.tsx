/**
 * Review 视图 Widget 锁包装器
 *
 * 用于为任何 Widget 添加协作锁功能
 * 在 onChange 前自动请求锁，失败时阻止编辑
 *
 * 支持两种锁定状态显示：
 * 1. 协作锁（橙色）- 其他用户正在编辑
 * 2. 持久锁（红色/蓝色）- 管理员设置的行/列锁
 */

'use client';

import { useAppStore } from '@/lib/store';
import { type ReactNode, useCallback } from 'react';
import { LockIndicator, PersistentLockIndicator, useReviewLock } from './useReviewLock';

interface WidgetLockWrapperProps {
  /** 行 ID */
  rowId: string;
  /** 字段 ID */
  fieldId: string;
  /** 子组件 */
  children: ReactNode;
  /** 是否显示锁定指示器 */
  showLockIndicator?: boolean;
}

/**
 * Widget 锁包装器
 *
 * 用于在 Widget 外层显示锁定状态，并阻止被锁定单元格的编辑
 */
export function WidgetLockWrapper({ rowId, fieldId, children, showLockIndicator = true }: WidgetLockWrapperProps) {
  const { lockedBy, isPersistentLocked, isLockedByMe } = useReviewLock({ rowId, fieldId });

  // 检查是否可编辑
  const canEditCell = useAppStore((state) => state.canEditCell);
  const canEdit = canEditCell(rowId, fieldId);

  // 不可编辑时阻止交互（包括 viewer 角色和被他人锁定的情况）
  const isBlocked = !canEdit;

  // 持久锁定样式 - 精简版：只用微妙的边框
  const lockedStyle = isPersistentLocked
    ? isLockedByMe
      ? {
          // 蓝色左边框 - 由我锁定（可编辑）
          borderLeft: '2px solid rgba(59, 130, 246, 0.4)',
        }
      : {
          // 红色左边框 - 被他人锁定（不可编辑）
          borderLeft: '2px solid rgba(239, 68, 68, 0.4)',
        }
    : {};

  return (
    <div className="relative h-full" style={lockedStyle}>
      {/* 协作锁指示器 - 其他用户正在编辑 */}
      {showLockIndicator && lockedBy && <LockIndicator userName={lockedBy} />}
      {/* 持久锁指示器 - 管理员设置的锁 */}
      {showLockIndicator && isPersistentLocked && <PersistentLockIndicator isLockedByMe={isLockedByMe} />}
      {/* 被锁定时，添加覆盖层阻止内容编辑交互 */}
      {/* 注意：使用较小的 inset 值，保留边缘区域给 GridLayout 的 resize 手柄 */}
      {isBlocked && (
        <div
          className="absolute cursor-not-allowed"
          style={{
            // 保留 8px 边缘给 resize 手柄，避免阻止布局调整
            top: 8,
            right: 8,
            bottom: 8,
            left: 8,
            zIndex: 50, // 使用较低的 z-index，不要覆盖太多
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onTouchStart={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          title="此字段已被锁定，无法编辑"
        />
      )}
      {/* 被锁定时，让子组件呈现半透明不可交互状态 */}
      <div className={`h-full ${isBlocked ? 'pointer-events-none opacity-70' : ''}`}>{children}</div>
    </div>
  );
}

/**
 * 创建带锁保护的 onChange 处理器
 *
 * 用于包装 Widget 的 onChange，在变更前请求锁
 */
export function useLockedOnChange(
  rowId: string,
  fieldId: string,
  originalOnChange: (value: string) => void,
  options?: { enabled?: boolean },
) {
  const { withLockProtection, lockedBy, isRequesting } = useReviewLock({
    rowId,
    fieldId,
    enabled: options?.enabled ?? true,
  });

  const lockedOnChange = useCallback(
    async (newValue: string) => {
      await withLockProtection(() => {
        originalOnChange(newValue);
      });
    },
    [withLockProtection, originalOnChange],
  );

  return {
    onChange: lockedOnChange,
    lockedBy,
    isRequesting,
  };
}
