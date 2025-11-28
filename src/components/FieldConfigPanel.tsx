'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Copy,
  Trash2,
  Link,
  ChevronDown,
  X,
  Plus,
  Save,
  Check
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import type { FieldDefinition, FieldType } from '@/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface FieldConfigPanelProps {
  fieldId: string;
  onClose: () => void;
  onDuplicate: (fieldId: string) => void;
}

// 字段类型分类
// 1. 信息展示渲染类组件：Text、URL、Image、Video、iFrame
// 2. 输入类或默认展示可修改类：Markdown、JSON、单选、多选、Input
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
];

const fieldTypeOptions: { value: FieldType; label: string; icon: string }[] = [
  ...displayFieldTypes,
  ...inputFieldTypes,
];

// 选项编辑器组件 - 用于单选/多选字段的选项配置
interface OptionsEditorProps {
  options: string[];
  onChange: (options: string[]) => void;
}

function OptionsEditor({ options, onChange }: OptionsEditorProps) {
  const [inputValue, setInputValue] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // 添加单个选项
  const addOption = (value: string) => {
    const trimmed = value.trim();
    if (trimmed && !options.includes(trimmed)) {
      onChange([...options, trimmed]);
    }
    setInputValue('');
  };

  // 处理输入框键盘事件
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isComposing) {
      e.preventDefault();
      addOption(inputValue);
    }
  };

  // 处理粘贴事件 - 支持批量粘贴换行文本
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    // 检查是否包含换行符
    if (pastedText.includes('\n')) {
      e.preventDefault();
      const newOptions = pastedText
        .split(/[\r\n]+/)
        .map(s => s.trim())
        .filter(s => s && !options.includes(s));
      if (newOptions.length > 0) {
        onChange([...options, ...newOptions]);
      }
      setInputValue('');
    }
  };

  // 删除选项
  const removeOption = (index: number) => {
    const newOptions = [...options];
    newOptions.splice(index, 1);
    onChange(newOptions);
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-gray-700 block">选项配置</label>
      
      {/* 已有选项列表 */}
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1 p-2 bg-gray-50 rounded-md max-h-32 overflow-y-auto">
          {options.map((option, index) => (
            <Badge
              key={index}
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

      {/* 添加选项输入框 */}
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
      
      <p className="text-[10px] text-gray-500">
        支持批量粘贴：粘贴多行文本自动识别为多个选项
      </p>
    </div>
  );
}

export function FieldConfigPanel({ fieldId, onClose, onDuplicate }: FieldConfigPanelProps) {
  const { currentProject, updateFieldDefinition, deleteField } = useAppStore();
  
  // 本地状态 - 用于编辑
  const [nameValue, setNameValue] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [typeValue, setTypeValue] = useState<FieldType>('text');
  const [toolValue, setToolValue] = useState('GPT-5');
  const [reasoningValue, setReasoningValue] = useState<'Low' | 'Mid' | 'High'>('Low');
  const [aiCitationsValue, setAiCitationsValue] = useState(false);
  const [optionsValue, setOptionsValue] = useState<string[]>([]);
  
  // UI 状态
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const field = currentProject?.fields.find(f => f.id === fieldId);

  // 当 fieldId 改变时，从全局状态同步数据到本地状态
  useEffect(() => {
    if (field) {
      setNameValue(field.name);
      setPromptValue(field.config?.prompt || '');
      setTypeValue(field.type);
      setToolValue(field.config?.tool || 'GPT-5');
      setReasoningValue(field.config?.reasoningEffort || 'Low');
      setAiCitationsValue(field.config?.aiCitations || false);
      setOptionsValue(field.config?.options || []);
    }
  }, [fieldId, field]); // 依赖 fieldId 和 field

  if (!currentProject || !field) return null;

  // 保存更改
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
        }
      });
      
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose(); // 保存成功后关闭
      }, 1000);
    } catch (error) {
      console.error('保存失败:', error);
    } finally {
      setIsSaving(false);
    }
  };

  // 删除字段
  const handleDelete = () => {
    if (window.confirm(`确定要删除字段 "${field.name}" 吗？`)) {
      deleteField(fieldId);
      onClose();
    }
  };

  // 获取 componentType
  const getComponentType = (type: FieldType): import('@/types').ComponentType => {
    switch (type) {
      case 'text': return 'textarea';
      case 'markdown': return 'markdown-editor';
      case 'image': return 'image-viewer';
      case 'video': return 'video-player';
      case 'iframe': return 'iframe-embed';
      case 'number': return 'number-input';
      case 'single-select': return 'select';
      case 'multi-select': return 'multi-select';
      default: return 'input';
    }
  };

  // 检查是否有未保存的更改
  const hasChanges = 
    nameValue !== field.name ||
    promptValue !== (field.config?.prompt || '') ||
    typeValue !== field.type ||
    toolValue !== (field.config?.tool || 'GPT-5') ||
    reasoningValue !== (field.config?.reasoningEffort || 'Low') ||
    aiCitationsValue !== (field.config?.aiCitations || false) ||
    JSON.stringify(optionsValue) !== JSON.stringify(field.config?.options || []);

  return (
    <div className="p-4 bg-white rounded-lg shadow-xl w-full max-w-md">
      <div className="space-y-4">
        {/* 字段名称 */}
        <div>
          <label htmlFor="field-name" className="text-xs font-medium text-gray-700 block mb-1">字段名称</label>
          <Input
            id="field-name"
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            placeholder="例如：产品描述"
            className="h-8 text-xs"
          />
        </div>

        {/* 字段类型 */}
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

        {/* 选项配置 - 仅对单选/多选显示 */}
        {(typeValue === 'single-select' || typeValue === 'multi-select') && (
          <OptionsEditor options={optionsValue} onChange={setOptionsValue} />
        )}

        {/* AI 生成配置 */}
        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-semibold text-gray-800 border-b pb-2">AI 生成配置</h3>
          
          {/* AI Prompt */}
          <div>
            <label htmlFor="ai-prompt" className="text-xs font-medium text-gray-700 block mb-1">AI Prompt</label>
            <Textarea
              id="ai-prompt"
              value={promptValue}
              onChange={(e) => setPromptValue(e.target.value)}
              placeholder="例如：根据[字段A]和[字段B]生成一段营销文案"
              className="text-xs min-h-[80px]"
            />
            <p className="text-[10px] text-gray-500 mt-1">
              使用 `[字段名称]` 引用其他字段的值。
            </p>
          </div>

          {/* AI 模型 */}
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

          {/* 推理成本 */}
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

          {/* AI 引用 */}
          <div className="flex items-center justify-between pt-1">
            <label htmlFor="ai-citations" className="text-xs font-medium text-gray-700">
              AI 引用
            </label>
            <Switch
              id="ai-citations"
              checked={aiCitationsValue}
              onCheckedChange={setAiCitationsValue}
            />
          </div>
        </div>

        {/* 操作按钮 */}
        <div className="space-y-2 pt-3">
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
      </div>

      {/* 保存按钮 */}
      <div className="mt-6 flex justify-end">
        <Button onClick={handleSave} disabled={isSaving || saveSuccess} className="h-8 text-xs w-20">
          {isSaving ? '保存中...' : saveSuccess ? <Check className="w-4 h-4" /> : '保存更改'}
        </Button>
      </div>
    </div>
  );
}
