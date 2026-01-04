/**
 * 多选单元格渲染器
 * 
 * 适用于: multi-select 类型
 * 使用 Popover 展示选项列表
 * 
 * 使用 optimisticUpdateManager 统一管理乐观更新，
 * 解决快速连续操作时的状态回滚问题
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

interface MultiSelectCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
  onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
}

// 标签颜色列表
const TAG_COLORS = [
  { bg: 'bg-blue-100', text: 'text-blue-700' },
  { bg: 'bg-purple-100', text: 'text-purple-700' },
  { bg: 'bg-green-100', text: 'text-green-700' },
  { bg: 'bg-orange-100', text: 'text-orange-700' },
  { bg: 'bg-pink-100', text: 'text-pink-700' },
  { bg: 'bg-cyan-100', text: 'text-cyan-700' },
  { bg: 'bg-red-100', text: 'text-red-700' },
  { bg: 'bg-yellow-100', text: 'text-yellow-700' },
];

function getTagColor(value: string, options: string[]) {
  const index = options.indexOf(value);
  return TAG_COLORS[(index >= 0 ? index : 0) % TAG_COLORS.length];
}

// 解析值的辅助函数
function parseValue(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map(String).filter(Boolean);
  } else if (typeof val === 'string' && val) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        return parsed.map(String).filter(Boolean);
      }
    } catch {
      // 非 JSON，按逗号分隔处理
    }
    return val.split(',').map(s => s.trim()).filter(Boolean);
  } else if (val != null) {
    return [String(val)];
  }
  return [];
}

export function MultiSelectCell({ row, column, field, onCellUpdate }: MultiSelectCellProps) {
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
  
  // 获取有效值：优先使用 pending 值，否则使用外部值
  const effectiveValue = useMemo(() => {
    const pendingValue = optimisticUpdateManager.getPendingValue(rowId, fieldId);
    if (pendingValue !== null) {
      return parseValue(pendingValue);
    }
    return [...new Set(parseValue(value))];
  }, [value, rowId, fieldId]);
  
  // 本地状态用于即时 UI 反馈
  const [currentValues, setCurrentValues] = useState<string[]>(effectiveValue);
  
  // 同步 effectiveValue 到本地状态
  useEffect(() => {
    setCurrentValues(effectiveValue);
  }, [effectiveValue]);
  
  // 筛选选项
  const filteredOptions = useMemo(() => {
    if (!searchValue) return options;
    return options.filter((opt: string) => 
      opt.toLowerCase().includes(searchValue.toLowerCase())
    );
  }, [options, searchValue]);
  
  // 切换选择
  const handleToggle = useCallback((option: string) => {
    const isSelected = currentValues.includes(option);
    const newValues = isSelected
      ? currentValues.filter(v => v !== option)
      : [...currentValues, option];
    
    // 先更新本地状态
    setCurrentValues(newValues);
    
    // 记录乐观更新
    optimisticUpdateManager.recordUpdate(rowId, fieldId, newValues);
    
    // 通知外部更新（在 setState 外部调用，避免渲染期间触发）
    if (onCellUpdate) {
      onCellUpdate(rowId, fieldId, newValues);
    }
  }, [currentValues, rowId, fieldId, onCellUpdate]);
  
  // 清除全部
  const handleClearAll = useCallback(() => {
    setCurrentValues([]);
    optimisticUpdateManager.recordUpdate(rowId, fieldId, []);
    if (onCellUpdate) {
      onCellUpdate(rowId, fieldId, []);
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
  
  // 限制显示数量
  const MAX_DISPLAY = 3;
  const displayTags = currentValues.slice(0, MAX_DISPLAY);
  const remainingCount = currentValues.length - MAX_DISPLAY;
  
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
          {currentValues.length > 0 ? (
            <div className="flex items-center gap-1 overflow-hidden">
              {displayTags.map((tag) => {
                const color = getTagColor(tag, options);
                return (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className={`${color.bg} ${color.text} border-0 text-xs shrink-0`}
                  >
                    {tag}
                  </Badge>
                );
              })}
              {remainingCount > 0 && (
                <Badge
                  variant="outline"
                  className="text-gray-500 text-xs shrink-0"
                >
                  +{remainingCount}
                </Badge>
              )}
            </div>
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
              filteredOptions.map((option: string) => {
                const isChecked = currentValues.includes(option);
                const color = getTagColor(option, options);
                return (
                  <div
                    key={option}
                    className="flex items-center px-2 py-1.5 hover:bg-accent cursor-pointer rounded-sm mx-1"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggle(option);
                    }}
                  >
                    <div className={`mr-2 flex h-4 w-4 items-center justify-center rounded-sm border ${
                      isChecked ? 'bg-primary border-primary' : 'border-gray-300'
                    }`}>
                      {isChecked && <Check className="h-3 w-3 text-white" />}
                    </div>
                    <Badge 
                      variant="secondary"
                      className={`${color.bg} ${color.text} border-0 font-medium text-xs`}
                    >
                      {option}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>
          
          {/* 清除按钮 */}
          {currentValues.length > 0 && (
            <div className="border-t mt-1 pt-1 px-1">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs text-gray-500 h-7"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClearAll();
                }}
              >
                <X className="w-3 h-3 mr-1" />
                清除全部
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
