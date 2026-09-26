/**
 * 编辑器基础 Hook
 *
 * 统一处理所有编辑器的公共逻辑：
 * 1. 从 store 获取最新行数据（解决 react-data-grid row prop 不更新的问题）
 * 2. 乐观更新管理（防止外部数据覆盖本地编辑）
 * 3. 值追踪 ref（解决 React state 异步批处理导致的闭包陷阱）
 */

import { optimisticUpdateManager } from '@/lib/optimisticUpdateManager';
import { useAppStore } from '@/lib/store';
import type { DataRow } from '@/types';
import { useCallback, useRef } from 'react';

interface UseEditorBaseOptions {
  /** 行 ID */
  rowId: string;
  /** 字段 ID */
  fieldId: string;
  /** 原始 row（作为 fallback） */
  row: DataRow;
}

interface UseEditorBaseReturn<T> {
  /** 获取 store 中最新的行数据 */
  getLatestRow: () => DataRow;
  /** 值追踪 ref */
  latestValueRef: React.MutableRefObject<T>;
  /** 记录乐观更新 */
  recordOptimisticUpdate: (value: unknown) => void;
}

/**
 * 编辑器基础 Hook
 *
 * @example
 * ```tsx
 * const { getLatestRow, latestValueRef, recordOptimisticUpdate } = useEditorBase({
 *   rowId: row.id,
 *   fieldId: column.key,
 *   row,
 * });
 *
 * // 在 handleChange 中
 * latestValueRef.current = newValue;
 * recordOptimisticUpdate(newValue);
 * onRowChange({ ...getLatestRow(), [fieldId]: newValue });
 * ```
 */
export function useEditorBase<T = string>({ rowId, fieldId, row }: UseEditorBaseOptions): UseEditorBaseReturn<T> {
  // 值追踪 ref - 同步更新，解决 React state 异步批处理问题
  const latestValueRef = useRef<T>(undefined as T);

  // 从 store 获取最新行数据
  // react-data-grid 的编辑器一旦挂载，row prop 就不再更新
  // 所以我们需要在提交时从 store 获取最新的行数据，避免覆盖其他单元格的更新
  const getLatestRow = useCallback((): DataRow => {
    const currentProject = useAppStore.getState().currentProject;
    const latestRow = currentProject?.data.find((r) => r.id === rowId);
    return latestRow || row;
  }, [rowId, row]);

  // 记录乐观更新，防止外部数据覆盖本地编辑
  const recordOptimisticUpdate = useCallback(
    (value: unknown) => {
      optimisticUpdateManager.recordUpdate(rowId, fieldId, value);
    },
    [rowId, fieldId],
  );

  return {
    getLatestRow,
    latestValueRef,
    recordOptimisticUpdate,
  };
}
