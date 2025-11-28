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
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-3">
        {/* Image Display */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-gray-50 flex items-center justify-center min-h-[120px]">
          {value && !imageError ? (
            <img
              src={value}
              alt={fieldName}
              className="w-full h-full object-contain"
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
          className="text-xs"
        />
      </CardContent>
    </Card>
  );
}
