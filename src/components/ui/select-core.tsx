'use client';

/**
 * 通用选择器组件
 * 
 * 抽象了单选、多选、人员选择的核心逻辑，
 * 供 TableView (Cell) 和 CanvasView (Widget) 复用
 */

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

// ============= 颜色配置 =============
// 注意：颜色顺序必须与历史版本保持一致，否则会导致已有数据显示颜色变化
// 原始顺序来自 TagsEditor.tsx / SelectEditor.tsx: blue → purple → green → orange → pink → cyan

export const OPTION_COLORS = [
  { bg: 'bg-blue-100', text: 'text-blue-700', selectedBg: 'bg-blue-500', hover: 'hover:bg-blue-50' },
  { bg: 'bg-purple-100', text: 'text-purple-700', selectedBg: 'bg-purple-500', hover: 'hover:bg-purple-50' },
  { bg: 'bg-green-100', text: 'text-green-700', selectedBg: 'bg-green-500', hover: 'hover:bg-green-50' },
  { bg: 'bg-orange-100', text: 'text-orange-700', selectedBg: 'bg-orange-500', hover: 'hover:bg-orange-50' },
  { bg: 'bg-pink-100', text: 'text-pink-700', selectedBg: 'bg-pink-500', hover: 'hover:bg-pink-50' },
  { bg: 'bg-cyan-100', text: 'text-cyan-700', selectedBg: 'bg-cyan-500', hover: 'hover:bg-cyan-50' },
  // 以下是扩展颜色（超过6个选项时使用）
  { bg: 'bg-red-100', text: 'text-red-700', selectedBg: 'bg-red-500', hover: 'hover:bg-red-50' },
  { bg: 'bg-yellow-100', text: 'text-yellow-700', selectedBg: 'bg-yellow-500', hover: 'hover:bg-yellow-50' },
];

// 默认颜色（用于未在 options 中的值，如历史遗留数据）
export const DEFAULT_OPTION_COLOR = { bg: 'bg-gray-100', text: 'text-gray-700', selectedBg: 'bg-gray-500', hover: 'hover:bg-gray-50' };

// 特殊值颜色映射（常见的状态/优先级值）
export const SPECIAL_COLORS: Record<string, { bg: string; text: string }> = {
  'High': { bg: 'bg-red-100', text: 'text-red-700' },
  'Medium': { bg: 'bg-yellow-100', text: 'text-yellow-700' },
  'Low': { bg: 'bg-green-100', text: 'text-green-700' },
  'Todo': { bg: 'bg-gray-100', text: 'text-gray-700' },
  'In Progress': { bg: 'bg-blue-100', text: 'text-blue-700' },
  'Done': { bg: 'bg-green-100', text: 'text-green-700' },
  'Blocked': { bg: 'bg-red-100', text: 'text-red-700' },
};

/**
 * 获取选项颜色
 * @param value 选项值
 * @param index 选项在列表中的索引，-1 表示不在列表中（历史遗留数据）
 * @returns 颜色配置对象
 */
export function getOptionColor(value: string, index: number = 0): { bg: string; text: string; selectedBg?: string; hover?: string } {
  // 1. 优先检查特殊值映射
  if (SPECIAL_COLORS[value]) {
    return SPECIAL_COLORS[value];
  }
  // 2. 如果索引为 -1（值不在当前选项列表中），返回默认灰色
  //    这处理了历史遗留数据的情况（选项被删除但数据仍存在）
  if (index < 0) {
    return DEFAULT_OPTION_COLOR;
  }
  // 3. 按索引循环使用颜色
  return OPTION_COLORS[index % OPTION_COLORS.length];
}

// ============= 工具函数 =============

/** 解析多选值为数组 */
export function parseMultiSelectValue(val: unknown): string[] {
  if (Array.isArray(val)) {
    // 数组直接处理，过滤空值
    return val.map(v => String(v ?? '').trim()).filter(Boolean);
  } else if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        // JSON 数组，过滤空值
        return parsed.map(v => String(v ?? '').trim()).filter(Boolean);
      }
      // JSON 解析成功但不是数组（可能是字符串、数字等），作为单个值处理
      if (parsed != null && parsed !== '') {
        const strVal = String(parsed).trim();
        return strVal ? [strVal] : [];
      }
    } catch {
      // 非 JSON，按逗号分隔处理
    }
    // 逗号分隔格式，过滤空值
    return val.split(',').map(s => s.trim()).filter(Boolean);
  } else if (val != null && val !== '') {
    // 其他非空值转字符串
    const strVal = String(val).trim();
    return strVal ? [strVal] : [];
  }
  return [];
}

