/**
 * 单元格悬浮提示组件
 * 
 * 当单元格内容溢出时，显示完整内容的悬浮提示。
 * 使用 Radix UI Tooltip，支持：
 * - 多行文本显示
 * - 自动检测溢出
 * - 键盘导航友好
 */

'use client';

import { useRef, useState, useEffect, ReactNode } from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface CellTooltipProps {
  /** 悬浮提示中显示的完整内容 */
  content: string;
  /** 子元素（单元格内容） */
  children: ReactNode;
  /** 是否禁用悬浮提示（可选，默认 false） */
  disabled?: boolean;
  /** 最大宽度（默认 400px） */
  maxWidth?: number;
  /** 最大高度（默认 300px） */
  maxHeight?: number;
  /** 延迟显示时间（毫秒，默认 300） */
  delayDuration?: number;
}

export function CellTooltip({
  content,
  children,
  disabled = false,
  maxWidth = 400,
  maxHeight = 300,
  delayDuration = 300,
}: CellTooltipProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  
  // 检测内容是否溢出
  useEffect(() => {
    const checkOverflow = () => {
      const el = containerRef.current;
      if (el) {
        // 检测水平或垂直溢出
        const hasOverflow = 
          el.scrollWidth > el.clientWidth || 
          el.scrollHeight > el.clientHeight;
        setIsOverflowing(hasOverflow);
      }
    };
    
    checkOverflow();
    
    // 监听窗口 resize 重新检测
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [content]);
  
  // 如果禁用或没有内容或没有溢出，直接渲染子元素
  if (disabled || !content || !isOverflowing) {
    return (
      <div ref={containerRef} className="h-full w-full overflow-hidden">
        {children}
      </div>
    );
  }
  
  return (
    <TooltipProvider delayDuration={delayDuration}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div ref={containerRef} className="h-full w-full overflow-hidden cursor-default">
            {children}
          </div>
        </TooltipTrigger>
        <TooltipContent 
          side="bottom" 
          align="start"
          className="bg-white border border-gray-200 shadow-lg p-3"
          style={{ 
            maxWidth: `${maxWidth}px`, 
            maxHeight: `${maxHeight}px`,
            overflow: 'auto',
          }}
        >
          <pre className="whitespace-pre-wrap break-words font-sans text-sm text-gray-700 m-0">
            {content}
          </pre>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
