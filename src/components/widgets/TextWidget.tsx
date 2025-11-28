'use client';

import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface TextWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  isTextarea?: boolean;
}

export function TextWidget({ fieldName, value, onChange, isTextarea = true }: TextWidgetProps) {
  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col">
        {isTextarea ? (
          <Textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 resize-none"
            placeholder="Enter text..."
          />
        ) : (
          <Input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter text..."
          />
        )}
      </CardContent>
    </Card>
  );
}
