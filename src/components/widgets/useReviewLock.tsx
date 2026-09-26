/**
 * Review 视图协作锁 Hook
 *
 * 用于在 CanvasView 中检查和管理单元格编辑锁
 * 提供简化的 API，不需要完整的编辑器生命周期管理
 *
 * 支持两种锁定类型：
 * 1. 协作锁（临时）- 其他用户正在编辑
 * 2. 持久锁（管理员设置）- 行/列被管理员锁定
 */

'use client';

import { type CellLockResult, collaborationManager } from '@/lib/collaborationManager';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UseReviewLockOptions {
  /** 行 ID */
  rowId: string;
  /** 字段 ID */
  fieldId: string;
  /** 是否启用锁（默认 true） */
  enabled?: boolean;
}

interface UseReviewLockReturn {
  /** 是否持有锁 */
  hasLock: boolean;
  /** 是否正在请求锁 */
  isRequesting: boolean;
  /** 锁定此单元格的用户名（如果被他人锁定） */
  lockedBy: string | null;
  /** 是否被持久锁定（管理员设置） */
  isPersistentLocked: boolean;
  /** 是否由当前用户持久锁定 */
  isLockedByMe: boolean;
  /** 请求锁 - 在开始编辑前调用 */
  requestLock: () => Promise<boolean>;
  /** 释放锁 - 在结束编辑后调用 */
  releaseLock: () => void;
  /** 带锁保护的值变更包装器 */
  withLockProtection: <T>(action: () => T | Promise<T>) => Promise<T | undefined>;
}

/**
 * Review 视图协作锁 Hook
 *
 * 使用示例:
 * ```tsx
 * const { hasLock, lockedBy, requestLock, releaseLock, withLockProtection } = useReviewLock({
 *   rowId: activeRowId,
 *   fieldId: field.id,
 * });
 *
 * const handleChange = async (newValue: string) => {
 *   await withLockProtection(() => {
 *     updateRowData(rowId, fieldId, newValue);
 *   });
 * };
 * ```
 */
