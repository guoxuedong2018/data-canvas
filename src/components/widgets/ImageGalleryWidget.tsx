'use client';

import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Images, LayoutGrid, Rows, X, ZoomIn, AlertTriangle, RotateCw, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';
import { checkUrlExpiration, formatExpireTime, type UrlExpirationResult } from '@/lib/urlExpiration';

interface ImageGalleryWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  layout?: 'horizontal' | 'vertical' | 'grid';
}

/**
 * 解析多图字符串
 */
function parseImageUrls(value: string): string[] {
  if (!value || !value.trim()) return [];

  const trimmed = value.trim();

  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
      }
    } catch {
      try {
        const normalized = trimmed.replace(/'/g, '"');
        const parsed = JSON.parse(normalized);
        if (Array.isArray(parsed)) {
          return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
        }
      } catch {
        // 继续
      }
    }
  }

  if (trimmed.includes('\n')) {
    return trimmed
      .split('\n')
      .map(s => s.trim())
      .filter(s => s !== '' && (s.startsWith('http') || s.startsWith('/')));
  }

  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map(s => s.trim())
      .filter(s => s !== '' && (s.startsWith('http') || s.startsWith('/')));
  }

  if (trimmed.startsWith('http') || trimmed.startsWith('/')) {
    return [trimmed];
  }

  return [];
}

// 全局预览模态框组件
function ImagePreviewModal({ 
  images, 
  currentIndex, 
  onClose, 
  onNavigate 
}: { 
  images: string[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
}) {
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
      if (e.key === 'r' || e.key === 'R') setRotation(r => r + 90);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, images.length, onClose, onNavigate]);

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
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
          onClick={(e) => { e.stopPropagation(); setRotation(r => r - 90); }}
          title="逆时针旋转 (R)"
        >
          <RotateCcw className="h-5 w-5" />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          className="h-10 w-10 rounded-full bg-white/20 hover:bg-white/30 text-white"
          onClick={(e) => { e.stopPropagation(); setRotation(r => r + 90); }}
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

      {/* 左右导航按钮 */}
      {images.length > 1 && (
        <>
          <Button
            variant="secondary"
            size="icon"
            className="absolute left-4 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/20 hover:bg-white/30 text-white"
            onClick={(e) => { e.stopPropagation(); onNavigate((currentIndex - 1 + images.length) % images.length); }}
          >
            <ChevronLeft className="h-6 w-6" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="absolute right-4 top-1/2 -translate-y-1/2 h-12 w-12 rounded-full bg-white/20 hover:bg-white/30 text-white"
            onClick={(e) => { e.stopPropagation(); onNavigate((currentIndex + 1) % images.length); }}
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
        {rotation !== 0 && (
          <span className="text-white/70 text-xs">
            旋转 {rotation % 360}°
          </span>
        )}
      </div>
    </div>,
    document.body
  );
}

