'use client';

import { useMemo, useState, useRef } from 'react';
import { User, ChevronDown, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  AssigneeSelectDropdown,
  AssigneeDisplay,
  type AssigneeOption,
} from '@/components/ui/select-core';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface AssigneeWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function AssigneeWidget({ fieldName, value, onChange, disabled = false }: AssigneeWidgetProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { currentProject } = useAppStore();

  // 从项目成员构建选项列表
  const assigneeOptions: AssigneeOption[] = useMemo(() => {
    if (!currentProject?.members) return [];
    return currentProject.members.map(member => ({
      userId: member.userId,
      name: member.userName || member.userId,
      email: member.userEmail,
      avatar: member.avatar,
    }));
  }, [currentProject?.members]);

  // 清除选择
  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
          <User className="w-4 h-4" />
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
          <AssigneeDisplay value={value} options={assigneeOptions} placeholder="选择负责人..." />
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

        <AssigneeSelectDropdown
          options={assigneeOptions}
          value={value}
          onChange={onChange}
          open={open}
          onOpenChange={setOpen}
          triggerRef={triggerRef}
        />
      </CardContent>
    </Card>
  );
}
