'use client';

import { useState, useEffect, useRef } from 'react';
import { Copy, Trash2, X, Plus, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import type { FieldType } from '@/types';
import {
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

interface FieldConfigPanelProps {
  fieldId: string;
  onClose: () => void;
  onDuplicate: (fieldId: string) => void;
}

const displayFieldTypes: { value: FieldType; label: string; icon: string }[] = [
  { value: 'text', label: 'Text', icon: '📝' },
  { value: 'url', label: 'URL', icon: '🔗' },
  { value: 'image', label: 'Image', icon: '🖼️' },
  { value: 'video', label: 'Video', icon: '🎥' },
  { value: 'iframe', label: 'iFrame', icon: '📺' },
];

const inputFieldTypes: { value: FieldType; label: string; icon: string }[] = [
  { value: 'markdown', label: 'Markdown', icon: '📄' },
  { value: 'json', label: 'JSON', icon: '{}' },
  { value: 'single-select', label: 'Single Select', icon: '◎' },
  { value: 'multi-select', label: 'Multi Select', icon: '☑' },
  { value: 'number', label: 'Number', icon: '#' },
  { value: 'assignee', label: 'Assignee', icon: '👤' },
];

interface OptionsEditorProps {
  options: string[];
  onChange: (options: string[]) => void;
}

function OptionsEditor({ options, onChange }: OptionsEditorProps) {
  const [inputValue, setInputValue] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addOption = (value: string) => {
    const trimmed = value.trim();
    if (trimmed && !options.includes(trimmed)) {
      onChange([...options, trimmed]);
    }
    setInputValue('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isComposing) {
      e.preventDefault();
      addOption(inputValue);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText.includes('\n')) {
      e.preventDefault();
      const newOptions = pastedText
        .split(/\r?\n/)
        .map(item => item.trim())
        .filter(item => item && !options.includes(item));
      if (newOptions.length) {
        onChange([...options, ...newOptions]);
      }
      setInputValue('');
    }
  };

  const removeOption = (index: number) => {
    const newOptions = [...options];
    newOptions.splice(index, 1);
    onChange(newOptions);
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-gray-700 block">选项配置</label>
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1 p-2 bg-gray-50 rounded-md max-h-32 overflow-y-auto">
          {options.map((option, index) => (
            <Badge
              key={`${option}-${index}`}
              variant="secondary"
              className="pl-2 pr-1 py-1 flex items-center gap-1 text-xs"
            >
              <span>{option}</span>
              <button
                type="button"
                onClick={() => removeOption(index)}
                className="hover:bg-gray-300 rounded p-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          placeholder="输入选项，按回车添加"
          className="h-8 text-xs flex-1"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-2"
          onClick={() => addOption(inputValue)}
          disabled={!inputValue.trim()}
        >
          <Plus className="w-4 h-4" />
        </Button>
      </div>
      <p className="text-[10px] text-gray-500">支持粘贴多行文本，自动拆分为多个选项</p>
    </div>
  );
}

export function FieldConfigPanel({ fieldId, onClose, onDuplicate }: FieldConfigPanelProps) {
  const { currentProject, updateFieldDefinition, deleteField } = useAppStore();
  const [nameValue, setNameValue] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [typeValue, setTypeValue] = useState<FieldType>('text');
  const [toolValue, setToolValue] = useState('GPT-5');
  const [reasoningValue, setReasoningValue] = useState<'Low' | 'Mid' | 'High'>('Low');
  const [aiCitationsValue, setAiCitationsValue] = useState(false);
  const [optionsValue, setOptionsValue] = useState<string[]>([]);
  const [isPinnedValue, setIsPinnedValue] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const field = currentProject?.fields.find(f => f.id === fieldId);

  useEffect(() => {
    if (!field) return;
    setNameValue(field.name);
    setPromptValue(field.config?.prompt || '');
    setTypeValue(field.type);
    setToolValue(field.config?.tool || 'GPT-5');
    setReasoningValue(field.config?.reasoningEffort || 'Low');
    setAiCitationsValue(field.config?.aiCitations || false);
    setOptionsValue(field.config?.options || []);
    setIsPinnedValue(Boolean(field.isPinned));
  }, [fieldId, field]);

  if (!currentProject || !field) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      await updateFieldDefinition(fieldId, {
        name: nameValue.trim() || field.name,
        type: typeValue,
        componentType: getComponentType(typeValue),
        config: {
          ...field.config,
          tool: toolValue,
          reasoningEffort: reasoningValue,
          aiCitations: aiCitationsValue,
          prompt: promptValue,
          options: optionsValue,
        },
        isPinned: isPinnedValue,
      });
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 800);
    } catch (error) {
      console.error('保存失败:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = () => {
    if (window.confirm(`确定要删除字段 "${field.name}" 吗？`)) {
      deleteField(fieldId);
      onClose();
    }
  };

  const getComponentType = (type: FieldType): import('@/types').ComponentType => {
    switch (type) {
      case 'text':
        return 'textarea';
      case 'markdown':
        return 'markdown-editor';
      case 'image':
        return 'image-viewer';
      case 'video':
        return 'video-player';
      case 'iframe':
        return 'iframe-embed';
      case 'number':
        return 'number-input';
      case 'single-select':
        return 'select';
      case 'multi-select':
        return 'multi-select';
      case 'json':
        return 'json-editor';
      case 'assignee':
        return 'assignee-select';
      default:
        return 'input';
    }
  };

  const hasChanges =
    nameValue !== field.name ||
    promptValue !== (field.config?.prompt || '') ||
    typeValue !== field.type ||
    toolValue !== (field.config?.tool || 'GPT-5') ||
    reasoningValue !== (field.config?.reasoningEffort || 'Low') ||
    aiCitationsValue !== (field.config?.aiCitations || false) ||
    JSON.stringify(optionsValue) !== JSON.stringify(field.config?.options || []) ||
    isPinnedValue !== Boolean(field.isPinned);

  return (
    <div className="bg-white rounded-lg shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div>
          <label htmlFor="field-name" className="text-xs font-medium text-gray-700 block mb-1">
            字段名称
          </label>
          <Input
            id="field-name"
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            placeholder="例如：产品描述"
            className="h-8 text-xs"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-gray-700 block mb-1">字段类型</label>
          <Select value={typeValue} onValueChange={(v) => setTypeValue(v as FieldType)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="选择字段类型" />
            </SelectTrigger>
            <SelectContent>
              <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">信息展示</DropdownMenuLabel>
              {displayFieldTypes.map(option => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  <span className="mr-2">{option.icon}</span>
                  {option.label}
                </SelectItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-2 py-1.5 text-xs font-semibold">数据输入</DropdownMenuLabel>
              {inputFieldTypes.map(option => (
                <SelectItem key={option.value} value={option.value} className="text-xs">
                  <span className="mr-2">{option.icon}</span>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-start justify-between p-3 bg-gray-50 rounded">
          <div>
            <p className="text-xs font-medium text-gray-700">列置顶</p>
            <p className="text-[10px] text-gray-500">开启后字段固定在表格左侧，方便快速查看</p>
          </div>
          <Switch checked={isPinnedValue} onCheckedChange={(checked) => setIsPinnedValue(checked)} />
        </div>

        {(typeValue === 'single-select' || typeValue === 'multi-select') && (
          <OptionsEditor options={optionsValue} onChange={setOptionsValue} />
        )}

        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-semibold text-gray-800 border-b pb-2">AI 生成配置</h3>

          <div>
            <label htmlFor="ai-prompt" className="text-xs font-medium text-gray-700 block mb-1">
              AI Prompt
            </label>
            <Textarea
              id="ai-prompt"
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              placeholder="例如：根据[字段A]和[字段B]生成一段营销文案"
              className="text-xs min-h-[80px]"
            />
            <p className="text-[10px] text-gray-500 mt-1">使用 `[字段名称]` 引用其他字段的值。</p>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-700 block mb-1">AI 模型</label>
            <Select value={toolValue} onValueChange={setToolValue}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="GPT-5" className="text-xs">GPT-5</SelectItem>
                <SelectItem value="GPT-4" className="text-xs">GPT-4</SelectItem>
                <SelectItem value="Claude-3" className="text-xs">Claude 3</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs font-medium text-gray-700 block mb-1">推理成本</label>
            <Select value={reasoningValue} onValueChange={(v) => setReasoningValue(v as 'Low' | 'Mid' | 'High')}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Low" className="text-xs">低</SelectItem>
                <SelectItem value="Mid" className="text-xs">中</SelectItem>
                <SelectItem value="High" className="text-xs">高</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label htmlFor="ai-citations" className="text-xs font-medium text-gray-700">
              AI 引用
            </label>
            <Switch id="ai-citations" checked={aiCitationsValue} onCheckedChange={setAiCitationsValue} />
          </div>
        </div>
      </div>

      <div className="border-t p-4 space-y-3">
        <div className="space-y-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-xs h-8"
            onClick={() => onDuplicate(fieldId)}
          >
            <Copy className="w-3 h-3 mr-2" />
            复制新增
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-destructive hover:text-destructive text-xs h-8"
            onClick={handleDelete}
          >
            <Trash2 className="w-3 h-3 mr-2" />
            删除字段
          </Button>
        </div>
        <div className="flex justify-end">
          <Button
            onClick={handleSave}
            disabled={isSaving || saveSuccess || !hasChanges}
            className="h-8 text-xs w-24"
          >
            {isSaving ? '保存中...' : saveSuccess ? <Check className="w-4 h-4" /> : '保存更改'}
          </Button>
        </div>
      </div>
    </div>
  );
}
