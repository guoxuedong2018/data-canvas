/**
 * 单元格 Typing Indicator 包装器
 * 
 * 用于在单元格中显示其他用户正在输入的状态
 */

'use client';

import { ReactNode } from 'react';
import { useAllTypingStates } from '@/lib/useTypingIndicator';

interface CellTypingWrapperProps {
  rowId: string;
  fieldId: string;
  children: ReactNode;
}

/**
 * 包装单元格内容，显示其他用户的输入状态
 */
export function CellTypingWrapper({ rowId, fieldId, children }: CellTypingWrapperProps) {
  const { isTyping, getTypingUser } = useAllTypingStates();
  
  const typing = isTyping(rowId, fieldId);
  const typingUser = getTypingUser(rowId, fieldId);
  
  if (!typing) {
    return <>{children}</>;
  }
  
  return (
    <div className="relative w-full h-full">
      {children}
      {/* Typing indicator overlay */}
      <div className="absolute inset-0 bg-blue-50/30 pointer-events-none">
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-400 animate-pulse" />
      </div>
      {/* Typing user badge */}
      <div className="absolute -top-1 right-1 z-10">
        <span className="text-[10px] text-blue-600 bg-blue-100 px-1 rounded shadow-sm whitespace-nowrap">
          ✏️ {typingUser?.userName}
        </span>
      </div>
    </div>
  );
}

/**
 * 独立的 Typing Indicator 组件
 * 可以在其他地方使用（如单元格下方的提示）
 */
export function TypingIndicator({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { isTyping, getTypingUser } = useAllTypingStates();
  
  const typing = isTyping(rowId, fieldId);
  const typingUser = getTypingUser(rowId, fieldId);
  
  if (!typing || !typingUser) {
    return null;
  }
  
  return (
    <div className="flex items-center gap-1 text-xs text-blue-600">
      <span className="flex gap-0.5">
        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
        <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
      </span>
      <span>{typingUser.userName} 正在输入...</span>
    </div>
  );
}
