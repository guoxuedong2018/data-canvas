/**
 * 文本单元格渲染器
 * 
 * 适用于: text, markdown, json 类型
 * 支持内容溢出时的悬浮提示
 */

import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { CellTooltip } from './CellTooltip';

interface TextCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
}

export function TextCell({ row, column, field }: TextCellProps) {
  const value = row[column.key];
  const displayValue = value != null ? String(value) : '';
  
  // 根据字段类型显示不同的样式
  const isJson = field.type === 'json';
  const isMarkdown = field.type === 'markdown';
  
  return (
    <CellTooltip content={displayValue}>
      <div className="flex items-center h-full px-2 overflow-hidden">
        <span 
          className={`
            truncate w-full
            ${isJson ? 'font-mono text-xs text-blue-600' : ''}
            ${isMarkdown ? 'text-gray-700' : ''}
          `}
        >
          {displayValue || <span className="text-gray-300">-</span>}
        </span>
      </div>
    </CellTooltip>
  );
}
