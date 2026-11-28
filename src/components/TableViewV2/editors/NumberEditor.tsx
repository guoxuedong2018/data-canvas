/**
 * 数字编辑器
 *
 * 适用于: number 类型
 *
 * 使用 optimisticUpdateManager 管理乐观更新，
 * 防止防抖期间外部数据覆盖本地输入
 */

import { notify } from '@/lib/notify';
import { useUnsavedDraft } from '@/lib/unsavedDrafts';
import { useDebouncedCallback } from '@/lib/useDebounce';
import { cn } from '@/lib/utils';
import type { DataRow, FieldDefinition } from '@/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RenderEditCellProps } from 'react-data-grid';
import { useEditorBase } from './useEditorBase';

interface NumberEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  onTyping?: () => void;
  onTypingStop?: () => void;
}

// 验证是否为有效的数字输入（包括中间输入状态）
const isValidNumberInput = (value: string): boolean => {
  if (value === '' || value === '-' || value === '.' || value === '-.') return true;
  // 只允许数字、小数点、负号
  return /^-?\d*\.?\d*$/.test(value) && !Number.isNaN(Number.parseFloat(value));
};

// 过滤非法字符，只保留数字相关字符（阻挡中文等）
// 返回 { filtered: 过滤后的值, hasInvalidChars: 是否有非法字符被过滤 }
const filterToNumberChars = (value: string): { filtered: string; hasInvalidChars: boolean } => {
  const filtered = value.replace(/[^\d.\-]/g, '');
  return { filtered, hasInvalidChars: filtered !== value };
};

export function NumberEditor({ row, column, onRowChange, onClose, onTyping, onTypingStop }: NumberEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const closedRef = useRef(false);
  const initialValue = useRef(row[column.key] != null ? String(row[column.key]) : '').current;
  const [localValue, setLocalValue] = useState(initialValue);
  const clearDraft = useUnsavedDraft(!closedRef.current && localValue !== initialValue, () => handleClose(true));
  const [hasError, setHasError] = useState(false);
  const fieldId = column.key as string;

  // 使用统一的编辑器基类
  const { getLatestRow, latestValueRef, recordOptimisticUpdate } = useEditorBase<string>({
    rowId: row.id,
    fieldId,
    row,
  });

  // 初始化 ref
  latestValueRef.current = localValue;

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  // 防抖更新
  const debouncedRowChange = useDebouncedCallback((newRow: DataRow) => {
    onRowChange(newRow);
  }, 300);

  // 用于防止重复提示
  const hasShownWarningRef = useRef(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // 过滤非法字符（如中文）
    const { filtered: filteredValue, hasInvalidChars } = filterToNumberChars(e.target.value);

    // 如果有非法字符被过滤，给用户提示（每次编辑只提示一次）
    if (hasInvalidChars && !hasShownWarningRef.current) {
      hasShownWarningRef.current = true;
      notify.warning('数字字段仅支持输入数字、小数点和负号');
    }

    // 如果过滤后的值与输入不同，更新输入框
    if (filteredValue !== e.target.value) {
      e.target.value = filteredValue;
    }

    const inputValue = filteredValue;

    // 同步更新 ref 和 state
    latestValueRef.current = inputValue;
    setLocalValue(inputValue);
    onTyping?.();

    // 验证输入是否有效
    const isValid = isValidNumberInput(inputValue);
    setHasError(!isValid && inputValue !== '');

    // 允许空值、负号、小数点（中间输入状态）
    if (inputValue === '' || inputValue === '-' || inputValue === '.' || inputValue === '-.') {
      debouncedRowChange({ ...getLatestRow(), [column.key]: inputValue });
      return;
    }

    // 只有有效数字才更新
    if (isValid) {
      const numValue = Number.parseFloat(inputValue);
      debouncedRowChange({ ...getLatestRow(), [column.key]: numValue });
    }
  };

  // 关闭时提交最终值
  const handleClose = useCallback(
    (commit?: boolean) => {
      if (closedRef.current) return;
      closedRef.current = true;
      clearDraft();
      debouncedRowChange.cancel();
      onTypingStop?.();
      if (commit) {
        const currentValue = latestValueRef.current;
        const parsedValue = Number.parseFloat(currentValue);
        const valueToSave = Number.isNaN(parsedValue) ? currentValue : parsedValue;
        const latestRow = getLatestRow();
        recordOptimisticUpdate(valueToSave);
        onRowChange({ ...latestRow, [column.key]: valueToSave }, true);
      }
      onClose(commit);
    },
    [
      onClose,
      onTypingStop,
      debouncedRowChange,
      onRowChange,
      column.key,
      getLatestRow,
      latestValueRef,
      recordOptimisticUpdate,
      clearDraft,
    ],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
    }
    if (e.key === 'Enter') {
      handleClose(true);
    } else if (e.key === 'Escape') {
      handleClose(false);
    }
  };

  return (
    <div className="relative w-full h-full">
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        className={cn(
          'w-full h-full px-2 border-2 outline-none bg-white text-right font-mono',
          hasError ? 'border-red-500 bg-red-50' : 'border-blue-500',
        )}
        value={localValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          // 使用 queueMicrotask 延迟调用，避免 react-data-grid 的 flushSync
          // 在 React 渲染周期内被调用导致警告
          queueMicrotask(() => handleClose(true));
        }}
        title={hasError ? '请输入有效数字' : undefined}
      />
      {hasError && (
        <div className="absolute -bottom-5 left-0 right-0 text-xs text-red-500 bg-white px-1 truncate z-10">
          请输入有效数字
        </div>
      )}
    </div>
  );
}
