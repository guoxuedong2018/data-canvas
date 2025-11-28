'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Pin,
  EyeOff,
  Copy,
  Trash2,
  Link,
  Settings2,
  ChevronDown,
  AlertCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAppStore } from '@/lib/store';
import type { FieldDefinition, FieldType } from '@/types';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface FieldConfigPanelProps {
  fieldId: string;
  onClose: () => void;
}

const fieldTypeOptions: { value: FieldType; label: string; icon: string }[] = [
  { value: 'auto', label: 'Auto', icon: '⚡' },
  { value: 'text', label: 'Text', icon: '📝' },
  { value: 'markdown', label: 'Markdown', icon: '📄' },
  { value: 'file', label: 'File', icon: '📁' },
  { value: 'number', label: 'Number', icon: '#' },
  { value: 'collection', label: 'Collection', icon: '📚' },
  { value: 'single-select', label: 'Single Select', icon: '◎' },
  { value: 'multi-select', label: 'Multi Select', icon: '☑' },
  { value: 'url', label: 'URL', icon: '🔗' },
  { value: 'image', label: 'Image', icon: '🖼️' },
  { value: 'video', label: 'Video', icon: '🎥' },
  { value: 'iframe', label: 'iFrame', icon: '📺' },
  { value: 'reference', label: 'Reference', icon: '↗' },
  { value: 'json', label: 'JSON', icon: '{}' },
  { value: 'hub', label: 'Hub', icon: '⚙' },
  { value: 'page-splitter', label: 'Page Splitter', icon: '📄' },
];

