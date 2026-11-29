/**
 * 文本编辑器
 *
 * 适用于: text, markdown, json, url 类型
 *
 * 特性：
 * - 类似 Excel 的扩展编辑框，内容多时自动向下/向右扩展
 * - 使用 Portal 渲染到 body，避免父容器 overflow 裁剪
 * - 最小宽度等于单元格宽度，最大宽度 400px
 * - 最小高度等于单元格高度，最大高度 300px
 *
 * 快捷键：
 * - Enter: 提交并关闭编辑器（非多行模式）
 * - Cmd/Ctrl+Enter: 插入换行符
 * - Shift+Enter: 插入换行符（备用方式）
 * - Escape: 取消编辑
 *
 * 使用 optimisticUpdateManager 管理乐观更新，
 * 防止防抖期间外部数据覆盖本地输入
 */

import {
  MAX_CELL_LENGTH,
  formatCharCount,
  getLengthStatus,
  getTruncateMessage,
  truncateToLimit,
} from '@/lib/cellLimits';
import { notify } from '@/lib/notify';
import { useUnsavedDraft } from '@/lib/unsavedDrafts';
import { useDebouncedCallback } from '@/lib/useDebounce';
import type { DataRow, FieldDefinition } from '@/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RenderEditCellProps } from 'react-data-grid';
import { createPortal } from 'react-dom';
import { useEditorBase } from './useEditorBase';

interface TextEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  onTyping?: () => void;
  onTypingStop?: () => void;
}

