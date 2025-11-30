'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface ReadonlyTextWidgetProps {
  fieldName: string;
  value: string;
}

/**
 * 只读多行文本展示组件
 * 用于 text 类型字段在 Canvas 中的展示
 */
export function ReadonlyTextWidget({ fieldName, value }: ReadonlyTextWidgetProps) {
  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="text-sm font-medium text-gray-700">{fieldName}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 overflow-hidden">
        <div className="h-full overflow-y-auto">
          {value ? (
            <pre className="text-sm text-gray-900 whitespace-pre-wrap break-words leading-relaxed font-sans m-0">
              {value}
            </pre>
          ) : (
            <span className="text-gray-400 italic text-sm">暂无内容</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
