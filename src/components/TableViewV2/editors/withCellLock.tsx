/**
 * 单元格锁定 HOC
 *
 * 用于在编辑器打开时自动请求锁、关闭时释放锁
 * 如果获取锁失败，显示提示并阻止编辑
 *
 * 同时集成：
 * 1. 协作临时锁 - 防止多用户同时编辑同一单元格
 * 2. 持久权限锁 - 管理员设置的行/列/单元格锁定
 * 3. Typing indicator - 在用户输入时广播输入状态
 */

'use client';

import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import { useTypingIndicator } from '@/lib/useTypingIndicator';
import type { DataRow } from '@/types';
import { type ComponentType, forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import type { RenderEditCellProps } from 'react-data-grid';
import { useCollaboration } from '../hooks/useCollaboration';

interface WithCellLockProps extends RenderEditCellProps<DataRow> {
  field?: { id: string };
}

/**
 * 协作锁指示器 - 显示单元格被其他用户临时占用
 */
function CollaborativeLockIndicator({ userName, onClose }: { userName: string; onClose: () => void }) {
  useEffect(() => {
    // 2秒后自动关闭
    const timer = setTimeout(() => {
      onClose();
    }, 2000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="absolute inset-0 bg-orange-50 border-2 border-orange-400 flex items-center justify-center z-50 animate-pulse">
      <div className="flex items-center gap-2 text-orange-700 text-sm px-2">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
        <span>{userName} 正在编辑</span>
      </div>
    </div>
  );
}

/**
 * 持久锁指示器 - 显示单元格被管理员锁定（不可编辑）
 */
function PersistentLockIndicator({ reason, onClose }: { reason?: string; onClose: () => void }) {
  useEffect(() => {
    // 2秒后自动关闭
    const timer = setTimeout(() => {
      onClose();
    }, 2000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="absolute inset-0 bg-red-50 border-2 border-red-400 flex items-center justify-center z-50">
      <div className="flex items-center gap-2 text-red-700 text-sm px-2">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
        <span>{reason || '此单元格已被锁定'}</span>
      </div>
    </div>
  );
}

/**
 * 创建带锁功能的编辑器
 */
export function withCellLock<P extends WithCellLockProps>(WrappedEditor: ComponentType<P>) {
  return function CellLockEditor(props: P) {
    const { row, column, onClose } = props;
    const fieldId = column.key as string;
    const rowId = row.id;

    // 获取持久锁检查方法
    const canEditCell = useAppStore((state) => state.canEditCell);
    const cellLocks = useAppStore((state) => state.cellLocks);

    const { requestLock, releaseLock, currentUserId } = useCollaboration();
    const [lockState, setLockState] = useState<'pending' | 'acquired' | 'denied' | 'persistent-locked'>('pending');
    const [lockHolder, setLockHolder] = useState<string | null>(null);
    const [lockReason, setLockReason] = useState<string | undefined>(undefined);
    const renewTimerRef = useRef<NodeJS.Timeout | null>(null);
    const lockStateRef = useRef(lockState);

    // 同步 ref
    useEffect(() => {
      lockStateRef.current = lockState;
    }, [lockState]);

    // 先检查持久锁，再请求协作锁
    useEffect(() => {
      let mounted = true;
      let timeoutId: NodeJS.Timeout | null = null;

      async function acquireLock() {
        // 🔒 第一步：检查持久锁（管理员设置的行/列/单元格锁定）
        if (!canEditCell(rowId, fieldId)) {
          // 查找锁定原因
          const lock = cellLocks.find((l) => {
            switch (l.lockType) {
              case 'row':
                return l.targetId === rowId;
              case 'column':
                return l.targetId === fieldId;
              case 'cell':
                return l.targetId === `${rowId}:${fieldId}`;
              default:
                return false;
            }
          });
          setLockReason(lock?.reason || undefined);
          setLockState('persistent-locked');
          notify.warning(lock?.reason || '此单元格已被管理员锁定');
          return;
        }

        // 🔒 第二步：请求协作临时锁
        try {
          // 设置 UI 超时：500ms 后自动降级（快速响应优先）
          timeoutId = setTimeout(() => {
            if (mounted && lockStateRef.current === 'pending') {
              console.warn('[CellLock] 锁请求超时，降级为无锁模式');
              setLockState('acquired');
            }
          }, 500);

          const result = await requestLock(rowId, fieldId);
          if (!mounted) return;

          // 清除超时定时器
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }

          if (result.success) {
            setLockState('acquired');
            // 设置锁续期定时器（每 20 秒续期一次，锁超时为 30 秒）
            renewTimerRef.current = setInterval(async () => {
              try {
                await requestLock(rowId, fieldId); // 续期
              } catch (e) {
                console.warn('[CellLock] 锁续期失败', e);
              }
            }, 20000);
          } else {
            setLockState('denied');
            setLockHolder(result.holder?.name || '其他用户');
            // 通知用户
            notify.warning(`单元格正被 ${result.holder?.name || '其他用户'} 编辑中`);
          }
        } catch (error) {
          if (!mounted) return;
          // 锁请求失败，允许编辑（降级处理）
          console.warn('[CellLock] 锁请求失败，降级为无锁模式', error);
          setLockState('acquired');
        }
      }

      acquireLock();

      return () => {
        mounted = false;
        // 清理超时定时器
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        // 清理续期定时器
        if (renewTimerRef.current) {
          clearInterval(renewTimerRef.current);
          renewTimerRef.current = null;
        }
      };
    }, [rowId, fieldId, requestLock, canEditCell, cellLocks]);

    // 组件卸载时释放锁
    useEffect(() => {
      return () => {
        // 清理续期定时器
        if (renewTimerRef.current) {
          clearInterval(renewTimerRef.current);
          renewTimerRef.current = null;
        }
        if (lockState === 'acquired') {
          releaseLock(rowId, fieldId);
        }
      };
    }, [lockState, rowId, fieldId, releaseLock]);

    // 处理关闭
    const handleClose = useCallback(
      (commitChanges?: boolean) => {
        if (lockState === 'acquired') {
          releaseLock(rowId, fieldId);
        }
        onClose(commitChanges);
      },
      [lockState, rowId, fieldId, releaseLock, onClose],
    );

    // Typing indicator
    const { startTyping, stopTyping } = useTypingIndicator(rowId, fieldId);

    // 包装 props 以拦截输入事件
    const enhancedProps = {
      ...props,
      onClose: handleClose,
      // 添加输入回调，用于触发 typing indicator
      onTyping: startTyping,
      onTypingStop: stopTyping,
    };

    // 锁定中 - 显示加载状态
    if (lockState === 'pending') {
      return (
        <div className="w-full h-full flex items-center justify-center bg-gray-50">
          <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    // 持久锁定 - 显示管理员锁定提示并关闭
    if (lockState === 'persistent-locked') {
      return <PersistentLockIndicator reason={lockReason} onClose={() => onClose(false)} />;
    }

    // 协作锁定失败 - 显示其他用户正在编辑的提示并关闭
    if (lockState === 'denied') {
      return <CollaborativeLockIndicator userName={lockHolder || '其他用户'} onClose={() => onClose(false)} />;
    }

    // 获取锁成功 - 渲染编辑器
    // 注意：编辑器需要调用 onTyping/onTypingStop 来广播输入状态
    return <WrappedEditor {...(enhancedProps as P)} />;
  };
}
