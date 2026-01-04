/**
 * 单选单元格渲染器
 * 
 * 适用于: single-select 类型
 * 使用 Popover 展示选项列表
 */

import { useState, useMemo, useEffect, useCallback } from 'react';
import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChevronDown, Check, X } from 'lucide-react';
import { optimisticUpdateManager } from '@/lib/optimisticUpdateManager';
import { useAppStore } from '@/lib/store';

interface SelectCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
  onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
}

// 选项颜色映射
const OPTION_COLORS: Record<string, { bg: string; text: string }> = {
  'High': { bg: 'bg-red-100', text: 'text-red-700' },
  'Medium': { bg: 'bg-yellow-100', text: 'text-yellow-700' },
  'Low': { bg: 'bg-green-100', text: 'text-green-700' },
  'Todo': { bg: 'bg-gray-100', text: 'text-gray-700' },
  'In Progress': { bg: 'bg-blue-100', text: 'text-blue-700' },
  'Done': { bg: 'bg-green-100', text: 'text-green-700' },
  'Blocked': { bg: 'bg-red-100', text: 'text-red-700' },
};

// 默认颜色列表（按索引循环使用）
const DEFAULT_COLORS = [
  { bg: 'bg-blue-100', text: 'text-blue-700' },
  { bg: 'bg-purple-100', text: 'text-purple-700' },
  { bg: 'bg-green-100', text: 'text-green-700' },
  { bg: 'bg-orange-100', text: 'text-orange-700' },
  { bg: 'bg-pink-100', text: 'text-pink-700' },
  { bg: 'bg-cyan-100', text: 'text-cyan-700' },
];

function getOptionColor(value: string, index: number = 0): { bg: string; text: string } {
  if (OPTION_COLORS[value]) {
    return OPTION_COLORS[value];
  }
  const safeIndex = Math.max(0, index);
  return DEFAULT_COLORS[safeIndex % DEFAULT_COLORS.length];
}

export function SelectCell({ row, column, field, onCellUpdate }: SelectCellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const value = row[column.key];
  const options = field.config?.options || [];
  const rowId = row.id;
  const fieldId = field.id;
  
  // 检查锁定状态 - 被他人锁定时禁止编辑
  // 订阅 cellLocks 数组确保锁定状态变化时重新渲染
  const cellLocks = useAppStore(state => state.cellLocks);
  const canEditCell = useAppStore(state => state.canEditCell);
  const isCellLocked = useAppStore(state => state.isCellLocked);
  
  // 使用 useMemo 依赖 cellLocks 确保锁定状态更新时重新计算
  const { isLocked, canEdit, isDisabled } = useMemo(() => {
    const locked = isCellLocked(rowId, fieldId);
    const edit = canEditCell(rowId, fieldId);
    return {
      isLocked: locked,
      canEdit: edit,
      // 不可编辑就禁用（包括 viewer 角色和被他人锁定的情况）
      isDisabled: !edit,
    };
  }, [cellLocks, rowId, fieldId, isCellLocked, canEditCell]);
  
  const displayValue = value != null && value !== '' ? String(value) : null;
  const optionIndex = displayValue ? options.indexOf(displayValue) : -1;
  const color = displayValue ? getOptionColor(displayValue, optionIndex >= 0 ? optionIndex : 0) : null;
  
  // 筛选选项
  const filteredOptions = useMemo(() => {
    if (!searchValue) return options;
    return options.filter((opt: string) => 
      opt.toLowerCase().includes(searchValue.toLowerCase())
    );
  }, [options, searchValue]);
  
  // 选择选项
  const handleSelect = useCallback((option: string) => {
    // 记录乐观更新
    optimisticUpdateManager.recordUpdate(rowId, fieldId, option);
    if (onCellUpdate) {
      onCellUpdate(rowId, fieldId, option);
    }
    setIsOpen(false);
    setSearchValue('');
  }, [rowId, fieldId, onCellUpdate]);
  
  // 清除选择
  const handleClear = useCallback(() => {
    // 记录乐观更新
    optimisticUpdateManager.recordUpdate(rowId, fieldId, '');
    if (onCellUpdate) {
      onCellUpdate(rowId, fieldId, '');
    }
    setIsOpen(false);
    setSearchValue('');
  }, [rowId, fieldId, onCellUpdate]);
  
  // 关闭时重置搜索
  useEffect(() => {
    if (!isOpen) {
      setSearchValue('');
    }
  }, [isOpen]);
  
  // 锁定时阻止打开 Popover
  const handleOpenChange = useCallback((open: boolean) => {
    if (isDisabled && open) return;
    setIsOpen(open);
  }, [isDisabled]);
  
  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <div 
        className="flex items-center justify-between h-full w-full px-2"
      >
        {/* 内容区域 - 点击只选中单元格 */}
        <div className="flex-1 overflow-hidden">
          {displayValue ? (
            <Badge 
              variant="secondary"
              className={`${color?.bg} ${color?.text} border-0 font-medium`}
            >
              {displayValue}
            </Badge>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </div>
        {/* 下拉图标 - 点击触发下拉 */}
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`ml-1 p-1 rounded flex-shrink-0 focus:outline-none ${isDisabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-gray-200'}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isDisabled) {
                e.preventDefault();
              }
            }}
            disabled={isDisabled}
          >
            <ChevronDown className="w-3 h-3 text-gray-400" />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-56 p-0" align="start" sideOffset={5}>
        <div className="py-1">
          {/* 搜索框 */}
          <div className="px-2 pb-2">
            <Input
              placeholder="搜索选项..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="h-8 text-sm"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          
          {/* 选项列表 */}
          <div className="max-h-48 overflow-y-auto">
            {filteredOptions.length === 0 ? (
              <div className="px-2 py-4 text-center text-sm text-gray-500">
                {options.length === 0 ? (
                  <>
                    <p>暂无选项</p>
                    <p className="text-xs mt-1">请在字段配置面板中添加选项</p>
                  </>
                ) : (
                  '没有找到选项'
                )}
              </div>
            ) : (
              filteredOptions.map((option: string, idx: number) => {
                const isChecked = option === displayValue;
                const optColor = getOptionColor(option, options.indexOf(option));
                return (
                  <div
                    key={option}
                    className="flex items-center px-2 py-1.5 hover:bg-accent cursor-pointer rounded-sm mx-1"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(option);
                    }}
                  >
                    <div className={`mr-2 flex h-4 w-4 items-center justify-center rounded-sm border ${
                      isChecked ? 'bg-primary border-primary' : 'border-gray-300'
                    }`}>
                      {isChecked && <Check className="h-3 w-3 text-white" />}
                    </div>
                    <Badge 
                      variant="secondary"
                      className={`${optColor.bg} ${optColor.text} border-0 font-medium text-xs`}
                    >
                      {option}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>
          
          {/* 清除按钮 */}
          {displayValue && (
            <div className="border-t mt-1 pt-1 px-1">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs text-gray-500 h-7"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
              >
                <X className="w-3 h-3 mr-1" />
                清除
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
