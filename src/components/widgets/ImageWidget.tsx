'use client';

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Image as ImageIcon, AlertTriangle } from 'lucide-react';
import { checkUrlExpiration, formatExpireTime, type UrlExpirationResult } from '@/lib/urlExpiration';

interface ImageWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function ImageWidget({ fieldName, value, onChange }: ImageWidgetProps) {
  const [imageError, setImageError] = useState(false);
  const [urlExpiration, setUrlExpiration] = useState<UrlExpirationResult | null>(null);

  // 检查 URL 过期状态
  useEffect(() => {
    if (value) {
      const result = checkUrlExpiration(value);
      setUrlExpiration(result);
    } else {
      setUrlExpiration(null);
    }
  }, [value]);

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
          {/* 过期警告图标 */}
          {urlExpiration && (urlExpiration.isExpired || urlExpiration.message) && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className={`flex items-center gap-1 ${urlExpiration.isExpired ? 'text-red-500' : 'text-yellow-500'}`}>
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{urlExpiration.message || (urlExpiration.expireTime ? formatExpireTime(urlExpiration.expireTime) : '链接状态异常')}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-2 min-h-0 overflow-hidden">
        {/* Image Display - 限制在容器内 */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-gray-50 flex items-center justify-center min-h-0">
          {value && !imageError ? (
            <img
              src={value}
              alt={fieldName}
              className="max-w-full max-h-full object-contain"
              onError={() => setImageError(true)}
            />
          ) : (
            <div className="text-gray-400 flex flex-col items-center gap-2">
              <ImageIcon className="w-8 h-8" />
              <span className="text-xs">{imageError && urlExpiration?.isExpired ? '链接已过期' : 'No image'}</span>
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
          placeholder="Image URL"
          className="text-xs flex-shrink-0 bg-gray-50"
          disabled
          readOnly
        />
      </CardContent>
    </Card>
  );
}
