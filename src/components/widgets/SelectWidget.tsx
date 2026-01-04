'use client';

import { useState } from 'react';
import { ChevronDown, Edit2, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface SelectWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  options?: string[];
  disabled?: boolean;
}

export function SelectWidget({ fieldName, value, onChange, options = [], disabled = false }: SelectWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);

  const handleStartEdit = () => {
    if (disabled) return;
    setEditValue(value);
    setIsEditing(true);
  };

  const handleSave = () => {
    onChange(editValue);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValue(value);
    setIsEditing(false);
  };

  const handleSelectChange = (newValue: string) => {
    setEditValue(newValue);
  };

  // 获取选项的显示颜色
  const getOptionColor = (option: string, index: number) => {
    const colors = [
      'bg-blue-100 text-blue-800',
      'bg-green-100 text-green-800',
      'bg-yellow-100 text-yellow-800',
      'bg-purple-100 text-purple-800',
      'bg-pink-100 text-pink-800',
      'bg-indigo-100 text-indigo-800',
      'bg-red-100 text-red-800',
      'bg-orange-100 text-orange-800',
    ];
    return colors[index % colors.length];
  };

  const selectedIndex = options.indexOf(value);

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <ChevronDown className="w-4 h-4" />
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
      <CardContent className="flex-1 min-h-0 flex items-center justify-center">
        {isEditing ? (
          <Select value={editValue} onValueChange={handleSelectChange}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="选择一个选项..." />
            </SelectTrigger>
            <SelectContent>
              {options.map((option, index) => (
                <SelectItem key={option} value={option}>
                  <span className={`px-2 py-0.5 rounded text-sm ${getOptionColor(option, index)}`}>
                    {option}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <div className="w-full flex items-center justify-center">
            {value ? (
              <span className={`px-3 py-1.5 rounded-full text-sm font-medium ${
                selectedIndex >= 0 ? getOptionColor(value, selectedIndex) : 'bg-gray-100 text-gray-800'
              }`}>
                {value}
              </span>
            ) : (
              <span className="text-gray-400 italic text-sm">未选择</span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
