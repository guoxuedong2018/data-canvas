'use client';

import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Monitor } from 'lucide-react';

interface IframeWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function IframeWidget({ fieldName, value, onChange }: IframeWidgetProps) {
  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-3">
        {/* iFrame Display */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-white min-h-[120px]">
          {value ? (
            <iframe
              src={value}
              className="w-full h-full border-0"
              title={fieldName}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400">
              <div className="flex flex-col items-center gap-2">
                <Monitor className="w-8 h-8" />
                <span className="text-xs">No content</span>
              </div>
            </div>
          )}
        </div>

        {/* URL Input - 展示类组件，始终禁用编辑 */}
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Embed URL"
          className="text-xs bg-gray-50"
          disabled
          readOnly
        />
      </CardContent>
    </Card>
  );
}
