'use client';

import { ImagePreviewModal } from '@/components/shared/ImagePreviewModal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { type ImageValidationResult, validateAndNormalizeImage } from '@/lib/imageUtils';
import { type UrlExpirationResult, checkUrlExpiration, formatExpireTime } from '@/lib/urlExpiration';
import { AlertTriangle, FileWarning, Images, LayoutGrid, Rows, ZoomIn } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

interface ImageGalleryWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  layout?: 'horizontal' | 'vertical' | 'grid';
}

/**
 * 解析多图字符串，支持 Base64 格式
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
      .map((s) => s.trim())
      .filter((s) => s !== '' && (s.startsWith('http') || s.startsWith('/') || s.startsWith('data:image/')));
  }

  if (trimmed.includes(',') && !trimmed.startsWith('data:')) {
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '' && (s.startsWith('http') || s.startsWith('/') || s.startsWith('data:image/')));
  }

  // 单个图片（URL 或 Base64）
  if (trimmed.startsWith('http') || trimmed.startsWith('/') || trimmed.startsWith('data:image/')) {
    return [trimmed];
  }

  // 尝试作为纯 Base64 处理
  if (/^[A-Za-z0-9+/=]{100,}$/.test(trimmed)) {
    return [trimmed];
  }

  return [];
}

/**
 * 处理图片列表，验证并标准化每个图片
 */
interface ProcessedImage {
  originalUrl: string;
  normalizedSrc: string;
  validation: ImageValidationResult;
  expiration: UrlExpirationResult | null;
}

function processImageUrls(urls: string[]): ProcessedImage[] {
  return urls.map((url) => {
    const validation = validateAndNormalizeImage(url);
    const expiration = validation.isBase64 ? null : checkUrlExpiration(url);
    return {
      originalUrl: url,
      normalizedSrc: validation.normalizedSrc,
      validation,
      expiration,
    };
  });
}

interface ImageGalleryWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  layout?: 'horizontal' | 'vertical' | 'grid';
}

