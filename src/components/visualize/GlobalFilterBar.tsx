/**
 * GlobalFilterBar - 分析模块 Tab 级全局筛选器
 *
 * 作用于当前 Tab 下的所有图表，与图表自身筛选条件为 AND 关系。
 * UI 样式与「图表容器」筛选器对齐：Popover 浮层 + 字段名 Badge 预览。
 */

'use client';

import { useState } from 'react';
import { Filter, ChevronDown, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { FilterConditionList, createNewFilter } from '@/components/FilterConditionList';
import type { FieldDefinition, DataRow, ProjectMember } from '@/types';
import type { WidgetFilter } from '@/types/visualize';

interface GlobalFilterBarProps {
  filters: WidgetFilter[];
  onFiltersChange: (filters: WidgetFilter[]) => void;
  fields: FieldDefinition[];
  rows: DataRow[];
  members?: ProjectMember[];
}

export function GlobalFilterBar({
  filters,
  onFiltersChange,
  fields,
  rows,
  members,
}: GlobalFilterBarProps) {
  const [open, setOpen] = useState(false);

  const hasFilters = filters.length > 0;

  const handleAddFilter = () => {
    const newFilter = createNewFilter(fields);
    onFiltersChange([...filters, newFilter]);
  };

  const handleClearAll = () => {
    onFiltersChange([]);
  };

  const getFieldName = (fieldId: string) => {
    return fields.find(f => f.id === fieldId)?.name || fieldId;
  };

  return (
    <div className="border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
            <Filter className="w-3 h-3" />
            全局筛选
            {hasFilters && (
              <Badge className="ml-1 h-4 px-1.5 text-[10px] bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 border-0 rounded-full">
                {filters.length}
              </Badge>
            )}
            <ChevronDown className="w-3 h-3 ml-1" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[500px] p-0" align="start">
          {/* 头部 */}
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <span className="text-sm font-medium">全局筛选条件</span>
            <div className="flex items-center gap-1">
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                  onClick={handleClearAll}
                >
                  <X className="w-3 h-3 mr-1" />
                  清空
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={handleAddFilter}
              >
                <Plus className="w-3 h-3 mr-1" />
                添加条件
              </Button>
            </div>
          </div>
          {/* 内容 */}
          <div className="p-3 max-h-[300px] overflow-auto">
            {hasFilters ? (
              <FilterConditionList
                fields={fields}
                rows={rows}
                filters={filters}
                members={members}
                onFiltersChange={onFiltersChange}
                showEmptyState={false}
              />
            ) : (
              <p className="text-xs text-gray-500 text-center py-4">
                暂无全局筛选条件，点击「添加条件」开始筛选
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* 字段名 Badge 预览 */}
      {hasFilters && (
        <div className="flex flex-wrap gap-1">
          {filters.slice(0, 3).map((filter, idx) => (
            <Badge
              key={filter.id || idx}
              variant="secondary"
              className="text-xs bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
            >
              {getFieldName(filter.fieldId)}
            </Badge>
          ))}
          {filters.length > 3 && (
            <Badge variant="secondary" className="text-xs">
              +{filters.length - 3}
            </Badge>
          )}
        </div>
      )}
    </div>
  );
}
