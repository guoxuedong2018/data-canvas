/**
 * URL 单元格渲染器
 * 
 * 适用于: url 类型
 * 支持两种格式:
 * 1. 纯字符串 URL
 * 2. JSON 对象 { text: string, url: string }（显示文本与链接不同时）
 */

import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { ExternalLink } from 'lucide-react';
import { CellTooltip } from './CellTooltip';

interface UrlCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
}

/**
 * 解析链接值，支持纯 URL 和 { text, url } 格式
 */
function parseLinkValue(value: string): { text: string; url: string } {
  if (!value) {
    return { text: '', url: '' };
  }

  // 尝试解析 JSON 格式 { text, url }
  if (value.startsWith('{') && value.endsWith('}')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed.text === 'string' && typeof parsed.url === 'string') {
        return { text: parsed.text, url: parsed.url };
      }
    } catch {
      // JSON 解析失败，当作普通字符串处理
    }
  }

  // 普通字符串 URL
  return { text: value, url: value };
}

export function UrlCell({ row, column }: UrlCellProps) {
  const value = row[column.key];
  
  if (value == null || value === '') {
    return (
      <div className="flex items-center h-full px-2">
        <span className="text-gray-300">-</span>
      </div>
    );
  }
  
  const rawValue = String(value);
  const { text, url } = parseLinkValue(rawValue);
  
  // 显示文本：如果有自定义文本则显示，否则显示 URL
  const displayText = text || url;
  
  // 悬浮提示：显示完整的文本和 URL
  const tooltipContent = text && text !== url 
    ? `${text}\n${url}` 
    : url;
  
  // 验证是否是有效 URL
  let isValidUrl = false;
  try {
    new URL(url);
    isValidUrl = true;
  } catch {
    isValidUrl = false;
  }
  
  return (
    <CellTooltip content={tooltipContent}>
      <div className="flex items-center h-full px-2 gap-1 overflow-hidden">
        <span className="truncate text-blue-600 text-sm">
          {displayText}
        </span>
        {isValidUrl && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 text-gray-400 hover:text-blue-600"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </CellTooltip>
  );
}
