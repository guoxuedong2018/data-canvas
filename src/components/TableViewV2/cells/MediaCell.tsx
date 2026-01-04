/**
 * 媒体单元格渲染器
 * 
 * 适用于: image, video, iframe 类型
 * 在表格中只显示文本/URL，完整渲染在 CanvasView 中
 */

import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { Image, Video, Frame } from 'lucide-react';

interface MediaCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
}

const ICONS = {
  image: Image,
  video: Video,
  iframe: Frame,
} as const;

export function MediaCell({ row, column, field }: MediaCellProps) {
  const value = row[column.key];
  
  if (value == null || value === '') {
    return (
      <div className="flex items-center h-full px-2">
        <span className="text-gray-300">-</span>
      </div>
    );
  }
  
  const url = String(value);
  const Icon = ICONS[field.type as keyof typeof ICONS] || Image;
  
  return (
    <div className="flex items-center h-full px-2 gap-2 overflow-hidden">
      <Icon className="w-4 h-4 text-gray-400 shrink-0" />
      <span className="truncate text-gray-600 text-sm">
        {url}
      </span>
    </div>
  );
}