/** 序列化多选值 */
export function serializeMultiSelectValue(values: string[]): string {
  return JSON.stringify(values);
}

// ============= 通用下拉组件 =============

interface BaseSelectDropdownProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
  minWidth?: number;
}

/** 通用下拉容器（Portal 渲染到 body） */
export function SelectDropdown({ 
  open, 
  onOpenChange, 
  triggerRef, 
  children,
  minWidth = 200 
}: BaseSelectDropdownProps) {
  const [position, setPosition] = React.useState({ top: 0, left: 0, width: 0 });
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  // 更新位置
  React.useEffect(() => {
    if (open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
        width: rect.width,
      });
    }
  }, [open, triggerRef]);

  // 点击外部关闭
  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current && !triggerRef.current.contains(target) &&
        dropdownRef.current && !dropdownRef.current.contains(target)
      ) {
        onOpenChange(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, onOpenChange, triggerRef]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={dropdownRef}
      className="fixed z-[99999] bg-white dark:bg-gray-950 border rounded-md shadow-lg"
      style={{
        top: position.top,
        left: position.left,
        width: Math.max(position.width, minWidth),
      }}
    >
      {children}
    </div>,
    document.body
  );
}

// ============= 单选下拉组件 =============

export interface SingleSelectOption {
  label: string;
  value: string;
}

export interface SingleSelectDropdownProps {
  options: SingleSelectOption[];
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  searchPlaceholder?: string;
  emptyText?: string;
  allowClear?: boolean;
}

export function SingleSelectDropdown({
  options,
  value,
  onChange,
  open,
  onOpenChange,
  triggerRef,
  searchPlaceholder = '搜索...',
  emptyText = '无匹配项',
  allowClear = true,
}: SingleSelectDropdownProps) {
  const [search, setSearch] = React.useState('');

  // 关闭时清空搜索
  React.useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

  const filteredOptions = React.useMemo(() => {
    if (!search) return options;
    return options.filter(opt =>
      opt.label.toLowerCase().includes(search.toLowerCase())
    );
  }, [options, search]);

  const handleSelect = (selectedValue: string) => {
    onChange(selectedValue);
    onOpenChange(false);
  };

  const handleClear = () => {
    onChange('');
    onOpenChange(false);
  };

  return (
    <SelectDropdown open={open} onOpenChange={onOpenChange} triggerRef={triggerRef}>
      <div className="p-2 border-b">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm pl-8"
            autoFocus
          />
        </div>
      </div>
      <div className="max-h-[280px] overflow-auto p-1">
        {/* 清除选项 */}
        {allowClear && value && (
          <div
            onClick={handleClear}
            className="flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
          >
            <X className="h-4 w-4" />
            <span>清除选择</span>
          </div>
        )}
        
        {filteredOptions.length === 0 ? (
          <div className="text-center py-4 text-sm text-gray-400">
            {emptyText}
          </div>
        ) : (
          filteredOptions.map((option) => {
            const optionIndex = options.findIndex(o => o.value === option.value);
            const isSelected = option.value === value;
            const colorSet = getOptionColor(option.label, optionIndex);

            return (
              <div
                key={option.value}
                onClick={() => handleSelect(option.value)}
                className={cn(
                  'flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded',
                  isSelected ? 'bg-primary/10' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                )}
              >
                <Badge
                  variant="secondary"
                  className={cn(colorSet.bg, colorSet.text, 'border-0 font-medium')}
                >
                  {option.label}
                </Badge>
                {isSelected && <Check className="h-4 w-4 text-primary ml-auto" />}
              </div>
            );
          })
        )}
      </div>
    </SelectDropdown>
  );
}

// ============= 多选下拉组件 =============

export interface MultiSelectDropdownProps {
  options: SingleSelectOption[];
  values: string[];
  onChange: (values: string[]) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  searchPlaceholder?: string;
  emptyText?: string;
}

