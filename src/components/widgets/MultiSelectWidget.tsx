'use client';

import { useState, useMemo } from 'react';
import { List, Edit2, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MultiSelect } from '@/components/ui/multi-select';

interface MultiSelectWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  options?: string[];
  disabled?: boolean;
}

export function MultiSelectWidget({ fieldName, value, onChange, options = [], disabled = false }: MultiSelectWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  
  // 解析当前值为数组
  const selectedValues = useMemo(() => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [value];
    } catch {
      // 兼容逗号分隔的旧格式
      return value.split(',').map(v => v.trim()).filter(Boolean);
    }
  }, [value]);

  const [editValues, setEditValues] = useState<string[]>(selectedValues);

  const handleStartEdit = () => {
    if (disabled) return;
    setEditValues(selectedValues);
    setIsEditing(true);
  };

  const handleSave = () => {
    onChange(JSON.stringify(editValues));
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValues(selectedValues);
    setIsEditing(false);
  };

  // 获取选项的显示颜色
  const getOptionColor = (option: string, index: number) => {
    const colors = [
      'bg-blue-100 text-blue-800 border-blue-200',
      'bg-green-100 text-green-800 border-green-200',
      'bg-yellow-100 text-yellow-800 border-yellow-200',
      'bg-purple-100 text-purple-800 border-purple-200',
      'bg-pink-100 text-pink-800 border-pink-200',
      'bg-indigo-100 text-indigo-800 border-indigo-200',
      'bg-red-100 text-red-800 border-red-200',
      'bg-orange-100 text-orange-800 border-orange-200',
    ];
    const optionIndex = options.indexOf(option);
    return colors[(optionIndex >= 0 ? optionIndex : index) % colors.length];
  };

  // 转换为 MultiSelect 需要的格式
  const multiSelectOptions = options.map(opt => ({
    label: opt,
    value: opt,
  }));

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <List className="w-4 h-4" />
            {fieldName}
          </CardTitle>
          {!isEditing ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleStartEdit}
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
                className="h-6 w-6 p-0 text-green-600 hover:text-green-700"
              >
                <Check className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancel}
                className="h-6 w-6 p-0 text-red-600 hover:text-red-700"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 overflow-auto">
        {isEditing ? (
          <MultiSelect
            options={multiSelectOptions}
            selected={editValues}
            onChange={setEditValues}
            placeholder="选择选项..."
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedValues.length > 0 ? (
              selectedValues.map((val, index) => (
                <Badge
                  key={val}
                  variant="outline"
                  className={`${getOptionColor(val, index)} border`}
                >
                  {val}
                </Badge>
              ))
            ) : (
              <span className="text-gray-400 italic text-sm">未选择</span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
