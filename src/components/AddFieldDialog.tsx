'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useAppStore } from '@/lib/store';
import { generateUniqueFieldName } from '@/lib/utils';
import { notify } from '@/lib/notify';
import { FieldTypeIcon, displayFieldTypes, inputFieldTypes, actionFieldTypes } from '@/components/FieldTypeIcon';
import type { FieldType, ComponentType, FieldDefinition } from '@/types';

interface AddFieldDialogProps {
  onAddField: (field: FieldDefinition) => void;
  trigger?: React.ReactNode;
}

// 类型到组件的映射
const fieldTypeToComponent: Record<FieldType, ComponentType> = {
  'text': 'textarea',
  'markdown': 'markdown-editor',
  'url': 'input',
  'image': 'image-viewer',
  'images': 'image-gallery',
  'video': 'video-player',
  'audio': 'audio-player',
  'iframe': 'iframe-embed',
  'html': 'html-viewer',
  'number': 'number-input',
  'single-select': 'select',
  'multi-select': 'multi-select',
  'json': 'json-editor',
  'attachment': 'attachment-uploader',
  'assignee': 'assignee-select',
  'button': 'button-trigger',
};

export function AddFieldDialog({ onAddField, trigger }: AddFieldDialogProps) {
  const { currentProject } = useAppStore();
  const [open, setOpen] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>('text');

  const handleSubmit = () => {
    if (!fieldName.trim()) return;

    const componentType = fieldTypeToComponent[fieldType] || 'textarea';
    
    // 检查字段名是否重复，自动生成唯一名称
    const existingNames = currentProject?.fields.map(f => f.name) || [];
    const trimmedName = fieldName.trim();
    const uniqueName = generateUniqueFieldName(trimmedName, existingNames);
    
    if (uniqueName !== trimmedName) {
      notify.info(`字段名 "${trimmedName}" 已存在，已自动重命名为 "${uniqueName}"`);
    }

    const newField: FieldDefinition = {
      id: `field-${Date.now()}`,
      name: uniqueName,
      type: fieldType,
      componentType: componentType,
      isPinned: false,
      config: {
        tool: 'user-input',
        reasoningEffort: 'Low',
        aiCitations: false,
        prompt: ''
      },
      layout: {
        x: 0,
        y: 0,
        w: 4,
        h: 4
      }
    };

    // 注意: 历史记录由 store.addField 内部处理，这里不需要重复调用

    onAddField(newField);
    setFieldName('');
    setFieldType('text');
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2">
            <Plus className="w-4 h-4" />
            Add Field
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add New Field</DialogTitle>
          <DialogDescription>
            Create a new field to collect data in your table.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Field Name</label>
            <Input
              placeholder="Enter field name..."
              value={fieldName}
              onChange={(e) => setFieldName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSubmit();
                }
              }}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Field Type</label>
            <Select value={fieldType} onValueChange={(value: FieldType) => setFieldType(value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">信息展示</DropdownMenuLabel>
                {displayFieldTypes.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    <div className="flex items-center gap-2">
                      <FieldTypeIcon type={option.value} size="sm" />
                      <span>{option.label}</span>
                    </div>
                  </SelectItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">数据输入</DropdownMenuLabel>
                {inputFieldTypes.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    <div className="flex items-center gap-2">
                      <FieldTypeIcon type={option.value} size="sm" />
                      <span>{option.label}</span>
                    </div>
                  </SelectItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">动作</DropdownMenuLabel>
                {actionFieldTypes.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    <div className="flex items-center gap-2">
                      <FieldTypeIcon type={option.value} size="sm" />
                      <span>{option.label}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!fieldName.trim()}>
            Create Field
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
