'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Check, Edit2, Hash, X } from 'lucide-react';
import { useState } from 'react';

interface NumberWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

// 验证是否为有效的数字输入（包括中间输入状态）
const isValidNumberInput = (value: string): boolean => {
  if (value === '' || value === '-' || value === '.' || value === '-.') return true;
  return /^-?\d*\.?\d*$/.test(value) && !Number.isNaN(Number.parseFloat(value));
};

export function NumberWidget({ fieldName, value, onChange, disabled = false }: NumberWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);
  const [hasError, setHasError] = useState(false);

  const handleStartEdit = () => {
    if (disabled) return;
    setEditValue(value);
    setHasError(false);
    setIsEditing(true);
  };

  const handleSave = () => {
    // 验证是否为有效数字
    if (!isValidNumberInput(editValue) && editValue !== '') {
      setHasError(true);
      return;
    }
    const num = Number.parseFloat(editValue);
    if (!Number.isNaN(num) || editValue === '') {
      onChange(editValue === '' ? '' : String(num));
    }
    setHasError(false);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValue(value);
    setHasError(false);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      handleSave();
    } else if (e.key === 'Escape') {
      handleCancel();
    }
  };

  // 格式化数字显示
  const displayValue = value ? Number.parseFloat(value).toLocaleString() : '—';

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <Hash className="w-4 h-4" />
            {fieldName}
          </CardTitle>
          {!isEditing ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleStartEdit}
              aria-label="编辑"
              className="h-6 w-6 p-0"
              disabled={disabled}
            >
              <Edit2 className="w-3 h-3" />
            </Button>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSave}
                aria-label="保存"
                className="h-6 w-6 p-0 text-green-600 hover:text-green-700"
              >
                <Check className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancel}
                aria-label="取消"
                className="h-6 w-6 p-0 text-red-600 hover:text-red-700"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 flex flex-col justify-center">
        {isEditing ? (
          <div className="space-y-1">
            <Input
              type="text"
              inputMode="decimal"
              value={editValue}
              onChange={(e) => {
                const val = e.target.value;
                setEditValue(val);
                setHasError(!isValidNumberInput(val) && val !== '');
              }}
              onKeyDown={handleKeyDown}
              className={cn(
                'text-2xl font-semibold text-center',
                hasError && 'border-red-500 focus-visible:ring-red-500',
              )}
              autoFocus
            />
            {hasError && <p className="text-xs text-red-500 text-center">请输入有效数字</p>}
          </div>
        ) : (
          <div className="w-full text-center">
            <span className="text-3xl font-bold text-gray-800">{displayValue}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
