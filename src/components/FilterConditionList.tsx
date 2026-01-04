/**
 * FilterConditionList - 筛选条件列表组件
 * 
 * 可复用的筛选条件编辑器，用于：
 * - FilterPopover (Build 模式数据筛选)
 * - WidgetConfigPanel (图表配置面板数据筛选)
 */

import { Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MultiSelect } from '@/components/ui/multi-select';
import { getFilterInputType } from '@/lib/filterRules';
import { toLabel } from '@/lib/aggregation';
import { generateUUID } from '@/lib/utils';
import type { FieldDefinition, DataRow, ProjectMember } from '@/types';
import type { WidgetFilter, FilterOperator } from '@/types/visualize';

// 空值常量
const ASSIGNEE_EMPTY_VALUE = '';
const SELECT_EMPTY_SENTINEL = '__DATA_CANVAS_EMPTY__';

interface FilterConditionListProps {
  fields: FieldDefinition[];
  rows: DataRow[];
  filters: WidgetFilter[];
  members?: ProjectMember[];
  onFiltersChange: (filters: WidgetFilter[]) => void;
  /** 是否显示空状态提示，默认 true */
  showEmptyState?: boolean;
}

// 格式化成员标签
function formatMemberLabel(member?: ProjectMember) {
  return member?.userName || member?.userEmail || member?.userId || '未分配';
}

// 构建 assignee 字段选项
// 注意: AssigneeCell 存储的是用户名(name)，不是 userId
// 所以选项的 value 和 key 都应该基于用户名
function buildAssigneeOptions(
  members: ProjectMember[],
  uniqueValues: string[],
) {
  const optionMap = new Map<string, { value: string; label: string }>();
  optionMap.set(ASSIGNEE_EMPTY_VALUE, {
    value: ASSIGNEE_EMPTY_VALUE,
    label: '未分配',
  });

  // 从成员列表添加选项，使用 userName 作为 key 和 value
  members.forEach(member => {
    const name = member.userName || member.userEmail || member.userId;
    if (name && !optionMap.has(name)) {
      optionMap.set(name, {
        value: name,
        label: formatMemberLabel(member),
      });
    }
  });

  // 从实际数据中添加可能缺失的选项（兼容旧数据）
  uniqueValues.forEach(value => {
    const normalized = value ?? ASSIGNEE_EMPTY_VALUE;
    if (normalized && !optionMap.has(normalized)) {
      optionMap.set(normalized, {
        value: normalized,
        label: normalized,
      });
    }
  });

  return Array.from(optionMap.values());
}

// 提取单元格值（处理数组、JSON 等格式）
function extractCellValues(cellValue: unknown, field?: FieldDefinition): string[] {
  if (field?.type === 'assignee') {
    if (cellValue === null || cellValue === undefined || cellValue === '') {
      return [ASSIGNEE_EMPTY_VALUE];
    }
    if (Array.isArray(cellValue)) {
      return cellValue.map(v => String(v)).filter(Boolean);
    }
    return [String(cellValue)];
  }

  if (cellValue === null || cellValue === undefined) return [];
  if (Array.isArray(cellValue)) {
    return cellValue.map(v => String(v).trim()).filter(v => v !== '');
  }
  if (typeof cellValue === 'string') {
    try {
      const parsed = JSON.parse(cellValue);
      if (Array.isArray(parsed)) {
        return parsed.map(v => String(v).trim()).filter(v => v !== '');
      }
    } catch {
      if (field?.type === 'multi-select' && cellValue.includes(',')) {
        return cellValue.split(',').map(v => v.trim()).filter(v => v !== '');
      }
    }
  }

  return [toLabel(cellValue)];
}

