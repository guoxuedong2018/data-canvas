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
import { useAppStore } from '@/lib/store';
import { generateUniqueFieldName } from '@/lib/utils';
import { notify } from '@/lib/notify';
import type { FieldType, ComponentType, FieldDefinition } from '@/types';

interface AddFieldDialogProps {
  onAddField: (field: FieldDefinition) => void;
  trigger?: React.ReactNode;
}

const fieldTypeOptions: { value: FieldType; label: string; component: ComponentType }[] = [
  { value: 'text', label: 'Text', component: 'textarea' },
  { value: 'markdown', label: 'Markdown', component: 'markdown-editor' },
  { value: 'url', label: 'URL', component: 'input' },
  { value: 'image', label: 'Image', component: 'image-viewer' },
  { value: 'images', label: 'Image Gallery', component: 'image-gallery' },
  { value: 'video', label: 'Video', component: 'video-player' },
  { value: 'audio', label: 'Audio', component: 'audio-player' },
  { value: 'iframe', label: 'iFrame', component: 'iframe-embed' },
  { value: 'number', label: 'Number', component: 'number-input' },
  { value: 'single-select', label: 'Single Select', component: 'select' },
  { value: 'multi-select', label: 'Multi Select', component: 'multi-select' },
  { value: 'assignee', label: 'Assignee', component: 'assignee-select' },
];

export function AddFieldDialog({ onAddField, trigger }: AddFieldDialogProps) {
  const { currentProject } = useAppStore();
  const [open, setOpen] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>('text');

  const handleSubmit = () => {
    if (!fieldName.trim()) return;

    const selectedType = fieldTypeOptions.find(t => t.value === fieldType) || fieldTypeOptions[0];
    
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
      componentType: selectedType.component,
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
                {fieldTypeOptions.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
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
