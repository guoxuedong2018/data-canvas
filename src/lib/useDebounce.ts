/**
 * 防抖 Hook
 *
 * 用于延迟执行函数，减少频繁调用
 */

import { useCallback, useEffect, useRef } from 'react';

/**
 * 带 cancel 方法的防抖函数类型
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DebouncedFunction<T extends (...args: any[]) => void> = T & {
  cancel: () => void;
};

/**
 * 创建防抖函数
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useDebouncedCallback<T extends (...args: any[]) => void>(
  callback: T,
  delay: number,
): DebouncedFunction<T> {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const callbackRef = useRef(callback);

  // 保持回调最新
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  // 取消待执行的防抖
  const cancel = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const debouncedCallback = useCallback(
    (...args: Parameters<T>) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      timeoutRef.current = setTimeout(() => {
        callbackRef.current(...args);
      }, delay);
    },
    [delay],
  ) as DebouncedFunction<T>;

  // 附加 cancel 方法
  debouncedCallback.cancel = cancel;

  return debouncedCallback;
}

/**
 * 获取最新值的 Hook
 *
 * 返回一个始终指向最新值的 ref，解决闭包陷阱问题
 * 用于需要在回调中访问最新 state 值的场景
 */
export function useLatest<T>(value: T): React.MutableRefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * 防抖值 Hook
 *
 * 返回延迟更新的值
 */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);

  return debouncedValue;
}

// 需要导入 useState
import { useState } from 'react';

/**
 * 带立即执行选项的防抖 Hook
 *
 * @param callback 要执行的回调
 * @param delay 防抖延迟(ms)
 * @param options.leading 是否在首次调用时立即执行
 * @param options.trailing 是否在延迟结束后执行（默认 true）
 */
export function useDebounce<T extends (...args: unknown[]) => void>(
  callback: T,
  delay: number,
  options?: { leading?: boolean; trailing?: boolean },
): { debouncedFn: T; flush: () => void; cancel: () => void } {
  const { leading = false, trailing = true } = options || {};
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const callbackRef = useRef(callback);
  const lastArgsRef = useRef<Parameters<T> | null>(null);
  const hasLeadingRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const cancel = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    hasLeadingRef.current = false;
    lastArgsRef.current = null;
  }, []);

  const flush = useCallback(() => {
    if (timeoutRef.current && lastArgsRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
      callbackRef.current(...lastArgsRef.current);
      lastArgsRef.current = null;
      hasLeadingRef.current = false;
    }
  }, []);

  const debouncedFn = useCallback(
    (...args: Parameters<T>) => {
      lastArgsRef.current = args;

      // 清除之前的定时器
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      // 首次调用立即执行
      if (leading && !hasLeadingRef.current) {
        hasLeadingRef.current = true;
        callbackRef.current(...args);

        // 设置重置 leading 状态的定时器
        timeoutRef.current = setTimeout(() => {
          hasLeadingRef.current = false;
          if (trailing && lastArgsRef.current) {
            callbackRef.current(...lastArgsRef.current);
          }
          lastArgsRef.current = null;
        }, delay);
      } else {
        // 非首次或非 leading 模式，设置延迟执行
        timeoutRef.current = setTimeout(() => {
          if (trailing) {
            callbackRef.current(...args);
          }
          hasLeadingRef.current = false;
          lastArgsRef.current = null;
        }, delay);
      }
    },
    [delay, leading, trailing],
  ) as T;

  return { debouncedFn, flush, cancel };
}