export function MultiSelectDropdown({
  options,
  values,
  onChange,
  open,
  onOpenChange,
  triggerRef,
  searchPlaceholder = '搜索...',
  emptyText = '无匹配项',
}: MultiSelectDropdownProps) {
  const [search, setSearch] = React.useState('');

  // 关闭时清空搜索
  React.useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

  const filteredOptions = React.useMemo(() => {
    if (!search) return options;
    return options.filter(opt =>
      opt.label.toLowerCase().includes(search.toLowerCase())
    );
  }, [options, search]);

  const handleToggle = (toggleValue: string) => {
    const newValues = values.includes(toggleValue)
      ? values.filter(v => v !== toggleValue)
      : [...values, toggleValue];
    onChange(newValues);
  };

  const handleClearAll = () => {
    onChange([]);
    onOpenChange(false);
  };

  return (
    <SelectDropdown open={open} onOpenChange={onOpenChange} triggerRef={triggerRef}>
      <div className="p-2 border-b">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm pl-8"
            autoFocus
          />
        </div>
      </div>
      <div className="max-h-[280px] overflow-auto p-1">
        {/* 清除全部 */}
        {values.length > 0 && (
          <div
            onClick={handleClearAll}
            className="flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
          >
            <X className="h-4 w-4" />
            <span>清除全部 ({values.length})</span>
          </div>
        )}
        
        {filteredOptions.length === 0 ? (
          <div className="text-center py-4 text-sm text-gray-400">
            {emptyText}
          </div>
        ) : (
          filteredOptions.map((option) => {
            const optionIndex = options.findIndex(o => o.value === option.value);
            const isSelected = values.includes(option.value);
            const colorSet = getOptionColor(option.label, optionIndex);

            return (
              <div
                key={option.value}
                onClick={() => handleToggle(option.value)}
                className={cn(
                  'flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded',
                  isSelected ? 'bg-primary/10' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                )}
              >
                <div className={cn(
                  'flex h-4 w-4 items-center justify-center rounded-sm border',
                  isSelected ? 'bg-primary border-primary text-primary-foreground' : 'border-gray-300'
                )}>
                  {isSelected && <Check className="h-3 w-3" />}
                </div>
                <Badge
                  variant="secondary"
                  className={cn(colorSet.bg, colorSet.text, 'border-0 font-medium')}
                >
                  {option.label}
                </Badge>
              </div>
            );
          })
        )}
      </div>
    </SelectDropdown>
  );
}

// ============= 人员选择下拉组件 =============

export interface AssigneeOption {
  userId: string;
  name: string;
  email?: string;
  avatar?: string;
}