export function FieldConfigPanel({ fieldId, onClose }: FieldConfigPanelProps) {
  const { currentProject, updateFieldDefinition, deleteField, toggleFieldVisibility } = useAppStore();
  const [nameValue, setNameValue] = useState('');
  const [keyValue, setKeyValue] = useState('');
  const [keyError, setKeyError] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const typeUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const promptUpdateTimer = useRef<NodeJS.Timeout | null>(null);
  const nameUpdateTimer = useRef<NodeJS.Timeout | null>(null);

  if (!currentProject) return null;

  const field = currentProject.fields.find(f => f.id === fieldId);
  if (!field) return null;

  // 初始化name、key值和prompt值
  useEffect(() => {
    setNameValue(field.name || '');
    setKeyValue(field.key || '');
    setPromptValue(field.config?.prompt || '');
  }, [field.name, field.key, field.config?.prompt]);

  const reasoningLevels: Array<'Low' | 'Mid' | 'High'> = ['Low', 'Mid', 'High'];

  // 验证key格式：只允许字母、数字、下划线
  const validateKey = (key: string): boolean => {
    if (!key) return true; // 允许为空
    const regex = /^[a-zA-Z0-9_]+$/;
    return regex.test(key);
  };

  // 处理name输入（支持中文IME）
  const handleNameChange = (newName: string) => {
    setNameValue(newName);
    
    // 如果正在使用中文输入法组合,不触发更新
    if (isComposing) return;

    if (nameUpdateTimer.current) {
      clearTimeout(nameUpdateTimer.current);
    }

    nameUpdateTimer.current = setTimeout(() => {
      updateFieldDefinition(fieldId, { name: newName });
    }, 300);
  };

  // 处理key输入
  const handleKeyChange = (newKey: string) => {
    setKeyValue(newKey);
    if (!validateKey(newKey)) {
      setKeyError('只能包含字母、数字和下划线');
    } else {
      setKeyError('');
      updateFieldDefinition(fieldId, { key: newKey });
    }
  };

  // 防抖更新prompt
  const handlePromptChange = (newPrompt: string) => {
    setPromptValue(newPrompt);
    
    if (promptUpdateTimer.current) {
      clearTimeout(promptUpdateTimer.current);
    }

    promptUpdateTimer.current = setTimeout(() => {
      updateFieldDefinition(fieldId, {
        config: { ...field.config, prompt: newPrompt }
      });
    }, 500);
  };

  // 防抖更新Type字段
  const handleTypeChange = useCallback((newType: import('@/types').FieldType) => {
    // 清除之前的定时器
    if (typeUpdateTimer.current) {
      clearTimeout(typeUpdateTimer.current);
    }

    // 设置新的定时器,300ms后执行更新
    typeUpdateTimer.current = setTimeout(() => {
      // Map field type to component type
      let componentType: import('@/types').ComponentType = 'input';
      switch (newType) {
        case 'text':
          componentType = 'textarea';
          break;
        case 'markdown':
          componentType = 'markdown-editor';
          break;
        case 'image':
          componentType = 'image-viewer';
          break;
        case 'video':
          componentType = 'video-player';
          break;
        case 'iframe':
          componentType = 'iframe-embed';
          break;
        case 'number':
          componentType = 'number-input';
          break;
        case 'single-select':
          componentType = 'select';
          break;
        case 'multi-select':
          componentType = 'multi-select';
          break;
        default:
          componentType = 'input';
      }
      updateFieldDefinition(fieldId, {
        type: newType,
        componentType: componentType
      });
    }, 300);
  }, [fieldId, updateFieldDefinition]);

  return (
    <div className="fixed right-0 top-0 bottom-0 w-96 bg-white border-l border-gray-200 flex flex-col shadow-lg">
      {/* Header */}
      <div className="p-4 border-b border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 flex-1">
            <Link className="w-4 h-4 text-gray-500" />
            <Input
              value={nameValue}
              onChange={(e) => handleNameChange(e.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={(e) => {
                setIsComposing(false);
                // 组合输入结束后立即更新
                handleNameChange((e.target as HTMLInputElement).value);
              }}
              className="h-8 font-medium border-0 shadow-none focus-visible:ring-0 px-0"
              placeholder="字段名称"
            />
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
              <Copy className="w-3 h-3" />
            </Button>
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
              <Settings2 className="w-3 h-3" />
            </Button>
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500 mb-1 block">字段Key (可选)</label>
          <div className="relative">
            <Input
              value={keyValue}
              onChange={(e) => handleKeyChange(e.target.value)}
              className="h-7 text-xs"
              placeholder="例如: user_name (只能包含字母、数字、下划线)"
            />
            {keyError && (
              <div className="flex items-center gap-1 text-xs text-red-600 mt-1">
                <AlertCircle className="w-3 h-3" />
                <span>{keyError}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Type Selector */}
        <div>
          <label className="text-xs font-medium text-gray-700 mb-2 block">Type</label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="w-full justify-between">
                <div className="flex items-center gap-2">
                  <span>{fieldTypeOptions.find(t => t.value === field.type)?.icon}</span>
                  <span className="text-sm">{fieldTypeOptions.find(t => t.value === field.type)?.label || 'Select type'}</span>
                </div>
                <ChevronDown className="w-4 h-4 text-gray-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56">
              <div className="p-2">
                <Input placeholder="Search" className="h-8 text-xs" />
              </div>
              <DropdownMenuSeparator />
              {fieldTypeOptions.map(option => (
                <DropdownMenuItem
                  key={option.value}
                  onClick={() => handleTypeChange(option.value)}
                  className="cursor-pointer"
                >
                  <span className="mr-2">{option.icon}</span>
                  <span>{option.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Tool Selection */}
        <div>
          <label className="text-xs font-medium text-gray-700 mb-2 block">Tool</label>
          <Select
            value={field.config?.tool || 'GPT-5'}
            onValueChange={(value) =>
              updateFieldDefinition(fieldId, {
                config: { ...field.config, tool: value }
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="GPT-5">GPT-5</SelectItem>
              <SelectItem value="GPT-4">GPT-4</SelectItem>
              <SelectItem value="Claude">Claude</SelectItem>
              <SelectItem value="Gemini">Gemini</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Reasoning Effort */}
        <div>
          <label className="text-xs font-medium text-gray-700 mb-2 block">
            Reasoning Effort
          </label>
          <div className="flex gap-1">
            {reasoningLevels.map(level => (
              <Button
                key={level}
                variant={field.config?.reasoningEffort === level ? 'default' : 'outline'}
                size="sm"
                className="flex-1 text-xs"
                onClick={() =>
                  updateFieldDefinition(fieldId, {
                    config: { ...field.config, reasoningEffort: level }
                  })
                }
              >
                {level}
              </Button>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-gray-500 mt-1 px-1">
            <span>Min</span>
            <span>Mid</span>
            <span>High</span>
          </div>
        </div>

        {/* AI Citations */}
        <div className="flex items-center justify-between py-2">
          <label className="text-xs font-medium text-gray-700">AI citations</label>
          <Switch
            checked={field.config?.aiCitations || false}
            onCheckedChange={(checked) =>
              updateFieldDefinition(fieldId, {
                config: { ...field.config, aiCitations: checked }
              })
            }
          />
        </div>

        {/* Inputs */}
        <div>
          <label className="text-xs font-medium text-gray-700 mb-2 block">Inputs</label>
          <Button variant="outline" size="sm" className="w-full justify-between text-xs">
            <span className="text-gray-500">Select inputs</span>
            <ChevronDown className="w-3 h-3" />
          </Button>
        </div>

        {/* Prompt */}
        <div>
          <label className="text-xs text-gray-500 mb-2 block">
            Set a prompt (Press @ to mention an input)
          </label>
          <Textarea
            value={promptValue}
            onChange={(e) => handlePromptChange(e.target.value)}
            className="min-h-[100px] text-xs"
            placeholder="Enter prompt..."
          />
        </div>

        {/* Divider */}
        <div className="border-t border-gray-200 my-2" />

        {/* Actions */}
        <div className="space-y-1">
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              // TODO: 实现排序功能
              console.log('Sort ascending');
            }}
          >
            <ArrowUp className="w-3 h-3 mr-2" />
            Sort ascending
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              // TODO: 实现排序功能
              console.log('Sort descending');
            }}
          >
            <ArrowDown className="w-3 h-3 mr-2" />
            Sort descending
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              // TODO: 实现固定字段功能
              console.log('Pin field');
            }}
          >
            <Pin className="w-3 h-3 mr-2" />
            Pin
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              toggleFieldVisibility(fieldId);
              onClose();
            }}
          >
            <EyeOff className="w-3 h-3 mr-2" />
            Hide from view
          </Button>
        </div>

        {/* Divider */}
        <div className="border-t border-gray-200 my-2" />

        {/* Copy & Delete */}
        <div className="space-y-1">
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              navigator.clipboard.writeText(fieldId);
              // 可以添加toast提示
            }}
          >
            <Copy className="w-3 h-3 mr-2" />
            Copy property ID
          </Button>
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-full justify-start text-xs h-8"
            onClick={() => {
              const slug = field.name.toLowerCase().replace(/\s+/g, '-');
              navigator.clipboard.writeText(slug);
            }}
          >
            <Copy className="w-3 h-3 mr-2" />
            Copy property slug
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-xs h-8 text-red-600 hover:text-red-700 hover:bg-red-50"
            onClick={() => {
              // 直接删除，不再弹出确认框
              deleteField(fieldId);
              onClose();
            }}
          >
            <Trash2 className="w-3 h-3 mr-2" />
            Delete Property
          </Button>
        </div>
      </div>
    </div>
  );
}
