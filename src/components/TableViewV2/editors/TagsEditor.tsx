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

interface TagsEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
  options: string[];
}

// 标签颜色
const TAG_COLORS = [
  { bg: 'bg-blue-100', text: 'text-blue-700' },
  { bg: 'bg-purple-100', text: 'text-purple-700' },
  { bg: 'bg-green-100', text: 'text-green-700' },
  { bg: 'bg-orange-100', text: 'text-orange-700' },
  { bg: 'bg-pink-100', text: 'text-pink-700' },
  { bg: 'bg-cyan-100', text: 'text-cyan-700' },
];

// 默认颜色（用于未在 options 中的标签）
const DEFAULT_TAG_COLOR = { bg: 'bg-gray-100', text: 'text-gray-700' };

/**
 * 获取标签颜色（安全版本）
 */
function getTagColor(tag: string, options: string[]): { bg: string; text: string } {
  const index = options.indexOf(tag);
  if (index === -1) return DEFAULT_TAG_COLOR;
  return TAG_COLORS[index % TAG_COLORS.length];
}

export function TagsEditor({ row, column, onRowChange, onClose, options }: TagsEditorProps) {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const fieldId = column.key as string;
  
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
        setFocusedIndex(prev => Math.min(prev + 1, options.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < options.length) {
          toggleTag(options[focusedIndex]);
        }
        break;
      case ' ':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < options.length) {
          toggleTag(options[focusedIndex]);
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
        {options.map((option, index) => {
          const isSelected = selectedTags.includes(option);
          const isFocused = index === focusedIndex;
          const color = TAG_COLORS[index % TAG_COLORS.length];
          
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
        {options.length === 0 && (
          <div className="px-3 py-2 text-sm text-gray-400">
            暂无选项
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
