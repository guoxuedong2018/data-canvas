'use client';

import { useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { 
  SingleSelectDropdown, 
  SingleSelectDisplay,
  type SingleSelectOption 
} from '@/components/ui/select-core';
import { cn } from '@/lib/utils';

interface SelectWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  options?: string[];
  disabled?: boolean;
}

export function SelectWidget({ fieldName, value, onChange, options = [], disabled = false }: SelectWidgetProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // 转换为通用格式
  const selectOptions: SingleSelectOption[] = options.map(opt => ({
    label: opt,
    value: opt,
  }));

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
          <ChevronDown className="w-4 h-4" />
          {fieldName}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 flex items-start">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          onClick={() => !disabled && setOpen(!open)}
          disabled={disabled}
          className={cn(
            'w-full justify-between h-9 text-sm font-normal',
            !value && 'text-muted-foreground'
          )}
        >
          <SingleSelectDisplay value={value} options={options} placeholder="选择一个选项..." />
          <div className="flex items-center gap-1">
            {value && !disabled && (
              <X
                className="h-4 w-4 opacity-50 hover:opacity-100"
                onClick={handleClear}
              />
            )}
            <ChevronDown className="h-4 w-4 opacity-50" />
          </div>
        </Button>

        <SingleSelectDropdown
          options={selectOptions}
          value={value}
          onChange={onChange}
          open={open}
          onOpenChange={setOpen}
          triggerRef={triggerRef}
          searchPlaceholder="搜索选项..."
          emptyText="无匹配项"
        />
      </CardContent>
    </Card>
  );
}