export function TextEditor({ row, column, onRowChange, onClose, onTyping, onTypingStop }: TextEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const closedRef = useRef(false);
  const initialValue = useRef(row[column.key] != null ? String(row[column.key]) : '').current;
  const [localValue, setLocalValue] = useState(initialValue);
  const clearDraft = useUnsavedDraft(!closedRef.current && localValue !== initialValue, () => handleClose(true));
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const rowId = row.id;
  const fieldId = column.key as string;

  // 使用统一的编辑器基类
  const { getLatestRow, latestValueRef, recordOptimisticUpdate } = useEditorBase<string>({
    rowId,
    fieldId,
    row,
  });

  // 初始化 ref
  latestValueRef.current = localValue;

  // 检测是否包含换行符，决定是否使用多行模式
  const isMultiline = localValue.includes('\n');

  // 获取单元格位置
  useEffect(() => {
    if (containerRef.current) {
      const cell = containerRef.current.closest('.rdg-cell');
      if (cell) {
        const rect = cell.getBoundingClientRect();
        setPosition({
          top: rect.top + window.scrollY,
          left: rect.left + window.scrollX,
          width: rect.width,
        });
      }
    }
  }, []);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea && position) {
      textarea.focus();
      textarea.select();
      // 自动调整尺寸
      adjustSize(textarea);
    }
  }, [position]);

  // 自动调整 textarea 尺寸（宽度和高度）
  const adjustSize = (element: HTMLTextAreaElement) => {
    // 先重置尺寸以获取正确的 scrollWidth/scrollHeight
    element.style.width = 'auto';
    element.style.height = 'auto';

    // 获取单元格的原始宽度作为最小宽度
    const cellWidth = position?.width || 150;
    const minWidth = Math.max(cellWidth, 150);
    const maxWidth = 400;
    const minHeight = 32;
    const maxHeight = 300;

    // 计算需要的宽度（基于内容）
    const contentWidth = element.scrollWidth + 4; // 4px buffer
    const newWidth = Math.max(minWidth, Math.min(maxWidth, contentWidth));

    // 设置宽度后重新计算高度
    element.style.width = `${newWidth}px`;

    // 计算需要的高度
    const contentHeight = element.scrollHeight;
    const newHeight = Math.max(minHeight, Math.min(maxHeight, contentHeight));
    element.style.height = `${newHeight}px`;
  };

  // 防抖更新：300ms 后才真正提交到 store
  const debouncedRowChange = useDebouncedCallback((newRow: DataRow) => {
    onRowChange(newRow);
  }, 300);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    let newValue = e.target.value;

    // 检查长度限制
    const result = truncateToLimit(newValue);
    if (result.truncated) {
      newValue = result.value;
      // 提示用户内容被截断
      notify.warning(getTruncateMessage(result.originalLength, result.truncatedLength));
      // 更新 textarea 显示截断后的内容
      e.target.value = newValue;
    }

    // 同步更新 ref（立即生效）和 state（异步批处理）
    latestValueRef.current = newValue;
    setLocalValue(newValue);
    // 触发 typing 广播
    onTyping?.();
    // 草稿留在编辑器中，只有提交后才登记为待同步的乐观更新。
    // 防抖更新 - 使用 getLatestRow() 获取 store 中最新的 row 数据
    debouncedRowChange({ ...getLatestRow(), [column.key]: newValue });
    adjustSize(e.target);
  };

  // 处理粘贴事件 - 提前检查长度
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData.getData('text');
    const textarea = e.currentTarget;
    const { selectionStart, selectionEnd } = textarea;

    // 计算粘贴后的总长度
    const beforeSelection = localValue.slice(0, selectionStart);
    const afterSelection = localValue.slice(selectionEnd);
    const newValue = beforeSelection + pastedText + afterSelection;

    if (newValue.length > MAX_CELL_LENGTH) {
      e.preventDefault();
      // 截断粘贴内容
      const availableSpace = MAX_CELL_LENGTH - beforeSelection.length - afterSelection.length;
      const truncatedPaste = pastedText.slice(0, Math.max(0, availableSpace));
      const finalValue = beforeSelection + truncatedPaste + afterSelection;

      // 同步更新 ref 和 state
      latestValueRef.current = finalValue;
      setLocalValue(finalValue);
      debouncedRowChange({ ...getLatestRow(), [column.key]: finalValue });

      // 提示用户
      const truncatedLength = pastedText.length - truncatedPaste.length;
      if (truncatedLength > 0) {
        notify.warning(
          `粘贴内容已截断：移除了 ${formatCharCount(truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`,
        );
      }

      // 更新光标位置
      requestAnimationFrame(() => {
        textarea.value = finalValue;
        textarea.selectionStart = textarea.selectionEnd = beforeSelection.length + truncatedPaste.length;
        adjustSize(textarea);
      });
    }
  };

  // 关闭时停止 typing 广播
  const handleClose = useCallback(
    (commit?: boolean) => {
      if (closedRef.current) return;
      closedRef.current = true;
      clearDraft();
      debouncedRowChange.cancel();
      onTypingStop?.();
      if (commit) {
        // 使用 ref 中的最新值
        const currentValue = latestValueRef.current;
        const latestRow = getLatestRow();
        // 记录乐观更新并立即提交
        recordOptimisticUpdate(currentValue);
        onRowChange({ ...latestRow, [column.key]: currentValue }, true);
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const modKey = isMac ? e.metaKey : e.ctrlKey;

    // Cmd/Ctrl + Enter: 插入换行符
    if (modKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // 阻止冒泡到 react-data-grid
      const textarea = textareaRef.current;
      if (textarea) {
        const { selectionStart, selectionEnd } = textarea;
        const newValue = `${latestValueRef.current.slice(0, selectionStart)}\n${latestValueRef.current.slice(selectionEnd)}`;
        latestValueRef.current = newValue;
        setLocalValue(newValue);
        debouncedRowChange.cancel();
        onRowChange({ ...getLatestRow(), [column.key]: newValue });
        // 移动光标到换行后
        requestAnimationFrame(() => {
          textarea.selectionStart = textarea.selectionEnd = selectionStart + 1;
          adjustSize(textarea);
        });
      }
      return;
    }

    // Shift + Enter: 也插入换行符（备用方式）
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // 阻止冒泡到 react-data-grid
      const textarea = textareaRef.current;
      if (textarea) {
        const { selectionStart, selectionEnd } = textarea;
        const newValue = `${latestValueRef.current.slice(0, selectionStart)}\n${latestValueRef.current.slice(selectionEnd)}`;
        latestValueRef.current = newValue;
        setLocalValue(newValue);
        debouncedRowChange.cancel();
        onRowChange({ ...getLatestRow(), [column.key]: newValue });
        // 移动光标到换行后
        requestAnimationFrame(() => {
          textarea.selectionStart = textarea.selectionEnd = selectionStart + 1;
          adjustSize(textarea);
        });
      }
      return;
    }

    // 普通 Enter（非多行模式时）: 提交
    if (e.key === 'Enter' && !e.shiftKey && !modKey && !isMultiline) {
      e.preventDefault();
      e.stopPropagation();
      handleClose(true);
      return;
    }

    // Escape: 取消
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      handleClose(false);
      return;
    }
  };

  // 编辑框内容 - 通过 Portal 渲染到 body
  const lengthStatus = getLengthStatus(localValue);
  const editorContent = position && (
    <div
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        minWidth: position.width,
        maxWidth: 400,
        zIndex: 2147483647,
      }}
    >
      <textarea
        ref={textareaRef}
        className={`px-2 py-1 border-2 outline-none bg-white resize-none shadow-xl rounded-sm ${
          lengthStatus === 'error'
            ? 'border-red-500'
            : lengthStatus === 'warning'
              ? 'border-yellow-500'
              : 'border-blue-500'
        }`}
        value={localValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => {
          // 使用 queueMicrotask 延迟调用，避免 react-data-grid 的 flushSync
          // 在 React 渲染周期内被调用导致警告
          queueMicrotask(() => handleClose(true));
        }}
        rows={1}
        maxLength={MAX_CELL_LENGTH}
        style={{
          minHeight: '32px',
          maxHeight: '300px',
          width: '100%',
          lineHeight: '1.5',
          overflow: 'auto',
          boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
        }}
      />
      {/* 长度指示器 - 仅在接近或超出限制时显示 */}
      {lengthStatus !== 'normal' && (
        <div className={`text-xs mt-1 ${lengthStatus === 'error' ? 'text-red-500' : 'text-yellow-600'}`}>
          {formatCharCount(localValue.length)} / {formatCharCount(MAX_CELL_LENGTH)}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* 占位元素，用于获取单元格位置 */}
      <div ref={containerRef} className="w-full h-full" />
      {/* 使用 Portal 将编辑框渲染到 body */}
      {typeof document !== 'undefined' && createPortal(editorContent, document.body)}
    </>
  );
}
