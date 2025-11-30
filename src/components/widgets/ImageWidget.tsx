'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Image as ImageIcon } from 'lucide-react';

interface ImageWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function ImageWidget({ fieldName, value, onChange }: ImageWidgetProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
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
              <span className="text-xs">No image</span>
            </div>
          )}
        </div>

        {/* URL Input */}
        <Input
          value={value}
          onChange={(e) => {
            setImageError(false);
            onChange(e.target.value);
          }}
          placeholder="Image URL"
          className="text-xs flex-shrink-0"
        />
      </CardContent>
    </Card>
  );
}
