import { useState, useEffect, useRef } from 'react';
import { Filter, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { FilterConditionList, createNewFilter } from '@/components/FilterConditionList';
import type { FieldDefinition, DataRow, ProjectMember } from '@/types';
import type { WidgetFilter } from '@/types/visualize';

interface FilterPopoverProps {
  fields: FieldDefinition[];
  rows: DataRow[];
  filters: WidgetFilter[];
  members?: ProjectMember[];
  onApply: (filters: WidgetFilter[]) => void;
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
    setLocalFilters(prev => [...prev, createNewFilter(fields)]);
  };

  const handleApply = () => {
    onApply(localFilters);
    setOpen(false);
  };

  const handleClear = () => {
    setLocalFilters([]);
  };

  const activeFilterCount = filters.length;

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

        <div className="p-4 max-h-[400px] overflow-y-auto">
          <FilterConditionList
            fields={fields}
            rows={rows}
            filters={localFilters}
            members={members}
            onFiltersChange={setLocalFilters}
          />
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
