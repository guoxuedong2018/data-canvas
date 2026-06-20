'use client';

import { useState } from 'react';
import { RefreshCw, FileCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WidgetCard, WidgetContent, WidgetHeader } from '@/components/ui/WidgetPrimitives';

interface HtmlWidgetProps {
  fieldName: string;
  value: string;        // HTML 源码
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function HtmlWidget({ fieldName, value }: HtmlWidgetProps) {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <WidgetCard>
      <WidgetHeader
        fieldName={fieldName}
        toolbar={
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={() => setRefreshKey(k => k + 1)}
            title="刷新"
            disabled={!value}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        }
      />
      <WidgetContent className="flex flex-col">
        <div className="flex-1 rounded-lg border border-gray-200 overflow-hidden bg-white">
          {value ? (
            <iframe
              key={refreshKey}
              srcDoc={value}
              sandbox="allow-scripts allow-forms allow-pointer-lock"
              className="w-full h-full border-0"
              title={fieldName}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400">
              <div className="flex flex-col items-center gap-2">
                <FileCode className="w-8 h-8" />
                <span className="text-xs">暂无 HTML 内容</span>
              </div>
            </div>
          )}
        </div>
      </WidgetContent>
    </WidgetCard>
  );
}
