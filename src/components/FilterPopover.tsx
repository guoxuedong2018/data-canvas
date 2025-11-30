import { useState, useEffect, useRef } from 'react';
import { Filter, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { MultiSelect } from '@/components/ui/multi-select';
import { getFilterInputType } from '@/lib/filterRules';
import { toLabel } from '@/lib/aggregation';
import type { FieldDefinition, DataRow, ProjectMember } from '@/types';
import type { WidgetFilter, FilterOperator } from '@/types/visualize';

interface FilterPopoverProps {
  fields: FieldDefinition[];
  rows: DataRow[];
  filters: WidgetFilter[];
  members?: ProjectMember[];
  onApply: (filters: WidgetFilter[]) => void;
}

const ASSIGNEE_EMPTY_VALUE = '';
const SELECT_EMPTY_SENTINEL = '__DATA_CANVAS_EMPTY__';

function formatMemberLabel(member?: ProjectMember) {
  return member?.userName || member?.userEmail || member?.userId || '未分配';
}

function buildAssigneeOptions(
  members: ProjectMember[],
  uniqueValues: string[],
) {
  const optionMap = new Map<string, { value: string; label: string }>();
  optionMap.set(ASSIGNEE_EMPTY_VALUE, {
    value: ASSIGNEE_EMPTY_VALUE,
    label: '未分配',
  });

  members.forEach(member => {
    optionMap.set(member.userId, {
      value: member.userId,
      label: formatMemberLabel(member),
    });
  });

  uniqueValues.forEach(value => {
    const normalized = value ?? ASSIGNEE_EMPTY_VALUE;
    if (!optionMap.has(normalized)) {
      optionMap.set(normalized, {
        value: normalized,
        label: normalized ? normalized : '未分配',
      });
    }
  });

  return Array.from(optionMap.values());
}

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

export function FilterPopover({
  fields,
  rows,
  filters,
  members = [],
  onApply,
}: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [localFilters, setLocalFilters] = useState<WidgetFilter[]>([]);
  const isOpenRef = useRef(open);

  useEffect(() => {
    if (open && !isOpenRef.current) {
      setLocalFilters(JSON.parse(JSON.stringify(filters)));
    }
    isOpenRef.current = open;
  }, [open, filters]);

  const addFilter = () => {
    const newFilter: WidgetFilter = {
      id: crypto.randomUUID(),
      fieldId: fields[0]?.id || '',
      operator: 'eq',
      value: '',
      logic: 'and',
    };
    setLocalFilters(prev => [...prev, newFilter]);
  };

  const removeFilter = (index: number) => {
    setLocalFilters(prev => {
      const draft = [...prev];
      draft.splice(index, 1);
      return draft;
    });
  };

  const updateFilter = (index: number, updates: Partial<WidgetFilter>) => {
    setLocalFilters(prev => {
      const draft = [...prev];
      if (updates.operator) {
        const isMulti = updates.operator === 'contains' || updates.operator === 'not_contains';
        const wasMulti =
          draft[index].operator === 'contains' || draft[index].operator === 'not_contains';
        if (isMulti !== wasMulti) {
          draft[index].value = isMulti ? [] : '';
        }
      }
      draft[index] = { ...draft[index], ...updates };
      return draft;
    });
  };

  const handleApply = () => {
    onApply(localFilters);
    setOpen(false);
  };

  const handleClear = () => {
    setLocalFilters([]);
  };

  const activeFilterCount = filters.length;

  const toSelectControlValue = (value: string) =>
    value === ASSIGNEE_EMPTY_VALUE ? SELECT_EMPTY_SENTINEL : value;
  const fromSelectControlValue = (value: string) =>
    value === SELECT_EMPTY_SENTINEL ? ASSIGNEE_EMPTY_VALUE : value;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant={activeFilterCount > 0 ? 'secondary' : 'outline'}
          size="sm"
          className={
            activeFilterCount > 0
              ? 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
              : ''
          }
        >
          <Filter className="h-4 w-4 mr-2" />
          Filter
          {activeFilterCount > 0 && (
            <span className="ml-1 bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h4 className="font-medium text-sm">数据筛选</h4>
          <Button variant="outline" size="sm" onClick={addFilter} className="h-7 px-2">
            <Plus className="w-3 h-3 mr-1" />
            添加条件
          </Button>
        </div>

        <div className="p-4 space-y-3 max-h-[400px] overflow-y-auto">
          {localFilters.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm border border-dashed rounded-md">
              暂无筛选条件
            </div>
          ) : (
            localFilters.map((filter, index) => {
              const field = fields.find(f => f.id === filter.fieldId);
              const uniqueValues = Array.from(
                new Set(rows.flatMap(row => extractCellValues(row[filter.fieldId], field))),
              ).sort();
              const inputType = field ? getFilterInputType(field, rows) : 'text';
              const isMultiSelect =
                inputType === 'select' &&
                (filter.operator === 'contains' || filter.operator === 'not_contains');
              const isAssigneeField = field?.type === 'assignee';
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
                  <button
                    onClick={() => removeFilter(index)}
                    className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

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
                        <SelectItem value="contains">包含</SelectItem>
                        <SelectItem value="not_contains">不包含</SelectItem>
                        <SelectItem value="gt">大于</SelectItem>
                        <SelectItem value="lt">小于</SelectItem>
                        <SelectItem value="gte">大于等于</SelectItem>
                        <SelectItem value="lte">小于等于</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    {isMultiSelect ? (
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
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t bg-gray-50/50">
          <Button variant="ghost" size="sm" onClick={handleClear} className="text-gray-500 h-8">
            清空
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8">
              取消
            </Button>
            <Button size="sm" onClick={handleApply} className="h-8">
              确定
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
