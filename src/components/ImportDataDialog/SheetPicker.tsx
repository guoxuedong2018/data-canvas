'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { SheetSummary } from './types';

interface SheetPickerProps {
  sheets: SheetSummary[];
  selectedId: string | null;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function SheetPicker({ sheets, selectedId, onChange, disabled }: SheetPickerProps) {
  if (sheets.length < 2) return null;

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">选择工作表</label>
      <Select value={selectedId ?? undefined} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="请选择工作表" />
        </SelectTrigger>
        <SelectContent className="max-h-[280px]">
          {sheets.map((sheet) => (
            <SelectItem key={sheet.id} value={sheet.id}>
              <span className="flex items-center gap-2">
                <span>{sheet.name}</span>
                {!!sheet.rowCount && (
                  <span className="text-muted-foreground text-xs">
                    {sheet.rowCount} 行
                  </span>
                )}
                {sheet.willTruncate && (
                  <span className="text-xs text-amber-600 font-medium">将截断</span>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
