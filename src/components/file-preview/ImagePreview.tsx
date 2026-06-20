'use client';

import { useState } from 'react';
import { ZoomIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ImagePreviewModal } from '@/components/shared/ImagePreviewModal';

interface ImagePreviewProps {
  url: string;
  className?: string;
  zoomable?: boolean;
  onError?: () => void;
}

export function ImagePreview({ url, className, zoomable = true, onError }: ImagePreviewProps) {
  const [showModal, setShowModal] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  return (
    <>
      <div
        className={cn(
          'relative rounded-lg overflow-hidden bg-gray-50',
          zoomable && 'cursor-pointer',
          className
        )}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={() => zoomable && setShowModal(true)}
      >
        <img
          src={url}
          alt="preview"
          className="w-full h-auto block"
          onError={onError}
        />
        {zoomable && isHovered && (
          <div className="absolute inset-0 bg-black/30 flex items-center justify-center transition-opacity">
            <ZoomIn className="w-6 h-6 text-white" />
          </div>
        )}
      </div>

      {showModal && (
        <ImagePreviewModal
          images={[url]}
          currentIndex={0}
          onClose={() => setShowModal(false)}
          onNavigate={() => {}}
        />
      )}
    </>
  );
}