export interface AssigneeSelectDropdownProps {
  options: AssigneeOption[];
  value: string; // 用户名 (name)，与 AssigneeCell 保持一致
  onChange: (name: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  searchPlaceholder?: string;
  emptyText?: string;
  noMembersText?: string;
}

export function AssigneeSelectDropdown({
  options,
  value,
  onChange,
  open,
  onOpenChange,
  triggerRef,
  searchPlaceholder = '搜索成员...',
  emptyText = '没有匹配的成员',
  noMembersText = '项目暂无成员',
}: AssigneeSelectDropdownProps) {
  const [search, setSearch] = React.useState('');

  // 关闭时清空搜索
  React.useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

  const filteredOptions = React.useMemo(() => {
    if (!search) return options;
    return options.filter(option => {
      const base = `${option.name || ''} ${option.email || ''}`.toLowerCase();
      return base.includes(search.toLowerCase());
    });
  }, [options, search]);

  const handleSelect = (name: string | null) => {
    onChange(name || '');
    onOpenChange(false);
  };

  return (
    <SelectDropdown open={open} onOpenChange={onOpenChange} triggerRef={triggerRef} minWidth={240}>
      <div className="p-2 border-b">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-sm pl-8"
            autoFocus
          />
        </div>
      </div>
      <div className="max-h-[280px] overflow-auto p-1">
        {/* 未分配选项 */}
        <div
          onClick={() => handleSelect(null)}
          className={cn(
            'flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded',
            !value ? 'bg-primary/10' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <Avatar className="h-6 w-6">
            <AvatarFallback className="bg-gray-200 text-gray-500 text-xs">—</AvatarFallback>
          </Avatar>
          <span className="text-gray-600">未分配</span>
          {!value && <Check className="h-4 w-4 text-primary ml-auto" />}
        </div>

        {/* 成员列表 */}
        {options.length === 0 ? (
          <div className="text-center py-4 text-sm text-gray-400">
            {noMembersText}
          </div>
        ) : filteredOptions.length === 0 ? (
          <div className="text-center py-4 text-sm text-gray-400">
            {emptyText}
          </div>
        ) : (
          filteredOptions.map(option => {
            // 使用用户名匹配，与 AssigneeCell 保持一致
            const isActive = option.name === value;
            return (
              <div
                key={option.userId}
                onClick={() => handleSelect(option.name)}
                className={cn(
                  'flex items-center gap-2 px-2 py-2 text-sm cursor-pointer rounded',
                  isActive ? 'bg-primary/10' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                )}
              >
                <Avatar className="h-6 w-6">
                  {option.avatar ? (
                    <AvatarImage src={option.avatar} alt={option.name} />
                  ) : (
                    <AvatarFallback className="text-[10px] bg-blue-100 text-blue-600">
                      {(option.name?.slice(0, 1) || '?').toUpperCase()}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="truncate">{option.name}</p>
                  {option.email && (
                    <p className="text-xs text-gray-500 truncate">{option.email}</p>
                  )}
                </div>
                {isActive && <Check className="h-4 w-4 text-primary flex-shrink-0" />}
              </div>
            );
          })
        )}
      </div>
    </SelectDropdown>
  );
}

// ============= 显示组件（用于展示已选值） =============

/** 单选值展示 */
export function SingleSelectDisplay({ 
  value, 
  options, 
  placeholder = '选择...' 
}: { 
  value: string; 
  options: string[];
  placeholder?: string;
}) {
  if (!value) {
    return <span className="text-gray-400">{placeholder}</span>;
  }
  
  const index = options.indexOf(value);
  // 传入原始 index，getOptionColor 会处理 -1 的情况（历史遗留数据）
  const colorSet = getOptionColor(value, index);
  
  return (
    <Badge variant="secondary" className={cn(colorSet.bg, colorSet.text, 'border-0 font-medium')}>
      {value}
    </Badge>
  );
}

/** 多选值展示 */
export function MultiSelectDisplay({ 
  values, 
  options,
  maxDisplay = 3,
  placeholder = '选择...'
}: { 
  values: string[]; 
  options: string[];
  maxDisplay?: number;
  placeholder?: string;
}) {
  if (values.length === 0) {
    return <span className="text-gray-400">{placeholder}</span>;
  }
  
  const displayValues = values.slice(0, maxDisplay);
  const remaining = values.length - maxDisplay;
  
  return (
    <div className="flex flex-wrap gap-1 items-center">
      {displayValues.map(val => {
        const index = options.indexOf(val);
        // 传入原始 index，getOptionColor 会处理 -1 的情况（历史遗留数据）
        const colorSet = getOptionColor(val, index);
        return (
          <Badge 
            key={val} 
            variant="secondary" 
            className={cn(colorSet.bg, colorSet.text, 'border-0 font-medium text-xs')}
          >
            {val}
          </Badge>
        );
      })}
      {remaining > 0 && (
        <span className="text-xs text-gray-500">+{remaining}</span>
      )}
    </div>
  );
}

/** 人员选择值展示 */
export function AssigneeDisplay({ 
  value,
  options,
  placeholder = '未分配'
}: { 
  value: string; // 用户名 (name)
  options: AssigneeOption[];
  placeholder?: string;
}) {
  // 无值时显示占位符
  if (!value) {
    return <span className="text-gray-400">{placeholder}</span>;
  }
  
  // 使用用户名匹配，与 AssigneeCell 保持一致
  const selectedUser = options.find(opt => opt.name === value);
  
  // 即使找不到用户（可能是历史数据），也直接显示 value
  const displayName = selectedUser?.name || value;
  const avatar = selectedUser?.avatar;
  
  return (
    <div className="flex items-center gap-2">
      <Avatar className="h-5 w-5">
        {avatar ? (
          <AvatarImage src={avatar} alt={displayName} />
        ) : (
          <AvatarFallback className="text-[10px] bg-blue-100 text-blue-600">
            {(displayName?.slice(0, 1) || '?').toUpperCase()}
          </AvatarFallback>
        )}
      </Avatar>
      <span className="truncate text-sm">{displayName}</span>
    </div>
  );
}