export function useReviewLock({ rowId, fieldId, enabled = true }: UseReviewLockOptions): UseReviewLockReturn {
  const [hasLock, setHasLock] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const lockTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // 检查持久锁定状态（管理员设置的行/列锁）
  const isCellLocked = useAppStore((state) => state.isCellLocked);
  const canEditCell = useAppStore((state) => state.canEditCell);
  const isLockedByMeCheck = useAppStore((state) => state.isLockedByMe);

  const isPersistentLocked = isCellLocked(rowId, fieldId);
  const isLockedByMe = isLockedByMeCheck(rowId, fieldId);
  const canEdit = canEditCell(rowId, fieldId);

  // 请求锁
  const requestLock = useCallback(async (): Promise<boolean> => {
    if (!enabled || !rowId || !fieldId) return true; // 禁用时直接返回成功

    // 先检查持久锁定 - 被他人锁定时直接拒绝
    if (isPersistentLocked && !canEdit) {
      notify.warning('此字段已被管理员锁定，无法编辑');
      return false;
    }

    if (hasLock) return true; // 已持有锁

    setIsRequesting(true);
    try {
      const result = await collaborationManager.requestCellLock(rowId, fieldId);

      if (result.success) {
        setHasLock(true);
        setLockedBy(null);

        // 设置 25 秒后自动续期（锁超时 30 秒）
        lockTimeoutRef.current = setTimeout(() => {
          // 如果仍持有锁，请求续期
          if (hasLock) {
            collaborationManager.requestCellLock(rowId, fieldId);
          }
        }, 25000);

        return true;
      } else {
        setLockedBy(result.holder?.name || '其他用户');
        notify.warning(`此字段正被 ${result.holder?.name || '其他用户'} 编辑中`);
        return false;
      }
    } catch (error) {
      console.warn('[ReviewLock] 锁请求失败，降级为无锁模式', error);
      return true; // 降级处理，允许编辑
    } finally {
      setIsRequesting(false);
    }
  }, [enabled, rowId, fieldId, hasLock]);

  // 释放锁
  const releaseLock = useCallback(() => {
    if (!enabled || !rowId || !fieldId) return;

    if (lockTimeoutRef.current) {
      clearTimeout(lockTimeoutRef.current);
      lockTimeoutRef.current = null;
    }

    if (hasLock) {
      collaborationManager.releaseCellLock(rowId, fieldId);
      setHasLock(false);
    }
  }, [enabled, rowId, fieldId, hasLock]);

  // 带锁保护的操作包装器
  const withLockProtection = useCallback(
    async <T,>(action: () => T | Promise<T>): Promise<T | undefined> => {
      const acquired = await requestLock();
      if (!acquired) {
        return undefined;
      }

      try {
        return await action();
      } finally {
        // 延迟释放锁，避免快速连续编辑时频繁获取/释放
        if (lockTimeoutRef.current) {
          clearTimeout(lockTimeoutRef.current);
        }
        lockTimeoutRef.current = setTimeout(() => {
          releaseLock();
        }, 2000); // 2秒后释放
      }
    },
    [requestLock, releaseLock],
  );

  // 组件卸载或行/字段变化时释放锁
  useEffect(() => {
    return () => {
      if (lockTimeoutRef.current) {
        clearTimeout(lockTimeoutRef.current);
      }
      if (hasLock) {
        collaborationManager.releaseCellLock(rowId, fieldId);
      }
    };
  }, [rowId, fieldId]); // 注意：不依赖 hasLock 避免循环

  // 监听其他用户的锁状态变化
  useEffect(() => {
    if (!enabled) return;

    const unsubscribe = collaborationManager.onMessage((type, payload) => {
      if (type === 'cell-lock-acquired') {
        const { lock } = payload as { lock: { rowId: string; fieldId: string; userId: string; userName: string } };
        if (lock && lock.rowId === rowId && lock.fieldId === fieldId) {
          // 检查是否是其他用户获取的锁
          const currentUserId = collaborationManager.getCurrentUserId() || '';
          if (lock.userId !== currentUserId) {
            setLockedBy(lock.userName);
          }
        }
      } else if (type === 'cell-lock-released') {
        const { rowId: releasedRowId, fieldId: releasedFieldId } = payload as { rowId: string; fieldId: string };
        if (releasedRowId === rowId && releasedFieldId === fieldId) {
          setLockedBy(null);
        }
      }
    });

    return unsubscribe;
  }, [enabled, rowId, fieldId]);

  return {
    hasLock,
    isRequesting,
    lockedBy,
    isPersistentLocked,
    isLockedByMe,
    requestLock,
    releaseLock,
    withLockProtection,
  };
}

/**
 * 锁定状态指示器组件（协作锁 - 精简版）
 * 用于在 Widget 上显示其他用户正在编辑
 */
export function LockIndicator({ userName }: { userName: string }) {
  return (
    <div
      className="absolute top-1 right-1 bg-orange-500/80 text-white text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1 z-10"
      title={`${userName} 正在编辑`}
    >
      <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
        />
      </svg>
      <span>{userName}</span>
    </div>
  );
}

/**
 * 持久锁定状态指示器组件（精简版）
 * 用于在 Widget 上显示管理员设置的锁 - 只在右上角显示小锁图标
 * - 蓝色：由当前用户锁定（可编辑）
 * - 红色：被他人锁定（不可编辑）
 */
export function PersistentLockIndicator({ isLockedByMe }: { isLockedByMe: boolean }) {
  const color = isLockedByMe ? 'text-blue-400' : 'text-red-400';
  const title = isLockedByMe ? '由您锁定' : '已锁定，无法编辑';

  return (
    <div className={`absolute top-1.5 right-1.5 ${color} z-10`} title={title}>
      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
        <path
          fillRule="evenodd"
          d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}