export function ImageGalleryWidget({ fieldName, value, onChange, layout = 'grid' }: ImageGalleryWidgetProps) {
  const [imageErrors, setImageErrors] = useState<Set<string>>(new Set());
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [currentLayout, setCurrentLayout] = useState<'horizontal' | 'vertical' | 'grid'>(layout);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const imageUrls = useMemo(() => parseImageUrls(value), [value]);

  // 处理图片列表（验证 + 过期检测）
  const processedImages = useMemo(() => processImageUrls(imageUrls), [imageUrls]);

  // 获取可预览的图片索引映射（原始索引 -> 预览索引）
  const previewableIndices = useMemo(() => {
    const indices: number[] = [];
    processedImages.forEach((img, idx) => {
      if (img.validation.isValid) {
        indices.push(idx);
      }
    });
    return indices;
  }, [processedImages]);

  // 获取可预览的图片 src 列表（用于预览模态框）
  const previewableSrcs = useMemo(
    () => previewableIndices.map((idx) => processedImages[idx].normalizedSrc),
    [previewableIndices, processedImages],
  );

  // 当图片列表变化时，检查并重置 previewIndex
  useEffect(() => {
    if (previewIndex !== null && previewIndex >= previewableSrcs.length) {
      setPreviewIndex(previewableSrcs.length > 0 ? previewableSrcs.length - 1 : null);
    }
    if (previewableSrcs.length === 0 && previewIndex !== null) {
      setPreviewIndex(null);
    }
  }, [previewableSrcs.length, previewIndex]);

  // 统计问题图片数量
  const expiredCount = processedImages.filter((img) => img.expiration?.isExpired).length;
  const warningCount = processedImages.filter((img) => img.expiration?.message && !img.expiration?.isExpired).length;
  const invalidCount = processedImages.filter((img) => !img.validation.isValid).length;

  const handleImageError = (url: string) => {
    setImageErrors((prev) => new Set(prev).add(url));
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
            {/* 无效图片警告（Base64 超限等） */}
            {invalidCount > 0 && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-1 text-red-500">
                      <FileWarning className="w-4 h-4" />
                      <span className="text-xs">{invalidCount}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{invalidCount} 张图片无法显示（可能超过大小限制）</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            {/* 过期/即将过期警告 */}
            {(expiredCount > 0 || warningCount > 0) && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div
                      className={'flex items-center gap-1 ' + (expiredCount > 0 ? 'text-red-500' : 'text-yellow-500')}
                    >
                      <AlertTriangle className="w-4 h-4" />
                      <span className="text-xs">{expiredCount > 0 ? expiredCount : warningCount}</span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>
                      {expiredCount > 0 ? expiredCount + ' 张图片链接已过期' : warningCount + ' 张图片链接即将过期'}
                    </p>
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
              {processedImages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400">
                  <div className="flex flex-col items-center gap-2">
                    <Images className="w-8 h-8" />
                    <span className="text-xs">No images</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-row gap-3 overflow-x-auto h-full items-stretch pb-2">
                  {processedImages.map((img, index) => {
                    const { validation, expiration, normalizedSrc, originalUrl } = img;
                    const isHovered = hoveredIndex === index;
                    const hasError = !validation.isValid || imageErrors.has(originalUrl);
                    const previewIdx = previewableIndices.indexOf(index);
                    const canPreview = validation.isValid && previewIdx !== -1;

                    return (
                      <div
                        key={originalUrl + '-' + index}
                        className={`flex-shrink-0 relative rounded-lg overflow-hidden border bg-white ${canPreview ? 'cursor-pointer' : ''} ${
                          !validation.isValid
                            ? 'border-red-300'
                            : expiration?.isExpired
                              ? 'border-red-300'
                              : 'border-gray-200'
                        }`}
                        onClick={() => canPreview && setPreviewIndex(previewIdx)}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      >
                        {hasError ? (
                          <div className="h-full min-w-[120px] flex flex-col items-center justify-center bg-gray-100 text-gray-400 p-2">
                            {!validation.isValid ? (
                              <>
                                <FileWarning className="w-6 h-6 text-red-400 mb-1" />
                                <span className="text-xs text-red-500 text-center">{validation.error}</span>
                              </>
                            ) : (
                              <span className="text-xs">{expiration?.isExpired ? '链接已过期' : '加载失败'}</span>
                            )}
                          </div>
                        ) : (
                          <img
                            src={normalizedSrc}
                            alt={fieldName + ' ' + (index + 1)}
                            className="h-full w-auto object-contain"
                            onError={() => handleImageError(originalUrl)}
                          />
                        )}
                        {/* 过期/即将过期警告角标 */}
                        {expiration && (expiration.isExpired || expiration.message) && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div
                                  className={
                                    'absolute top-1 right-1 p-0.5 rounded ' +
                                    (expiration.isExpired ? 'bg-red-500' : 'bg-yellow-500')
                                  }
                                >
                                  <AlertTriangle className="h-3 w-3 text-white" />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>
                                  {expiration.message ||
                                    (expiration.expireTime ? formatExpireTime(expiration.expireTime) : '链接状态异常')}
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {/* Hover 遮罩 */}
                        {canPreview && (
                          <div
                            className={`absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center ${isHovered ? 'opacity-100' : 'opacity-0'}`}
                          >
                            <Button
                              variant="secondary"
                              size="icon"
                              className="h-8 w-8"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewIndex(previewIdx);
                              }}
                              title="查看大图"
                            >
                              <ZoomIn className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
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
              {processedImages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-400 py-8">
                  <div className="flex flex-col items-center gap-2">
                    <Images className="w-8 h-8" />
                    <span className="text-xs">No images</span>
                  </div>
                </div>
              ) : (
                <div className={getContainerClass()}>
                  {processedImages.map((img, index) => {
                    const { validation, expiration, normalizedSrc, originalUrl } = img;
                    const isHovered = hoveredIndex === index;
                    const hasError = !validation.isValid || imageErrors.has(originalUrl);
                    const previewIdx = previewableIndices.indexOf(index);
                    const canPreview = validation.isValid && previewIdx !== -1;

                    return (
                      <div
                        key={originalUrl + '-' + index}
                        className={`relative rounded-lg overflow-hidden border bg-white ${canPreview ? 'cursor-pointer' : ''} ${
                          !validation.isValid
                            ? 'border-red-300'
                            : expiration?.isExpired
                              ? 'border-red-300'
                              : 'border-gray-200'
                        } ${getItemClass()}`}
                        onClick={() => canPreview && setPreviewIndex(previewIdx)}
                        onMouseEnter={() => setHoveredIndex(index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                      >
                        {hasError ? (
                          <div className="w-full h-full min-h-[80px] flex flex-col items-center justify-center bg-gray-100 text-gray-400 p-2">
                            {!validation.isValid ? (
                              <>
                                <FileWarning className="w-6 h-6 text-red-400 mb-1" />
                                <span className="text-xs text-red-500 text-center">{validation.error}</span>
                              </>
                            ) : (
                              <span className="text-xs">{expiration?.isExpired ? '链接已过期' : '加载失败'}</span>
                            )}
                          </div>
                        ) : (
                          <img
                            src={normalizedSrc}
                            alt={fieldName + ' ' + (index + 1)}
                            className={getImageClass()}
                            onError={() => handleImageError(originalUrl)}
                          />
                        )}
                        {/* 过期/即将过期警告角标 */}
                        {expiration && (expiration.isExpired || expiration.message) && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div
                                  className={
                                    'absolute top-1 right-1 p-0.5 rounded ' +
                                    (expiration.isExpired ? 'bg-red-500' : 'bg-yellow-500')
                                  }
                                >
                                  <AlertTriangle className="h-3 w-3 text-white" />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>
                                  {expiration.message ||
                                    (expiration.expireTime ? formatExpireTime(expiration.expireTime) : '链接状态异常')}
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {/* Hover 遮罩 */}
                        {canPreview && (
                          <div
                            className={`absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center ${isHovered ? 'opacity-100' : 'opacity-0'}`}
                          >
                            <Button
                              variant="secondary"
                              size="icon"
                              className="h-8 w-8"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewIndex(previewIdx);
                              }}
                              title="查看大图"
                            >
                              <ZoomIn className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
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

        {processedImages.length > 0 && (
          <div className="text-xs text-gray-500 text-right flex-shrink-0">
            共 {processedImages.length} 张图片{invalidCount > 0 ? `（${invalidCount} 张无法显示）` : ''}
          </div>
        )}
      </CardContent>

      {/* 全局预览模态框 */}
      {previewIndex !== null && previewIndex < previewableSrcs.length && previewableSrcs[previewIndex] && (
        <ImagePreviewModal
          images={previewableSrcs}
          currentIndex={previewIndex}
          onClose={() => setPreviewIndex(null)}
          onNavigate={setPreviewIndex}
        />
      )}
    </Card>
  );
}
