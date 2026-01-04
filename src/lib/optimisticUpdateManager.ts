/**
 * 乐观更新管理器
 * 
 * 统一管理单元格的乐观更新，解决以下问题：
 * 1. 本地更新与服务端响应的竞态条件
 * 2. 快速连续操作时的状态回滚
 * 3. 多个组件重复实现相同逻辑
 * 
 * 核心思路：
 * - 每个单元格维护一个 pending 操作
 * - 本地更新立即生效（乐观）
 * - 服务端确认后清除 pending
 * - 外部数据更新时，如果有 pending 操作则忽略该单元格的同步
 */

type CellKey = string; // `${rowId}:${fieldId}` 格式

interface PendingOperation {
  rowId: string;
  fieldId: string;
  value: unknown;
  timestamp: number;
  confirmed: boolean;
}

class OptimisticUpdateManager {
  private pendingOps = new Map<CellKey, PendingOperation>();
  private listeners = new Set<() => void>();
  
  // 确认超时时间（超过此时间未确认则允许外部覆盖）
  private readonly CONFIRM_TIMEOUT = 5000; // 5秒
  
  /**
   * 生成单元格键
   */
  private getKey(rowId: string, fieldId: string): CellKey {
    return `${rowId}:${fieldId}`;
  }
  
  /**
   * 记录一个乐观更新
   * 在本地状态更新的同时调用
   */
  recordUpdate(rowId: string, fieldId: string, value: unknown): void {
    const key = this.getKey(rowId, fieldId);
    this.pendingOps.set(key, {
      rowId,
      fieldId,
      value,
      timestamp: Date.now(),
      confirmed: false,
    });
    this.notifyListeners();
  }
  
  /**
   * 确认服务端已接收更新
   * 在 API 调用成功后调用
   */
  confirmUpdate(rowId: string, fieldId: string): void {
    const key = this.getKey(rowId, fieldId);
    const pending = this.pendingOps.get(key);
    if (pending) {
      pending.confirmed = true;
      // 确认后延迟清除，给 UI 一点时间完成渲染
      setTimeout(() => {
        const current = this.pendingOps.get(key);
        if (current?.confirmed) {
          this.pendingOps.delete(key);
          this.notifyListeners();
        }
      }, 100);
    }
  }
  
  /**
   * 回滚更新（服务端拒绝或出错时）
   */
  rollbackUpdate(rowId: string, fieldId: string): void {
    const key = this.getKey(rowId, fieldId);
    this.pendingOps.delete(key);
    this.notifyListeners();
  }
  
  /**
   * 检查单元格是否有 pending 操作
   * 用于决定是否接受外部数据更新
   */
  hasPendingUpdate(rowId: string, fieldId: string): boolean {
    const key = this.getKey(rowId, fieldId);
    const pending = this.pendingOps.get(key);
    
    if (!pending) return false;
    
    // 检查是否超时
    if (Date.now() - pending.timestamp > this.CONFIRM_TIMEOUT) {
      this.pendingOps.delete(key);
      return false;
    }
    
    return true;
  }
  
  /**
   * 获取单元格的 pending 值
   * 如果有 pending 操作，返回本地值；否则返回 null
   */
  getPendingValue(rowId: string, fieldId: string): unknown | null {
    const key = this.getKey(rowId, fieldId);
    const pending = this.pendingOps.get(key);
    
    if (!pending) return null;
    
    // 检查是否超时
    if (Date.now() - pending.timestamp > this.CONFIRM_TIMEOUT) {
      this.pendingOps.delete(key);
      return null;
    }
    
    return pending.value;
  }
  
  /**
   * 智能合并外部数据
   * 保留有 pending 操作的单元格的本地值
   */
  mergeExternalData<T extends { id: string; [key: string]: unknown }>(
    localRows: T[],
    externalRows: T[]
  ): T[] {
    // 清理过期的 pending 操作
    this.cleanupExpiredOps();
    
    // 如果没有 pending 操作，直接返回外部数据
    if (this.pendingOps.size === 0) {
      return externalRows;
    }
    
    // 构建 pending 操作的 rowId -> fieldId -> value 映射
    const pendingByRow = new Map<string, Map<string, unknown>>();
    for (const [, op] of this.pendingOps) {
      if (!pendingByRow.has(op.rowId)) {
        pendingByRow.set(op.rowId, new Map());
      }
      pendingByRow.get(op.rowId)!.set(op.fieldId, op.value);
    }
    
    // 合并：外部数据为基础，保留 pending 的本地值
    return externalRows.map(row => {
      const pendingFields = pendingByRow.get(row.id);
      if (!pendingFields || pendingFields.size === 0) {
        return row;
      }
      
      // 找到本地行以获取 pending 值
      const localRow = localRows.find(r => r.id === row.id);
      if (!localRow) {
        return row;
      }
      
      // 合并 pending 字段
      const merged = { ...row } as Record<string, unknown>;
      for (const [fieldId, pendingValue] of pendingFields) {
        merged[fieldId] = pendingValue;
      }
      
      return merged as T;
    });
  }
  
  /**
   * 清理过期的 pending 操作
   */
  private cleanupExpiredOps(): void {
    const now = Date.now();
    for (const [key, op] of this.pendingOps) {
      if (now - op.timestamp > this.CONFIRM_TIMEOUT) {
        this.pendingOps.delete(key);
      }
    }
  }
  
  /**
   * 订阅变化
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  
  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
  
  /**
   * 获取所有 pending 操作（调试用）
   */
  getAllPending(): PendingOperation[] {
    return Array.from(this.pendingOps.values());
  }
  
  /**
   * 清除所有 pending 操作（重置状态）
   */
  clear(): void {
    this.pendingOps.clear();
    this.notifyListeners();
  }
}

// 单例导出
export const optimisticUpdateManager = new OptimisticUpdateManager();

/**
 * React Hook：使用乐观更新管理器
 */
import { useCallback, useSyncExternalStore } from 'react';

export function useOptimisticUpdate(rowId: string, fieldId: string) {
  // 订阅变化
  const subscribe = useCallback(
    (onStoreChange: () => void) => optimisticUpdateManager.subscribe(onStoreChange),
    []
  );
  
  const getSnapshot = useCallback(
    () => optimisticUpdateManager.hasPendingUpdate(rowId, fieldId),
    [rowId, fieldId]
  );
  
  const hasPending = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  
  const recordUpdate = useCallback(
    (value: unknown) => optimisticUpdateManager.recordUpdate(rowId, fieldId, value),
    [rowId, fieldId]
  );
  
  const confirmUpdate = useCallback(
    () => optimisticUpdateManager.confirmUpdate(rowId, fieldId),
    [rowId, fieldId]
  );
  
  const rollbackUpdate = useCallback(
    () => optimisticUpdateManager.rollbackUpdate(rowId, fieldId),
    [rowId, fieldId]
  );
  
  const getPendingValue = useCallback(
    () => optimisticUpdateManager.getPendingValue(rowId, fieldId),
    [rowId, fieldId]
  );
  
  return {
    hasPending,
    recordUpdate,
    confirmUpdate,
    rollbackUpdate,
    getPendingValue,
  };
}
