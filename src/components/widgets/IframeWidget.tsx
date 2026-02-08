'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { 
  Monitor, 
  RefreshCw, 
  ExternalLink,
  Copy,
  Check
} from 'lucide-react';
import { notify } from '@/lib/notify';

interface IframeWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function IframeWidget({ fieldName, value, onChange }: IframeWidgetProps) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleRefresh = () => {
    setRefreshKey(prev => prev + 1);
  };

  const handleOpenExternal = () => {
    if (value) {
      window.open(value, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyLink = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notify.success('链接已复制，可在浏览器中使用设备模拟模式打开');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error('复制失败');
    }
  };

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium truncate flex-1">{fieldName}</CardTitle>
          
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* 复制链接 */}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              onClick={handleCopyLink}
              title="复制链接"
              disabled={!value}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-green-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>

            {/* 刷新按钮 */}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              onClick={handleRefresh}
              title="刷新"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>

            {/* 外部打开按钮 */}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              onClick={handleOpenExternal}
              title="在新窗口打开"
              disabled={!value}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="flex-1 flex flex-col gap-2 min-h-0 pb-3">
        {/* iFrame Display - 设置最小宽度确保内嵌页面布局正常 */}
        <div className="flex-1 rounded-lg border border-gray-200 overflow-auto bg-white min-h-[120px]">
          {value ? (
            <iframe
              key={refreshKey}
              src={value}
              className="h-full border-0"
              style={{ minWidth: '375px', width: '100%' }}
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
          className="text-xs bg-gray-50 flex-shrink-0"
          disabled
          readOnly
        />
      </CardContent>
    </Card>
  );
}

