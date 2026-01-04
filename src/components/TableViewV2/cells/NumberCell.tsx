/**
 * 数字单元格渲染器
 * 
 * 适用于: number 类型
 */

import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';

interface NumberCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
}

export function NumberCell({ row, column }: NumberCellProps) {
  const value = row[column.key];
  
  if (value == null || value === '') {
    return (
      <div className="flex items-center justify-end h-full px-2">
        <span className="text-gray-300">-</span>
      </div>
    );
  }
  
  // 尝试格式化数字
  let displayValue: string;
  const numValue = Number(value);
  
  if (isNaN(numValue)) {
    displayValue = String(value);
  } else {
    // 保留最多 2 位小数，去掉尾部的 0
    displayValue = numValue.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  
  return (
    <div className="flex items-center justify-end h-full px-2">
      <span className="font-mono text-sm tabular-nums">
        {displayValue}
      </span>
    </div>
  );
}
