/**
 * 多选标签编辑器
 * 
 * 适用于: multi-select 类型
 * 使用 Portal 渲染到 body，避免父容器 overflow 裁剪
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { RenderEditCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { useEditorBase } from './useEditorBase';
import { Check } from 'lucide-react';
import { getOptionColor } from '@/components/ui/select-core';

interface TagsEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  options: string[];
}

// 使用统一的颜色配置 (从 select-core 导入)
// 保留本地 getTagColor 函数作为适配器，保持接口兼容
function getTagColor(tag: string, options: string[]): { bg: string; text: string } {
  const index = options.indexOf(tag);
  return getOptionColor(tag, index);
}

export function TagsEditor({ row, column, onRowChange, onClose, options }: TagsEditorProps) {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [searchTerm, setSearchTerm] = useState('');
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const fieldId = column.key as string;
  
  // 过滤选项
  const filteredOptions = options.filter(option =>
    option.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
  // 使用统一的编辑器基类
  const { getLatestRow, recordOptimisticUpdate } = useEditorBase({
    rowId: row.id,
    fieldId,
    row,
  });
  
  // 使用本地状态管理选中的标签，避免依赖 row 导致闭包问题
  const parseValue = (val: unknown): string[] => {
    if (Array.isArray(val)) return val.map(String);
    if (typeof val === 'string' && val) return val.split(',').map(s => s.trim()).filter(Boolean);
    return [];
  };
  
  const [selectedTags, setSelectedTags] = useState<string[]>(() => parseValue(row[column.key]));
  
  // 获取单元格位置
  useEffect(() => {
    if (placeholderRef.current) {
      const cell = placeholderRef.current.closest('.rdg-cell');
      if (cell) {
        const rect = cell.getBoundingClientRect();
        setPosition({
          top: rect.bottom + window.scrollY,
          left: rect.left + window.scrollX,
          width: Math.max(rect.width, 200),
        });
      }
    }
  }, []);
  
  useEffect(() => {
    if (position) {
      containerRef.current?.focus();
    }
  }, [position]);
  
  // 保存 onRowChange 引用，避免依赖数组问题
  const onRowChangeRef = useRef(onRowChange);
  onRowChangeRef.current = onRowChange;
  
  const toggleTag = useCallback((tag: string) => {
    setSelectedTags(prevTags => {
      const newTags = prevTags.includes(tag)
        ? prevTags.filter(t => t !== tag)
        : [...prevTags, tag];
      
      const newValue = newTags.join(', ');
      recordOptimisticUpdate(newValue);
      
      // 使用 setTimeout 将状态更新移到下一个事件循环
      setTimeout(() => {
        const latestRow = getLatestRow();
        onRowChangeRef.current({ ...latestRow, [column.key]: newValue });
      }, 0);
      
      return newTags;
    });
  }, [column.key, recordOptimisticUpdate, getLatestRow]);
  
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
          toggleTag(filteredOptions[focusedIndex]);
        }
        break;
      case ' ':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredOptions.length) {
          toggleTag(filteredOptions[focusedIndex]);
        }
        break;
      case 'Escape':
        onClose(true);
        break;
    }
  };
  
  const dropdownContent = position && (
    <div
      ref={containerRef}
      tabIndex={0}
      className="bg-white border border-gray-200 rounded-md shadow-xl max-h-[280px] overflow-auto"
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
      
      {/* 已选标签预览 */}
      {selectedTags.length > 0 && (
        <div className="px-3 py-2 border-b bg-gray-50 flex flex-wrap gap-1">
          {selectedTags.map((tag) => {
            const color = getTagColor(tag, options);
            return (
              <span
                key={tag}
                className={`px-2 py-0.5 rounded text-xs ${color.bg} ${color.text}`}
              >
                {tag}
              </span>
            );
          })}
        </div>
      )}
      
      {/* 选项列表 */}
      <div className="py-1">
        {filteredOptions.map((option) => {
          const isSelected = selectedTags.includes(option);
          const originalIndex = options.indexOf(option);
          const isFocused = filteredOptions.indexOf(option) === focusedIndex;
          const color = getOptionColor(option, originalIndex);
          
          return (
            <button
              key={option}
              type="button"
              className={`
                w-full px-3 py-2 text-left text-sm flex items-center gap-2
                ${isFocused ? 'bg-gray-100' : 'hover:bg-gray-50'}
              `}
              onClick={() => toggleTag(option)}
            >
              <div className={`
                w-4 h-4 rounded border flex items-center justify-center
                ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-gray-300'}
              `}>
                {isSelected && <Check className="w-3 h-3 text-white" />}
              </div>
              <span className={`px-2 py-0.5 rounded text-xs ${color.bg} ${color.text}`}>
                {option}
              </span>
            </button>
          );
        })}
        {filteredOptions.length === 0 && (
          <div className="px-3 py-2 text-sm text-gray-400">
            {options.length === 0 ? '暂无选项' : '没有匹配的选项'}
          </div>
        )}
      </div>
      
      {/* 完成按钮 */}
      <div className="px-3 py-2 border-t">
        <button
          type="button"
          className="w-full px-3 py-1.5 bg-blue-500 text-white text-sm rounded hover:bg-blue-600"
          onClick={() => onClose(true)}
        >
          完成
        </button>
      </div>
    </div>
  );
  
  return (
    <>
      <div ref={placeholderRef} className="w-full h-full" />
      {typeof document !== 'undefined' && createPortal(dropdownContent, document.body)}
    </>
  );
}
