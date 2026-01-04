/**
 * 成员选择编辑器
 * 
 * 适用于: assignee 类型
 * 使用 Portal 渲染到 body，避免父容器 overflow 裁剪
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { RenderEditCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition, User } from '@/types';
import { useAppStore } from '@/lib/store';
import { useEditorBase } from './useEditorBase';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

interface AssigneeEditorProps extends RenderEditCellProps<DataRow> {
  field: FieldDefinition;
}

// 从名字生成首字母缩写
function getInitials(name: string): string {
  return name
    .split(' ')
    .map(part => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

// 根据名字生成一致的颜色
function getAvatarColor(name: string): string {
  const colors = [
    'bg-blue-500',
    'bg-green-500',
    'bg-purple-500',
    'bg-orange-500',
    'bg-pink-500',
    'bg-cyan-500',
  ];
  
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  
  return colors[Math.abs(hash) % colors.length];
}

export function AssigneeEditor({ row, column, onRowChange, onClose }: AssigneeEditorProps) {
  const placeholderRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [searchTerm, setSearchTerm] = useState('');
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const fieldId = column.key as string;
  
  // 使用统一的编辑器基类
  const { getLatestRow, recordOptimisticUpdate } = useEditorBase({
    rowId: row.id,
    fieldId,
    row,
  });
  
  // 从 store 获取项目成员
  const currentProject = useAppStore(state => state.currentProject);
  const members = currentProject?.members || [];
  
  // 过滤成员
  const filteredMembers = members.filter(member => {
    const name = member.userName || member.userEmail || '';
    return name.toLowerCase().includes(searchTerm.toLowerCase());
  });
  
  const rawValue = row[column.key];
  // 简化：直接使用 name 字符串，兼容旧对象格式
  const currentAssigneeName = typeof rawValue === 'object' && rawValue !== null
    ? String((rawValue as Record<string, unknown>).name || (rawValue as Record<string, unknown>).userName || '')
    : rawValue != null ? String(rawValue) : '';
  
  // 获取单元格位置
  useEffect(() => {
    if (placeholderRef.current) {
      const cell = placeholderRef.current.closest('.rdg-cell');
      if (cell) {
        const rect = cell.getBoundingClientRect();
        setPosition({
          top: rect.bottom + window.scrollY,
          left: rect.left + window.scrollX,
          width: Math.max(rect.width, 220),
        });
      }
    }
  }, []);
  
  useEffect(() => {
    if (position) {
      containerRef.current?.focus();
    }
  }, [position]);
  
  const handleSelect = (member: typeof members[0]) => {
    const name = member.userName || member.userEmail || '';
    recordOptimisticUpdate(name);
    onRowChange({
      ...getLatestRow(),
      [column.key]: name,
    }, true);
  };
  
  const handleClear = () => {
    recordOptimisticUpdate('');
    onRowChange({ ...getLatestRow(), [column.key]: '' }, true);
  };
  
  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setFocusedIndex(prev => Math.min(prev + 1, filteredMembers.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredMembers.length) {
          handleSelect(filteredMembers[focusedIndex]);
        }
        break;
      case 'Escape':
        onClose(false);
        break;
    }
  };
  
  const dropdownContent = position && (
    <div
      ref={containerRef}
      tabIndex={0}
      className="bg-white border border-gray-200 rounded-md shadow-xl min-w-[220px] max-h-[300px] overflow-hidden flex flex-col"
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
      {/* 搜索框 */}
      <div className="p-2 border-b">
        <input
          type="text"
          placeholder="搜索成员..."
          className="w-full px-2 py-1.5 text-sm border rounded outline-none focus:border-blue-500"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      
      {/* 清除选择 */}
      {rawValue != null && rawValue !== '' && (
        <button
          type="button"
          className="px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50 border-b"
          onClick={handleClear}
        >
          清除分配
        </button>
      )}
      
      {/* 成员列表 */}
      <div className="overflow-auto flex-1">
        {filteredMembers.map((member, index) => {
          const name = member.userName || member.userEmail || '未知用户';
          const initials = getInitials(name);
          const bgColor = getAvatarColor(name);
          const isSelected = name === currentAssigneeName;
          const isFocused = index === focusedIndex;
          
          return (
            <button
              key={member.userId}
              type="button"
              className={`
                w-full px-3 py-2 text-left flex items-center gap-2
                ${isFocused ? 'bg-gray-100' : 'hover:bg-gray-50'}
              `}
              onClick={() => handleSelect(member)}
            >
              <Avatar className="h-6 w-6">
                {member.avatar && <AvatarImage src={member.avatar} />}
                <AvatarFallback className={`${bgColor} text-white text-xs`}>
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm truncate">{name}</span>
              {isSelected && (
                <span className="ml-auto text-blue-500">{'✓'}</span>
              )}
            </button>
          );
        })}
        {filteredMembers.length === 0 && (
          <div className="px-3 py-4 text-sm text-gray-400 text-center">
            {searchTerm ? '未找到匹配的成员' : '暂无项目成员'}
          </div>
        )}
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
