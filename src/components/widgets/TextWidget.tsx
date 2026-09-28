'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MAX_CELL_LENGTH, formatCharCount, getLengthStatus, truncateToLimit } from '@/lib/cellLimits';
import { notify } from '@/lib/notify';
import { useDebouncedCallback } from '@/lib/useDebounce';
import { useCallback, useEffect, useRef, useState } from 'react';

interface TextWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  isTextarea?: boolean;
  disabled?: boolean;
}

export function TextWidget({ fieldName, value, onChange, isTextarea = true, disabled = false }: TextWidgetProps) {
  // 使用非受控组件模式，通过 ref 直接操作 DOM，避免光标跳动
  const inputRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const isComposingRef = useRef(false);
  // 跟踪内部值，仅用于长度状态显示
  const [internalValue, setInternalValue] = useState(value || '');
  // 记录上次同步的外部值，防止重复同步
  const lastExternalValueRef = useRef(value);

  // 当外部 value 变化时同步到 DOM（仅处理来自其他用户的协作更新）
  useEffect(() => {
    // 只有当外部值真正变化，且不在输入法组合过程中时才同步
    if (value !== lastExternalValueRef.current && !isComposingRef.current) {
      lastExternalValueRef.current = value;
      setInternalValue(value || '');
      // 直接更新 DOM 值，但保留光标位置（如果是协作更新）
      if (inputRef.current && inputRef.current.value !== value) {
        // 保存光标位置
        const { selectionStart, selectionEnd } = inputRef.current;
        inputRef.current.value = value || '';
        // 仅在光标在有效范围内时恢复（协作更新可能改变内容长度）
        const newLength = (value || '').length;
        if (selectionStart !== null && selectionEnd !== null) {
          inputRef.current.selectionStart = Math.min(selectionStart, newLength);
          inputRef.current.selectionEnd = Math.min(selectionEnd, newLength);
        }
      }
    }
  }, [value]);

  const lengthStatus = getLengthStatus(internalValue);

  // 防抖同步到父组件（减少 API 调用频率）
  const debouncedOnChange = useDebouncedCallback((newValue: string) => {
    onChange(newValue);
  }, 300);

  // 处理输入变化 - 使用 onInput 而非 onChange，更接近原生行为
  const handleInput = useCallback(
    (e: React.FormEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      if (isComposingRef.current) return; // 输入法组合过程中不处理

      const target = e.currentTarget;
      let newValue = target.value;

      // 检查长度限制
      const result = truncateToLimit(newValue);
      if (result.truncated) {
        newValue = result.value;
        target.value = newValue;
        notify.warning(
          `内容已截断：移除了 ${formatCharCount(result.truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`,
        );
      }

      // 更新内部状态（用于长度显示）
      setInternalValue(newValue);
      lastExternalValueRef.current = newValue;
      // 防抖同步到父组件
      debouncedOnChange(newValue);
    },
    [debouncedOnChange],
  );

  // 输入法组合开始
  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
  }, []);

  // 输入法组合结束，立即同步
  const handleCompositionEnd = useCallback(
    (e: React.CompositionEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      isComposingRef.current = false;
      const target = e.currentTarget;
      let newValue = target.value;

      const result = truncateToLimit(newValue);
      if (result.truncated) {
        newValue = result.value;
        target.value = newValue;
      }

      setInternalValue(newValue);
      lastExternalValueRef.current = newValue;
      debouncedOnChange(newValue);
    },
    [debouncedOnChange],
  );

  // 失焦时立即同步（确保最终值被保存，取消防抖等待）
  const handleBlur = useCallback(() => {
    debouncedOnChange.cancel();
    const currentValue = inputRef.current?.value || '';
    if (currentValue !== value) {
      onChange(currentValue);
    }
  }, [value, onChange, debouncedOnChange]);

  // 处理粘贴事件
  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const pastedText = e.clipboardData.getData('text');
      const target = e.currentTarget;
      const { selectionStart, selectionEnd } = target;
      const currentValue = target.value;

      const beforeSelection = currentValue.slice(0, selectionStart || 0);
      const afterSelection = currentValue.slice(selectionEnd || 0);
      const newValue = beforeSelection + pastedText + afterSelection;

      if (newValue.length > MAX_CELL_LENGTH) {
        e.preventDefault();
        const availableSpace = MAX_CELL_LENGTH - beforeSelection.length - afterSelection.length;
        const truncatedPaste = pastedText.slice(0, Math.max(0, availableSpace));
        const finalValue = beforeSelection + truncatedPaste + afterSelection;

        target.value = finalValue;
        setInternalValue(finalValue);
        lastExternalValueRef.current = finalValue;
        debouncedOnChange(finalValue);

        // 恢复光标位置
        requestAnimationFrame(() => {
          target.selectionStart = target.selectionEnd = beforeSelection.length + truncatedPaste.length;
        });

        const truncatedLength = pastedText.length - truncatedPaste.length;
        if (truncatedLength > 0) {
          notify.warning(
            `粘贴内容已截断：移除了 ${formatCharCount(truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`,
          );
        }
      }
    },
    [debouncedOnChange],
  );

  // 共享的 className
  const inputClassName = `${
    lengthStatus === 'error' ? 'border-red-500' : lengthStatus === 'warning' ? 'border-yellow-500' : ''
  }`;

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
          {lengthStatus !== 'normal' && (
            <span className={`text-xs ${lengthStatus === 'error' ? 'text-red-500' : 'text-yellow-600'}`}>
              {formatCharCount(internalValue.length)} / {formatCharCount(MAX_CELL_LENGTH)}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col min-h-0">
        {isTextarea ? (
          <textarea
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            defaultValue={value}
            onInput={handleInput}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            onBlur={handleBlur}
            onPaste={handlePaste}
            maxLength={MAX_CELL_LENGTH}
            className={`flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm h-full min-h-0 resize-none ${inputClassName}`}
            placeholder="Enter text..."
            disabled={disabled}
          />
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            type="text"
            defaultValue={value}
            onInput={handleInput}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            onBlur={handleBlur}
            onPaste={handlePaste}
            maxLength={MAX_CELL_LENGTH}
            className={`flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm ${inputClassName}`}
            placeholder="Enter text..."
            disabled={disabled}
          />
        )}
      </CardContent>
    </Card>
  );
}
