'use client';

import { useMemo, useRef, useState } from 'react';
import { List, ChevronDown, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  MultiSelectDropdown,
  parseMultiSelectValue,
  serializeMultiSelectValue,
  getOptionColor,
  type SingleSelectOption,
} from '@/components/ui/select-core';
import { cn } from '@/lib/utils';

interface MultiSelectWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  options?: string[];
  disabled?: boolean;
}

export function MultiSelectWidget({ fieldName, value, onChange, options = [], disabled = false }: MultiSelectWidgetProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 解析当前值为数组
  const selectedValues = useMemo(() => parseMultiSelectValue(value), [value]);

  // 转换为通用格式
  const selectOptions: SingleSelectOption[] = options.map(opt => ({
    label: opt,
    value: opt,
  }));

  // 处理选中值变化
  const handleChange = (newValues: string[]) => {
    onChange(serializeMultiSelectValue(newValues));
  };

  // 清除全部
  const handleClearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(serializeMultiSelectValue([]));
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
          <List className="w-4 h-4" />
          {fieldName}
          {selectedValues.length > 0 && (
            <span className="text-xs font-normal text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-full">
              {selectedValues.length}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 space-y-3">
        {/* 下拉选择器 */}
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          onClick={() => !disabled && setOpen(!open)}
          disabled={disabled}
          className={cn(
            'w-full justify-between h-9 text-sm font-normal',
            selectedValues.length === 0 && 'text-muted-foreground'
          )}
        >
          <span className="truncate">
            {selectedValues.length === 0 
              ? '选择选项...' 
              : `已选择 ${selectedValues.length} 项`}
          </span>
          <div className="flex items-center gap-1">
            {selectedValues.length > 0 && !disabled && (
              <X
                className="h-4 w-4 opacity-50 hover:opacity-100"
                onClick={handleClearAll}
              />
            )}
            <ChevronDown className="h-4 w-4 opacity-50" />
          </div>
        </Button>

        <MultiSelectDropdown
          options={selectOptions}
          values={selectedValues}
          onChange={handleChange}
          open={open}
          onOpenChange={setOpen}
          triggerRef={triggerRef}
          searchPlaceholder="搜索选项..."
          emptyText="无匹配项"
        />

        {/* 已选中的标签展示 */}
        {selectedValues.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedValues.map(val => {
              // 跳过空值（防御性编程）
              if (!val || !val.trim()) return null;
              
              const index = options.indexOf(val);
              // 传入原始 index，getOptionColor 会处理 -1 的情况（历史遗留数据）
              const colorSet = getOptionColor(val, index);
              return (
                <Badge
                  key={val}
                  variant="secondary"
                  className={cn(colorSet.bg, colorSet.text, 'border-0 text-xs')}
                >
                  {val}
                </Badge>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
