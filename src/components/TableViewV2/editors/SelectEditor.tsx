/**
 * 单选编辑器
 * 
 * 适用于: single-select 类型
 * 使用 Portal 渲染到 body，避免父容器 overflow 裁剪
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { RenderEditCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { useEditorBase } from './useEditorBase';
import { getOptionColor } from '@/components/ui/select-core';

interface SelectEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  options: string[];
}

export function SelectEditor({ row, column, onRowChange, onClose, options }: SelectEditorProps) {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [searchTerm, setSearchTerm] = useState('');
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const rawValue = row[column.key];
  const currentValue = rawValue != null ? String(rawValue) : '';
  
  // 过滤选项
  const filteredOptions = options.filter(option =>
    option.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const fieldId = column.key as string;
  
  // 使用统一的编辑器基类
  const { getLatestRow, recordOptimisticUpdate } = useEditorBase({
    rowId: row.id,
    fieldId,
    row,
  });
  
  // 获取单元格位置
  useEffect(() => {
    if (placeholderRef.current) {
      const cell = placeholderRef.current.closest('.rdg-cell');
      if (cell) {
        const rect = cell.getBoundingClientRect();
        setPosition({
          top: rect.bottom + window.scrollY,
          left: rect.left + window.scrollX,
          width: Math.max(rect.width, 180),
        });
      }
    }
  }, []);
  
  useEffect(() => {
    if (position) {
      containerRef.current?.focus();
    }
  }, [position]);
  
  const handleSelect = (value: string) => {
    recordOptimisticUpdate(value);
    onRowChange({ ...getLatestRow(), [column.key]: value }, true);
  };
  
  const handleClear = () => {
    recordOptimisticUpdate('');
    onRowChange({ ...getLatestRow(), [column.key]: '' }, true);
  };
  
  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setFocusedIndex(prev => Math.min(prev + 1, filteredOptions.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredOptions.length) {
          handleSelect(filteredOptions[focusedIndex]);
        }
        break;
      case 'Escape':
        onClose(false);
        break;
      case 'Backspace':
        // 仅在搜索框为空时清除选择
        if (!searchTerm && currentValue) {
          handleClear();
        }
        break;
    }
  };
  
  const dropdownContent = position && (
    <div
      ref={containerRef}
      tabIndex={0}
      className="bg-white border border-gray-200 rounded-md shadow-xl max-h-[240px] overflow-auto"
      style={{ 
        position: 'fixed',
        top: position.top,
        left: position.left,
        minWidth: position.width,
        maxWidth: 320,
        zIndex: 2147483647,
      }}
      onKeyDown={handleKeyDown}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node)) {
          // 使用 queueMicrotask 延迟调用，避免 react-data-grid 的 flushSync 在 React 渲染周期内被调用
          queueMicrotask(() => onClose(true));
        }
      }}
    >
      {/* 搜索框 */}
      <div className="p-2 border-b">
        <input
          type="text"
          placeholder="搜索选项..."
          className="w-full px-2 py-1.5 text-sm border rounded outline-none focus:border-blue-500"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setFocusedIndex(-1);
          }}
          onClick={(e) => e.stopPropagation()}
          autoFocus
        />
      </div>
      {currentValue && (
        <button
          type="button"
          className="w-full px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50 border-b"
          onClick={handleClear}
        >
          清除选择
        </button>
      )}
      {filteredOptions.map((option) => {
        const originalIndex = options.indexOf(option);
        const color = getOptionColor(option, originalIndex);
        const isSelected = option === currentValue;
        const isFocused = filteredOptions.indexOf(option) === focusedIndex;
        
        return (
          <button
            key={option}
            type="button"
            className={`
              w-full px-3 py-2 text-left text-sm flex items-center gap-2
              ${isFocused ? 'bg-gray-100' : ''}
              ${color.hover || 'hover:bg-gray-50'}
            `}
            onClick={() => handleSelect(option)}
          >
            <span className={`px-2 py-0.5 rounded text-xs ${color.bg} ${color.text}`}>
              {option}
            </span>
            {isSelected && (
              <span className="ml-auto text-blue-500">{'✓'}</span>
            )}
          </button>
        );
      })}
      {filteredOptions.length === 0 && (
        <div className="px-3 py-2 text-sm text-gray-400">
          {options.length === 0 ? '暂无选项' : '没有匹配的选项'}
        </div>
      )}
    </div>
  );
  
  return (
    <>
      <div ref={placeholderRef} className="w-full h-full" />
      {typeof document !== 'undefined' && createPortal(dropdownContent, document.body)}
    </>
  );
}
