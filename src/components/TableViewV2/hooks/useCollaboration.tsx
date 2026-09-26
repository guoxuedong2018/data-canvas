/**
 * 协作功能 Provider
 *
 * 提供实时协作上下文，包括：
 * - 在线用户列表
 * - 他人编辑位置
 * - 单元格聚焦/离开广播
 * - 单元格编辑锁管理
 */

'use client';

import { collaborationManager } from '@/lib/collaborationManager';
import { useAppStore } from '@/lib/store';
import type { ActiveUser } from '@/types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { CellLockInfo, CollaborationContextType } from '../types';

// 创建 Context
const CollaborationContext = createContext<CollaborationContextType | null>(null);

// Context Hook
export function useCollaboration() {
  const context = useContext(CollaborationContext);
  if (!context) {
    throw new Error('useCollaboration must be used within CollaborationProvider');
  }
  return context;
}

// 获取指定单元格的协作者 Hook
export function useCollaboratorAt(rowId: string, fieldId: string) {
  const { getCollaboratorAt } = useCollaboration();
  return getCollaboratorAt(rowId, fieldId);
}

// Provider Props
interface CollaborationProviderProps {
  children: React.ReactNode;
  projectId: string;
}

/**
 * 协作功能 Provider 组件
 */
export function CollaborationProvider({ children, projectId }: CollaborationProviderProps) {
  const currentUser = useAppStore((state) => state.currentUser);
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [lockedCells, setLockedCells] = useState<Map<string, CellLockInfo>>(new Map());

  // 当前用户信息
  const currentUserId = currentUser?.id || '';
  const currentUserName = currentUser?.name || currentUser?.email || '未知用户';

  // 订阅协作状态
  useEffect(() => {
    if (!projectId || !currentUserId) return;

    // 确保会话已启动并切换到当前项目
    collaborationManager.startSession(currentUserId, currentUserName, currentUser?.avatar, projectId);

    // 订阅活跃用户变化
    const unsubscribe = collaborationManager.subscribe((users) => {
      // 过滤掉当前用户
      setActiveUsers(users.filter((u) => u.userId !== currentUserId));
    });

    // 订阅锁状态变化
    const unsubscribeLock = collaborationManager.onMessage((type, payload) => {
      if (type === 'cell-lock-acquired') {
        const { lock } = payload as { lock: CellLockInfo & { rowId: string; fieldId: string } };
        if (lock) {
          setLockedCells((prev) => {
            const next = new Map(prev);
            next.set(`${lock.rowId}:${lock.fieldId}`, lock);
            return next;
          });
        }
      } else if (type === 'cell-lock-released') {
        const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
        setLockedCells((prev) => {
          const next = new Map(prev);
          next.delete(`${rowId}:${fieldId}`);
          return next;
        });
      }
    });

    return () => {
      unsubscribe();
      unsubscribeLock();
    };
  }, [projectId, currentUserId, currentUserName, currentUser?.avatar]);

  // 获取指定单元格的协作者
  const getCollaboratorAt = useCallback(
    (rowId: string, fieldId: string): ActiveUser | null => {
      return (
        activeUsers.find((user) => user.currentCell?.rowId === rowId && user.currentCell?.fieldId === fieldId) || null
      );
    },
    [activeUsers],
  );

  // 广播单元格聚焦
  const broadcastCellFocus = useCallback((rowId: string, fieldId: string) => {
    collaborationManager.updateCurrentCell(rowId, fieldId);
  }, []);

  // 广播单元格离开
  const broadcastCellBlur = useCallback(() => {
    collaborationManager.updateCurrentCell(null, null);
  }, []);

  // 请求单元格编辑锁
  const requestLock = useCallback(async (rowId: string, fieldId: string) => {
    const result = await collaborationManager.requestCellLock(rowId, fieldId);
    return result;
  }, []);

  // 释放单元格编辑锁
  const releaseLock = useCallback((rowId: string, fieldId: string) => {
    collaborationManager.releaseCellLock(rowId, fieldId);
    // 同时清除本地缓存
    setLockedCells((prev) => {
      const next = new Map(prev);
      next.delete(`${rowId}:${fieldId}`);
      return next;
    });
  }, []);

  // 获取单元格锁定状态
  const getCellLock = useCallback(
    (rowId: string, fieldId: string): CellLockInfo | null => {
      return lockedCells.get(`${rowId}:${fieldId}`) || null;
    },
    [lockedCells],
  );

  // Context 值
  const contextValue = useMemo<CollaborationContextType>(
    () => ({
      currentUserId,
      currentUserName,
      activeUsers,
      getCollaboratorAt,
      broadcastCellFocus,
      broadcastCellBlur,
      requestLock,
      releaseLock,
      getCellLock,
      lockedCells,
    }),
    [
      currentUserId,
      currentUserName,
      activeUsers,
      getCollaboratorAt,
      broadcastCellFocus,
      broadcastCellBlur,
      requestLock,
      releaseLock,
      getCellLock,
      lockedCells,
    ],
  );

  return <CollaborationContext.Provider value={contextValue}>{children}</CollaborationContext.Provider>;
}
