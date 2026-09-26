'use client';

import { ImagePreviewModal } from '@/components/shared/ImagePreviewModal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { type ImageValidationResult, formatBytes, validateAndNormalizeImage } from '@/lib/imageUtils';
import { type UrlExpirationResult, checkUrlExpiration, formatExpireTime } from '@/lib/urlExpiration';
import { AlertTriangle, FileWarning, Image as ImageIcon, ZoomIn } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

interface ImageWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function ImageWidget({ fieldName, value, onChange }: ImageWidgetProps) {
  const [imageError, setImageError] = useState(false);
  const [urlExpiration, setUrlExpiration] = useState<UrlExpirationResult | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // 验证并标准化图片源（支持 Base64）
  const imageValidation: ImageValidationResult = useMemo(() => {
    return validateAndNormalizeImage(value);
  }, [value]);

  // 检查 URL 过期状态（仅对非 Base64 URL 检测）
  useEffect(() => {
    if (value && !imageValidation.isBase64) {
      const result = checkUrlExpiration(value);
      setUrlExpiration(result);
    } else {
      setUrlExpiration(null);
    }
  }, [value, imageValidation.isBase64]);

  // 重置加载错误状态
  useEffect(() => {
    setImageError(false);
  }, [value]);

  // 判断是否有警告或错误需要显示
  const hasWarning = urlExpiration?.isExpired || urlExpiration?.message || !imageValidation.isValid;
  const warningMessage = !imageValidation.isValid
    ? imageValidation.error
    : urlExpiration?.message ||
      (urlExpiration?.expireTime ? formatExpireTime(urlExpiration.expireTime) : '链接状态异常');
  const isError = !imageValidation.isValid || urlExpiration?.isExpired;

  // 可以预览的条件：有有效图片源且没有大小超限
  const canPreview = imageValidation.isValid && imageValidation.normalizedSrc && !imageError;

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
            {/* Base64 大小指示 */}
            {imageValidation.isBase64 && imageValidation.sizeBytes && imageValidation.isValid && (
              <span className="text-xs text-gray-400">({formatBytes(imageValidation.sizeBytes)})</span>
            )}
          </div>
          {/* 警告图标 */}
          {hasWarning && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className={`flex items-center gap-1 ${isError ? 'text-red-500' : 'text-yellow-500'}`}>
                    {!imageValidation.isValid ? (
                      <FileWarning className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{warningMessage}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-2 min-h-0 overflow-hidden">
        {/* Image Display - 支持点击放大 */}
        <div
          className={`flex-1 rounded-lg border overflow-hidden bg-gray-50 flex items-center justify-center min-h-0 relative ${
            isError ? 'border-red-300' : 'border-gray-200'
          } ${canPreview ? 'cursor-pointer' : ''}`}
          onClick={() => canPreview && setShowPreview(true)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {imageValidation.isValid && imageValidation.normalizedSrc && !imageError ? (
            <>
              <img
                src={imageValidation.normalizedSrc}
                alt={fieldName}
                className="max-w-full max-h-full object-contain"
                onError={() => setImageError(true)}
              />
              {/* Hover 遮罩和放大按钮 */}
              <div
                className={`absolute inset-0 bg-black/40 transition-opacity flex items-center justify-center ${
                  isHovered ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <div className="flex items-center gap-2 bg-white/90 rounded-full px-3 py-1.5">
                  <ZoomIn className="h-4 w-4 text-gray-700" />
                  <span className="text-xs text-gray-700">点击放大</span>
                </div>
              </div>
            </>
          ) : (
            <div className="text-gray-400 flex flex-col items-center gap-2 p-4 text-center">
              {!imageValidation.isValid ? (
                <>
                  <FileWarning className="w-8 h-8 text-red-400" />
                  <span className="text-xs text-red-500">{imageValidation.error}</span>
                </>
              ) : imageError && urlExpiration?.isExpired ? (
                <>
                  <AlertTriangle className="w-8 h-8 text-red-400" />
                  <span className="text-xs text-red-500">链接已过期</span>
                </>
              ) : imageError ? (
                <>
                  <ImageIcon className="w-8 h-8" />
                  <span className="text-xs">图片加载失败</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-8 h-8" />
                  <span className="text-xs">No image</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* URL Input - 展示类组件，始终禁用编辑 */}
        <Input
          value={value}
          onChange={(e) => {
            setImageError(false);
            onChange(e.target.value);
          }}
          placeholder="Image URL or Base64"
          className={`text-xs flex-shrink-0 bg-gray-50 ${!imageValidation.isValid ? 'border-red-300' : ''}`}
          disabled
          readOnly
        />
      </CardContent>

      {/* 图片预览模态框 */}
      {showPreview && imageValidation.normalizedSrc && (
        <ImagePreviewModal
          images={[imageValidation.normalizedSrc]}
          currentIndex={0}
          onClose={() => setShowPreview(false)}
          onNavigate={() => {}} // 单图无需切换
        />
      )}
    </Card>
  );
}