export function ImageGalleryWidget({ 
  fieldName, 
  value, 
  onChange,
  layout = 'grid'
}: ImageGalleryWidgetProps) {
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [currentLayout, setCurrentLayout] = useState<'horizontal' | 'vertical' | 'grid'>(layout);
  const [expiredUrls, setExpiredUrls] = useState<Map<string, UrlExpirationResult>>(new Map());
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const imageUrls = useMemo(() => parseImageUrls(value), [value]);

  // 当图片列表变化时，检查并重置 previewIndex
  useEffect(() => {
    if (previewIndex !== null && previewIndex >= imageUrls.length) {
      setPreviewIndex(imageUrls.length > 0 ? imageUrls.length - 1 : null);
    }
    // 如果图片列表为空，关闭预览
    if (imageUrls.length === 0 && previewIndex !== null) {
      setPreviewIndex(null);
    }
  }, [imageUrls.length, previewIndex]);

  useEffect(() => {
    const newExpiredUrls = new Map<string, UrlExpirationResult>();
    for (const url of imageUrls) {
      const result = checkUrlExpiration(url);
      if (result.isExpired || result.message) {
        newExpiredUrls.set(url, result);
      }
    }
    setExpiredUrls(newExpiredUrls);
  }, [imageUrls]);

  const expiredCount = Array.from(expiredUrls.values()).filter(r => r.isExpired).length;
  const warningCount = expiredUrls.size - expiredCount;

  const handleImageError = (url: string) => {
    setImageErrors(prev => new Set(prev).add(url));
  };

  // 根据布局获取容器样式
  const getContainerClass = () => {
    switch (currentLayout) {
      case 'horizontal':
        return 'flex flex-row gap-3 overflow-x-auto pb-2 items-stretch h-full';
      case 'vertical':
        return 'flex flex-col gap-3 overflow-y-auto';
      case 'grid':
        return 'grid grid-cols-2 sm:grid-cols-3 gap-2 overflow-y-auto';
      default:
        return 'flex flex-row gap-3 overflow-x-auto pb-2 items-stretch h-full';
    }
  };

  // 根据布局获取图片项样式
  const getItemClass = () => {
    switch (currentLayout) {
      case 'horizontal':
        return 'flex-shrink-0 h-full w-auto'; // 高度自适应容器，宽度自适应
      case 'vertical':
        return 'w-full'; // 宽度100%，高度自适应
      case 'grid':
        return 'aspect-square'; // 正方形
      default:
        return 'flex-shrink-0 h-full w-auto';
    }
  };

  // 根据布局获取图片样式
  const getImageClass = () => {
    switch (currentLayout) {
      case 'horizontal':
        return 'h-full w-auto object-contain'; // 高度填满，宽度自适应
      case 'vertical':
        return 'w-full h-auto object-contain'; // 宽度填满，高度自适应
      case 'grid':
        return 'w-full h-full object-contain'; // 完整显示图片
      default:
        return 'h-full w-auto object-contain';
    }
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
            {(expiredCount > 0 || warningCount > 0) && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className={'flex items-center gap-1 ' + (expiredCount > 0 ? 'text-red-500' : 'text-yellow-500')}>
                      <AlertTriangle className="w-4 h-4" />
                      <span className="text-xs">{expiredCount > 0 ? expiredCount : warningCount}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{expiredCount > 0 ? expiredCount + ' 张图片链接已过期' : warningCount + ' 张图片链接即将过期'}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
          <div className="flex gap-1">
            <Button
              variant={currentLayout === 'horizontal' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-6 w-6"
              onClick={() => setCurrentLayout('horizontal')}
              title="横向平铺"
            >
              <Rows className="h-3 w-3 rotate-90" />
            </Button>
            <Button
              variant={currentLayout === 'vertical' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-6 w-6"
              onClick={() => setCurrentLayout('vertical')}
              title="纵向平铺"
            >
              <Rows className="h-3 w-3" />
            </Button>
            <Button
              variant={currentLayout === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-6 w-6"
              onClick={() => setCurrentLayout('grid')}
              title="网格视图"
            >
              <LayoutGrid className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-2 min-h-0 overflow-hidden">
        {/* 横向布局使用原生 div 确保高度正确传递，其他布局使用 ScrollArea */}
        {currentLayout === 'horizontal' ? (
          <div className="flex-1 rounded-lg border border-gray-200 bg-gray-50 min-h-[100px] overflow-hidden">
            <div className="p-3 h-full">
              {imageUrls.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400">
                  <div className="flex flex-col items-center gap-2">
                    <Images className="w-8 h-8" />
                    <span className="text-xs">No images</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-row gap-3 overflow-x-auto h-full items-stretch pb-2">
                  {imageUrls.map((url, index) => {
                    const urlStatus = expiredUrls.get(url);
                    const isHovered = hoveredIndex === index;
                    return (
                      <div 
                        key={url + '-' + index}
                        className={'flex-shrink-0 relative rounded-lg overflow-hidden border bg-white cursor-pointer ' + (urlStatus?.isExpired ? 'border-red-300' : 'border-gray-200')}
                        onClick={() => setPreviewIndex(index)}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      >
                        {imageErrors.has(url) ? (
                          <div className="h-full min-w-[120px] flex items-center justify-center bg-gray-100 text-gray-400">
                            <span className="text-xs">{urlStatus?.isExpired ? '链接已过期' : '加载失败'}</span>
                          </div>
                        ) : (
                          <img
                            src={url}
                            alt={fieldName + ' ' + (index + 1)}
                            className="h-full w-auto object-contain"
                            onError={() => handleImageError(url)}
                          />
                        )}
                        {urlStatus && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className={'absolute top-1 right-1 p-0.5 rounded ' + (urlStatus.isExpired ? 'bg-red-500' : 'bg-yellow-500')}>
                                  <AlertTriangle className="h-3 w-3 text-white" />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{urlStatus.message || (urlStatus.expireTime ? formatExpireTime(urlStatus.expireTime) : '链接状态异常')}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        <div className={`absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
                          <Button
                            variant="secondary"
                            size="icon"
                            className="h-8 w-8"
                            onClick={(e) => { e.stopPropagation(); setPreviewIndex(index); }}
                            title="查看大图"
                          >
                            <ZoomIn className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="absolute bottom-1 left-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
                          {index + 1}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <ScrollArea className="flex-1 rounded-lg border border-gray-200 bg-gray-50 min-h-[100px]">
            <div className="p-3">
              {imageUrls.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400 py-8">
                  <div className="flex flex-col items-center gap-2">
                    <Images className="w-8 h-8" />
                    <span className="text-xs">No images</span>
                  </div>
                </div>
              ) : (
                <div className={getContainerClass()}>
                  {imageUrls.map((url, index) => {
                    const urlStatus = expiredUrls.get(url);
                    const isHovered = hoveredIndex === index;
                    return (
                      <div 
                        key={url + '-' + index}
                        className={'relative rounded-lg overflow-hidden border bg-white cursor-pointer ' + (urlStatus?.isExpired ? 'border-red-300' : 'border-gray-200') + ' ' + getItemClass()}
                        onClick={() => setPreviewIndex(index)}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      >
                        {imageErrors.has(url) ? (
                          <div className="w-full h-full min-h-[80px] flex items-center justify-center bg-gray-100 text-gray-400">
                            <span className="text-xs">{urlStatus?.isExpired ? '链接已过期' : '加载失败'}</span>
                          </div>
                        ) : (
                          <img
                            src={url}
                            alt={fieldName + ' ' + (index + 1)}
                            className={getImageClass()}
                            onError={() => handleImageError(url)}
                          />
                        )}
                        {urlStatus && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className={'absolute top-1 right-1 p-0.5 rounded ' + (urlStatus.isExpired ? 'bg-red-500' : 'bg-yellow-500')}>
                                  <AlertTriangle className="h-3 w-3 text-white" />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{urlStatus.message || (urlStatus.expireTime ? formatExpireTime(urlStatus.expireTime) : '链接状态异常')}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        <div className={`absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
                          <Button
                            variant="secondary"
                            size="icon"
                            className="h-8 w-8"
                            onClick={(e) => { e.stopPropagation(); setPreviewIndex(index); }}
                            title="查看大图"
                          >
                            <ZoomIn className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="absolute bottom-1 left-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
                          {index + 1}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </ScrollArea>
        )}

        {/* URL Input - 展示类组件，始终禁用编辑 */}
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={'Image URLs (JSON array or line-separated)\ne.g. ["url1", "url2"] or\nurl1\nurl2'}
          className="text-xs flex-shrink-0 h-16 resize-none border rounded-md p-2 bg-gray-50 cursor-not-allowed"
          disabled
          readOnly
        />

        {imageUrls.length > 0 && (
          <div className="text-xs text-gray-500 text-right flex-shrink-0">
            共 {imageUrls.length} 张图片
          </div>
        )}
      </CardContent>

      {/* 全局预览模态框 */}
      {previewIndex !== null && previewIndex < imageUrls.length && imageUrls[previewIndex] && (
        <ImagePreviewModal
          images={imageUrls}
          currentIndex={previewIndex}
          onClose={() => setPreviewIndex(null)}
          onNavigate={setPreviewIndex}
        />
      )}
    </Card>
  );
}
