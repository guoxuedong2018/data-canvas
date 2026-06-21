'use client';

import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getFileIcon } from '@/lib/fileTypes';

interface FileIconPreviewProps {
  name: string;
  className?: string;
  error?: boolean;
}

export function FileIconPreview({ name, className, error }: FileIconPreviewProps) {
  const Icon = getFileIcon(name);

  // 从文件名/URL 提取显示名
  const displayName = name.split('/').pop()?.split('?')[0] || name;

  return (
    <div className={cn(
      'flex flex-col items-center justify-center gap-2 p-4 rounded-lg bg-gray-50 min-h-[80px]',
      error && 'bg-red-50',
      className
    )}>
      {error ? (
        <AlertCircle className="w-8 h-8 text-red-400" />
      ) : (
        <Icon className="w-8 h-8 text-gray-400" />
      )}
      <span className={cn(
        'text-xs truncate max-w-full',
        error ? 'text-red-500' : 'text-gray-500'
      )}>
        {error ? '加载失败' : displayName}
      </span>
    </div>
  );
}
