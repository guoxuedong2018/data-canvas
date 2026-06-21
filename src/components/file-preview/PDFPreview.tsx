'use client';

import { cn } from '@/lib/utils';

interface PDFPreviewProps {
  url: string;
  className?: string;
  onError?: () => void;
}

export function PDFPreview({ url, className, onError }: PDFPreviewProps) {
  return (
    <div
      className={cn('rounded-lg overflow-hidden bg-gray-100', className)}
      style={{ aspectRatio: '1 / 1.414' }}
    >
      <embed
        src={url}
        type="application/pdf"
        className="w-full h-full"
        onError={onError}
      />
    </div>
  );
}
