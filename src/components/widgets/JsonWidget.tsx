'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Code, Edit2, Check, X, Wand2 } from 'lucide-react';

interface JsonWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * JSON 语法高亮渲染
 */
function JsonSyntaxHighlight({ json }: { json: string }) {
  const highlighted = useMemo(() => {
    if (!json) return null;
    
    // 简单的 JSON 语法高亮正则替换
    const syntaxHighlight = (str: string) => {
      // 转义 HTML
      str = str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      
      // 匹配 JSON 各部分并添加颜色
      return str.replace(
        /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
        (match) => {
          let cls = 'text-orange-600'; // number
          if (/^"/.test(match)) {
            if (/:$/.test(match)) {
              cls = 'text-blue-600 font-medium'; // key
              match = match.slice(0, -1) + '<span class="text-gray-600">:</span>';
            } else {
              cls = 'text-green-600'; // string
            }
          } else if (/true|false/.test(match)) {
            cls = 'text-purple-600'; // boolean
          } else if (/null/.test(match)) {
            cls = 'text-gray-500'; // null
          }
          return `<span class="${cls}">${match}</span>`;
        }
      );
    };
    
    return syntaxHighlight(json);
  }, [json]);

  if (!highlighted) return null;
  
  return (
    <pre 
      className="text-xs font-mono whitespace-pre-wrap break-words bg-gray-50 p-3 rounded-md m-0 leading-relaxed"
      // Security: HTML is safe - generated from syntaxHighlight() which escapes all user input
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: highlighted }}
    />
  );
}

/**
 * JSON 编辑器组件
 * 支持格式化展示和编辑 JSON 内容
 */
export function JsonWidget({ fieldName, value, onChange, disabled = false }: JsonWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);

  // 格式化 JSON 用于展示
  const formattedJson = useMemo(() => {
    if (!value) return null;
    try {
      const parsed = JSON.parse(value);
      return JSON.stringify(parsed, null, 2);
    } catch {
      // 如果不是有效 JSON，返回原始值
      return value;
    }
  }, [value]);

  // 检查是否为有效 JSON
  const isValidJson = useMemo(() => {
    if (!editValue) return true;
    try {
      JSON.parse(editValue);
      return true;
    } catch {
      return false;
    }
  }, [editValue]);

  const handleStartEdit = () => {
    if (disabled) return;
    setEditValue(formattedJson || value);
    setIsEditing(true);
  };

  const handleSave = () => {
    if (isValidJson) {
      // 保存时压缩 JSON
      try {
        const parsed = JSON.parse(editValue);
        onChange(JSON.stringify(parsed));
      } catch {
        onChange(editValue);
      }
      setIsEditing(false);
    }
  };

  const handleCancel = () => {
    setEditValue(value);
    setIsEditing(false);
  };

  // 检查 JSON 是否已经格式化（包含换行符）
  const isCompressed = useMemo(() => {
    if (!value) return false;
    try {
      JSON.parse(value);
      // 如果没有换行符，认为是压缩的
      return !value.includes('\n');
    } catch {
      return false;
    }
  }, [value]);

  // 一键格式化并保存
  const handleFormatAndSave = () => {
    if (formattedJson) {
      onChange(formattedJson);
    }
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <Code className="w-4 h-4" />
            {fieldName}
          </CardTitle>
          {!isEditing ? (
            <div className="flex items-center gap-1">
              {isCompressed && !disabled && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleFormatAndSave}
                  className="h-6 px-2 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                  title="格式化 JSON"
                >
                  <Wand2 className="w-3 h-3 mr-1" />
                  格式化
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleStartEdit}
                className="h-6 w-6 p-0"
                disabled={disabled}
              >
                <Edit2 className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSave}
                disabled={!isValidJson}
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
      <CardContent className="flex-1 min-h-0 overflow-hidden">
        {isEditing ? (
          <div className="h-full flex flex-col">
            <Textarea
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className={`flex-1 resize-none font-mono text-xs ${
                !isValidJson ? 'border-red-300 focus:border-red-500' : ''
              }`}
              placeholder='{"key": "value"}'
            />
            {!isValidJson && (
              <p className="text-xs text-red-500 mt-1">JSON 格式无效</p>
            )}
          </div>
        ) : (
          <div className="h-full overflow-auto">
            {formattedJson ? (
              <JsonSyntaxHighlight json={formattedJson} />
            ) : (
              <div className="text-gray-400 text-sm italic flex items-center justify-center h-full">
                暂无 JSON 数据
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
