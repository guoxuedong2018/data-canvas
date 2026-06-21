'use client';

import { cn } from '@/lib/utils';

interface VideoPreviewProps {
  url: string;
  className?: string;
  showControls?: boolean;
  onError?: () => void;
}

export function VideoPreview({ url, className, showControls = true, onError }: VideoPreviewProps) {
  return (
    <div className={cn('rounded-lg overflow-hidden bg-black', className)}>
      <video
        src={url}
        controls={showControls}
        preload="metadata"
        className="w-full h-full object-contain"
        onError={onError}
      />
    </div>
  );
}
