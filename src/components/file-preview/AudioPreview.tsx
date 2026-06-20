'use client';

import { Music } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AudioPreviewProps {
  url: string;
  name?: string;
  className?: string;
  showControls?: boolean;
  onError?: () => void;
}

export function AudioPreview({ url, name, className, showControls = true, onError }: AudioPreviewProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 p-4 rounded-lg bg-gray-50', className)}>
      <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
        <Music className="w-6 h-6 text-blue-600" />
      </div>
      {name && (
        <span className="text-xs text-gray-500 truncate max-w-full">{name}</span>
      )}
      {showControls && (
        <audio
          src={url}
          controls
          preload="metadata"
          className="w-full max-w-[300px]"
          onError={onError}
        />
      )}
    </div>
  );
}