export function FilterConditionList({
  fields,
  rows,
  filters,
  members = [],
  onFiltersChange,
  showEmptyState = true,
}: FilterConditionListProps) {
  // 删除筛选条件
  const removeFilter = (index: number) => {
    const newFilters = [...filters];
    newFilters.splice(index, 1);
    onFiltersChange(newFilters);
  };

  // 更新筛选条件
  const updateFilter = (index: number, updates: Partial<WidgetFilter>) => {
    const newFilters = [...filters];
    
    // 当操作符变化时，处理值类型转换
    if (updates.operator) {
      const isMulti = updates.operator === 'contains' || updates.operator === 'not_contains';
      const wasMulti = filters[index].operator === 'contains' || filters[index].operator === 'not_contains';
      if (isMulti !== wasMulti) {
        newFilters[index] = { ...newFilters[index], value: isMulti ? [] : '' };
      }
    }
    
    newFilters[index] = { ...newFilters[index], ...updates };
    onFiltersChange(newFilters);
  };

  // Select 控件值转换（处理空值）
  const toSelectControlValue = (value: string) =>
    value === ASSIGNEE_EMPTY_VALUE ? SELECT_EMPTY_SENTINEL : value;
  const fromSelectControlValue = (value: string) =>
    value === SELECT_EMPTY_SENTINEL ? ASSIGNEE_EMPTY_VALUE : value;

  // 空状态
  if (filters.length === 0 && showEmptyState) {
    return (
      <div className="text-center py-4 text-xs text-gray-400 border border-dashed rounded-md">
        暂无筛选条件
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {filters.map((filter, index) => {
        const field = fields.find(f => f.id === filter.fieldId);
        const uniqueValues = Array.from(
          new Set(rows.flatMap(row => extractCellValues(row[filter.fieldId], field))),
        ).sort();
        const inputType = field ? getFilterInputType(field, rows) : 'text';
        
        // 判断字段和操作符类型
        const isMultiSelect =
          inputType === 'select' &&
          (filter.operator === 'contains' || filter.operator === 'not_contains');
        const isAssigneeField = field?.type === 'assignee';
        const isMultiSelectField = field?.type === 'multi-select';
        const isArrayCountOperator = 
          filter.operator === 'array_count_eq' || 
          filter.operator === 'array_count_gt' || 
          filter.operator === 'array_count_lt' ||
          filter.operator === 'array_count_gte' ||
          filter.operator === 'array_count_lte';
        const isNoValueOperator = 
          filter.operator === 'is_empty' || 
          filter.operator === 'is_not_empty';
        
        // 构建选项列表
        const selectOptions = isAssigneeField
          ? buildAssigneeOptions(members, uniqueValues).slice(0, 100)
          : uniqueValues.slice(0, 100).map(value => ({
              label: String(value),
              value: String(value),
            }));

        return (
          <div
            key={filter.id || index}
            className="bg-gray-50 dark:bg-gray-800 p-3 rounded-md space-y-2 relative group"
          >
            {/* 删除按钮 */}
            <button
              onClick={() => removeFilter(index)}
              className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            {/* 逻辑关系选择（非第一个条件） */}
            {index > 0 && (
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs text-gray-500">关系:</span>
                <div className="flex bg-white dark:bg-gray-900 rounded border p-0.5">
                  <button
                    className={`px-2 py-0.5 text-xs rounded ${
                      filter.logic === 'and' ? 'bg-blue-100 text-blue-600' : 'text-gray-500'
                    }`}
                    onClick={() => updateFilter(index, { logic: 'and' })}
                  >
                    且 (AND)
                  </button>
                  <button
                    className={`px-2 py-0.5 text-xs rounded ${
                      filter.logic === 'or' ? 'bg-blue-100 text-blue-600' : 'text-gray-500'
                    }`}
                    onClick={() => updateFilter(index, { logic: 'or' })}
                  >
                    或 (OR)
                  </button>
                </div>
              </div>
            )}

            {/* 字段和操作符选择 */}
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={filter.fieldId}
                onValueChange={val => updateFilter(index, { fieldId: val, value: '' })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="字段" />
                </SelectTrigger>
                <SelectContent>
                  {fields.map(f => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={filter.operator}
                onValueChange={val => updateFilter(index, { operator: val as FilterOperator })}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="操作符" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eq">等于</SelectItem>
                  <SelectItem value="ne">不等于</SelectItem>
                  <SelectItem value="is_empty">为空</SelectItem>
                  <SelectItem value="is_not_empty">不为空</SelectItem>
                  <SelectItem value="contains">包含</SelectItem>
                  <SelectItem value="not_contains">不包含</SelectItem>
                  <SelectItem value="gt">大于</SelectItem>
                  <SelectItem value="lt">小于</SelectItem>
                  <SelectItem value="gte">大于等于</SelectItem>
                  <SelectItem value="lte">小于等于</SelectItem>
                  {/* 多选字段专用：选项个数筛选 */}
                  {isMultiSelectField && (
                    <>
                      <SelectItem value="array_count_eq">选项个数 =</SelectItem>
                      <SelectItem value="array_count_gt">选项个数 &gt;</SelectItem>
                      <SelectItem value="array_count_lt">选项个数 &lt;</SelectItem>
                      <SelectItem value="array_count_gte">选项个数 ≥</SelectItem>
                      <SelectItem value="array_count_lte">选项个数 ≤</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* 值输入区域 - 根据操作符类型显示不同控件 */}
            {!isNoValueOperator && (
              <div>
                {isArrayCountOperator ? (
                  <Input
                    type="number"
                    min="0"
                    className="h-8 text-xs"
                    placeholder="输入选项个数"
                    value={String(filter.value ?? '')}
                    onChange={event => updateFilter(index, { value: Number(event.target.value) || 0 })}
                  />
                ) : isMultiSelect ? (
                  <MultiSelect
                    options={selectOptions}
                    selected={Array.isArray(filter.value) ? filter.value : []}
                    onChange={val => updateFilter(index, { value: val })}
                    placeholder="选择多个值"
                  />
                ) : inputType === 'select' ? (
                  <Select
                    value={toSelectControlValue(
                      filter.value === undefined || filter.value === null
                        ? ASSIGNEE_EMPTY_VALUE
                        : String(filter.value),
                    )}
                    onValueChange={val =>
                      updateFilter(index, { value: fromSelectControlValue(val) })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="选择值" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectOptions.map(option => (
                        <SelectItem
                          key={`${option.value || 'unassigned'}-${option.label}`}
                          value={toSelectControlValue(option.value)}
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : inputType === 'number' ? (
                  <Input
                    type="number"
                    className="h-8 text-xs"
                    placeholder="输入数值"
                    value={String(filter.value ?? '')}
                    onChange={event => updateFilter(index, { value: event.target.value })}
                  />
                ) : (
                  <Input
                    className="h-8 text-xs"
                    placeholder="输入文本"
                    value={String(filter.value ?? '')}
                    onChange={event => updateFilter(index, { value: event.target.value })}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 导出辅助函数，供其他组件创建新筛选条件
export function createNewFilter(fields: FieldDefinition[]): WidgetFilter {
  return {
    id: generateUUID(),
    fieldId: fields[0]?.id || '',
    operator: 'eq',
    value: '',
    logic: 'and',
  };
}
