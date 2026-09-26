'use client';

import { cn } from '@/lib/utils';

interface LoadingSpinnerProps {
  /** 加载提示文本 */
  text?: string;
  /** 大小：sm(32px) / md(48px) / lg(64px) */
  size?: 'sm' | 'md' | 'lg';
  /** 是否显示卡片背景 */
  showCard?: boolean;
  /** 自定义类名 */
  className?: string;
}

const sizeMap = {
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

const borderSizeMap = {
  sm: 'border-[3px]',
  md: 'border-4',
  lg: 'border-[5px]',
};

/**
 * 统一的加载动画组件
 *
 * 使用方式：
 * - 页面级：<PageLoading text="加载中..." />
 * - 区域级：<LoadingSpinner size="sm" />
 * - 带卡片：<LoadingSpinner showCard text="数据加载中" />
 */
export function LoadingSpinner({ text, size = 'md', showCard = false, className }: LoadingSpinnerProps) {
  const spinner = (
    <div className={cn('relative', sizeMap[size])}>
      <div className={cn('absolute inset-0 border-gray-200 rounded-full', borderSizeMap[size])} />
      <div
        className={cn(
          'absolute inset-0 border-blue-500 border-t-transparent rounded-full animate-spin',
          borderSizeMap[size],
        )}
      />
    </div>
  );

  if (showCard) {
    return (
      <div className={cn('flex flex-col items-center gap-4 px-8 py-6 rounded-lg bg-white shadow-lg border', className)}>
        {spinner}
        {text && <span className="text-sm text-gray-500">{text}</span>}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      {spinner}
      {text && <span className="text-sm text-gray-500">{text}</span>}
    </div>
  );
}

/**
 * 页面级全屏 Loading
 * 用于：会话恢复、项目列表加载、切换项目
 */
export function PageLoading({ text = '疯狂加载中...' }: { text?: string }) {
  return (
    <div className="h-screen flex bg-white">
      <div className="flex-1 flex items-center justify-center">
        <LoadingSpinner text={text} />
      </div>
    </div>
  );
}
