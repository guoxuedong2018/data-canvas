'use client';

import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, RotateCcw, RotateCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface ImagePreviewModalProps {
  images: string[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
}

/**
 * 图片预览模态框 - 支持放大、旋转、左右切换
 * 共享组件，供 ImageWidget 和 ImageGalleryWidget 使用
 */
export function ImagePreviewModal({ images, currentIndex, onClose, onNavigate }: ImagePreviewModalProps) {
  const [rotation, setRotation] = useState(0);

  // 重置旋转当图片切换时
  useEffect(() => {
    setRotation(0);
  }, [currentIndex]);

  // 键盘控制
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onNavigate((currentIndex - 1 + images.length) % images.length);
      if (e.key === 'ArrowRight') onNavigate((currentIndex + 1) % images.length);
      if (e.key === 'r' || e.key === 'R') setRotation((r) => r + 90);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, images.length, onClose, onNavigate]);

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center" onClick={onClose}>
      {/* 图片容器 */}
      <div
        className="relative flex items-center justify-center"
        style={{ width: '90vw', height: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={images[currentIndex]}
          alt={`Preview ${currentIndex + 1}`}
          className="max-w-full max-h-full object-contain transition-transform duration-200"
          style={{ transform: `rotate(${rotation}deg)` }}
        />
      </div>

      {/* 顶部工具栏 */}
      <div className="absolute top-4 right-4 flex gap-2">
        <Button
          variant="secondary"
          size="icon"
          className="h-10 w-10 rounded-full bg-white/20 hover:bg-white/30 text-white"
          onClick={(e) => {
            e.stopPropagation();
            setRotation((r) => r - 90);
          }}
          title="逆时针旋转 (R)"
        >
          <RotateCcw className="h-5 w-5" />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          className="h-10 w-10 rounded-full bg-white/20 hover:bg-white/30 text-white"
          onClick={(e) => {
            e.stopPropagation();
            setRotation((r) => r + 90);
          }}
          title="顺时针旋转 (R)"
        >
          <RotateCw className="h-5 w-5" />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          className="h-10 w-10 rounded-full bg-white/20 hover:bg-white/30 text-white"
          onClick={onClose}
          title="关闭 (Esc)"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      {/* 左右导航按钮 - 仅多图时显示 */}
      {images.length > 1 && (
        <>
          <Button
            variant="secondary"
            size="icon"
            aria-label="上一张图片"
            className="absolute left-4 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/20 hover:bg-white/30 text-white"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate((currentIndex - 1 + images.length) % images.length);
            }}
          >
            <ChevronLeft className="h-6 w-6" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            aria-label="下一张图片"
            className="absolute right-4 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/20 hover:bg-white/30 text-white"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate((currentIndex + 1) % images.length);
            }}
          >
            <ChevronRight className="h-6 w-6" />
          </Button>
        </>
      )}

      {/* 底部信息栏 */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-black/60 rounded-full px-6 py-3">
        <span className="text-white text-sm font-medium">
          {currentIndex + 1} / {images.length}
        </span>
        {rotation !== 0 && <span className="text-white/70 text-xs">旋转 {rotation % 360}°</span>}
      </div>
    </div>,
    document.body,
  );
}
