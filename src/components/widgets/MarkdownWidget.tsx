'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Eye, Edit3 } from 'lucide-react';

interface MarkdownWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
}

export function MarkdownWidget({ fieldName, value, onChange }: MarkdownWidgetProps) {
  const [isEditing, setIsEditing] = useState(true);

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">{fieldName}</CardTitle>
          <div className="flex gap-1">
            <Button
              variant={isEditing ? 'default' : 'ghost'}
              size="sm"
              className="h-7 px-2"
              onClick={() => setIsEditing(true)}
            >
              <Edit3 className="w-3 h-3 mr-1" />
              Edit
            </Button>
            <Button
              variant={!isEditing ? 'default' : 'ghost'}
              size="sm"
              className="h-7 px-2"
              onClick={() => setIsEditing(false)}
            >
              <Eye className="w-3 h-3 mr-1" />
              Preview
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col overflow-hidden">
        {isEditing ? (
          <Textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 resize-none font-mono text-sm"
            placeholder="Enter markdown content..."
          />
        ) : (
          <div className="flex-1 overflow-auto prose prose-sm max-w-none p-3 bg-gray-50 rounded-md">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {value || '*No content*'}
            </ReactMarkdown>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
