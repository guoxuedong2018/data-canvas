'use client';

import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Video } from 'lucide-react';

interface VideoWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function VideoWidget({ fieldName, value, onChange }: VideoWidgetProps) {
  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-3">
        {/* Video Player */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-black flex items-center justify-center min-h-[120px]">
          {value ? (
            <video
              src={value}
              controls
              className="w-full h-full"
            >
              Your browser does not support the video tag.
            </video>
          ) : (
            <div className="text-gray-400 flex flex-col items-center gap-2">
              <Video className="w-8 h-8" />
              <span className="text-xs">No video</span>
            </div>
          )}
        </div>

        {/* URL Input - 展示类组件，始终禁用编辑 */}
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Video URL"
          className="text-xs bg-gray-50"
          disabled
          readOnly
        />
      </CardContent>
    </Card>
  );
}
