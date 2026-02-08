'use client';

import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Code, Edit2, Check, X, ChevronsUpDown, Minimize2, AlertCircle } from 'lucide-react';

interface JsonWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * 解析 JSON 字符串，返回解析结果和错误信息
 */
function parseJsonSafely(value: string): { 
  parsed: unknown | null; 
  error: string | null;
  isValid: boolean;
} {
  if (!value || !value.trim()) {
    return { parsed: null, error: null, isValid: true };
  }
  try {
    const parsed = JSON.parse(value);
    return { parsed, error: null, isValid: true };
  } catch (e) {
    const errorMessage = e instanceof Error ? e.message : '未知错误';
    return { parsed: null, error: errorMessage, isValid: false };
  }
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
 * JSON 校验错误提示组件
 */
function JsonErrorIndicator({ error }: { error: string }) {
  // 解析错误信息，提取更友好的提示
  const friendlyError = useMemo(() => {
    // 常见错误模式匹配
    if (error.includes('Unexpected token')) {
      const match = error.match(/Unexpected token '?(.)'? at position (\d+)/i) ||
                    error.match(/Unexpected token (.)/i);
      if (match) {
        return `发现意外字符 "${match[1]}"${match[2] ? `，位置：${match[2]}` : ''}`;
      }
      return '存在意外字符，请检查 JSON 格式';
    }
    if (error.includes('Unexpected end')) {
      return 'JSON 不完整，可能缺少闭合括号或引号';
    }
    if (error.includes('Expected')) {
      return '格式不正确，请检查括号、引号和逗号';
    }
    if (error.includes('Bad control character') || error.includes('Bad string')) {
      return '字符串中包含非法字符';
    }
    return error;
  }, [error]);

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="inline-flex items-center gap-1 text-amber-600 cursor-help">
            <AlertCircle className="w-3.5 h-3.5" />
            <span className="text-xs">JSON 格式异常</span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs">
          <p className="text-xs">{friendlyError}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * JSON 编辑器组件
 * 支持格式化展示和编辑 JSON 内容
 */
export function JsonWidget({ fieldName, value, onChange, disabled = false }: JsonWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value);
  // 默认展开显示
  const [isExpanded, setIsExpanded] = useState(true);

  // 解析和校验 JSON
  const { parsed, error: parseError, isValid: isValidJson } = useMemo(() => {
    return parseJsonSafely(value);
  }, [value]);

  // 格式化 JSON（展开格式）
  const formattedJson = useMemo(() => {
    if (!value) return null;
    if (parsed !== null) {
      return JSON.stringify(parsed, null, 2);
    }
    // 无效 JSON 返回原始值
    return value;
  }, [value, parsed]);

  // 压缩 JSON（单行格式）
  const compressedJson = useMemo(() => {
    if (!value) return null;
    if (parsed !== null) {
      return JSON.stringify(parsed);
    }
    // 无效 JSON 返回原始值
    return value;
  }, [value, parsed]);

  // 编辑时的校验
  const editValidation = useMemo(() => {
    return parseJsonSafely(editValue);
  }, [editValue]);

  // 当前显示的 JSON（根据展开/收起状态）
  const displayJson = useMemo(() => {
    if (!value) return null;
    if (!isValidJson) return value; // 无效 JSON 显示原始值
    return isExpanded ? formattedJson : compressedJson;
  }, [value, isValidJson, isExpanded, formattedJson, compressedJson]);

  const handleStartEdit = () => {
    if (disabled) return;
    // 编辑时始终使用格式化版本，方便编辑
    setEditValue(formattedJson || value);
    setIsEditing(true);
  };

  const handleSave = () => {
    // 允许保存任何内容，不阻止用户
    const validation = parseJsonSafely(editValue);
    if (validation.parsed !== null) {
      // 有效 JSON：保存压缩格式（节省存储空间）
      onChange(JSON.stringify(validation.parsed));
    } else {
      // 无效 JSON：保存原始输入
      onChange(editValue);
    }
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValue(value);
    setIsEditing(false);
  };

  // 切换展开/收起
  const toggleExpand = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
              <Code className="w-4 h-4" />
              {fieldName}
            </CardTitle>
            {/* JSON 校验错误提示 */}
            {!isEditing && parseError && (
              <JsonErrorIndicator error={parseError} />
            )}
          </div>
          {!isEditing ? (
            <div className="flex items-center gap-1">
              {/* 展开/收起按钮 - 对有效 JSON 显示 */}
              {isValidJson && value && !disabled && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={toggleExpand}
                        className="h-6 px-2 text-xs text-gray-600 hover:text-gray-700 hover:bg-gray-100"
                      >
                        {isExpanded ? (
                          <>
                            <Minimize2 className="w-3 h-3 mr-1" />
                            收起
                          </>
                        ) : (
                          <>
                            <ChevronsUpDown className="w-3 h-3 mr-1" />
                            展开
                          </>
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      <p className="text-xs">{isExpanded ? '压缩为单行显示' : '展开结构化显示'}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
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
              {/* 保存按钮：始终可用，不阻止用户保存 */}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSave}
                className="h-6 w-6 p-0 text-green-600 hover:text-green-700"
                title="保存"
              >
                <Check className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancel}
                className="h-6 w-6 p-0 text-red-600 hover:text-red-700"
                title="取消"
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
                !editValidation.isValid ? 'border-amber-300 focus:border-amber-500' : ''
              }`}
              placeholder='{"key": "value"}'
            />
            {!editValidation.isValid && editValidation.error && (
              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                <AlertCircle className="w-3 h-3 flex-shrink-0" />
                <span>JSON 格式可能有误（仍可保存）</span>
              </p>
            )}
          </div>
        ) : (
          <div className="h-full overflow-auto">
            {displayJson ? (
              <JsonSyntaxHighlight json={displayJson} />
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
