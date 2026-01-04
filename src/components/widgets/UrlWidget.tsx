'use client';

import { useState, useMemo } from 'react';
import { Link2, Edit2, Check, X, ExternalLink } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';

/**
 * 链接数据结构
 * 支持两种格式:
 * 1. 纯字符串 URL
 * 2. JSON 对象 { text: string, url: string }
 */
interface LinkData {
  text: string;  // 显示文本
  url: string;   // 链接地址
}

interface UrlWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * 解析链接值，支持纯 URL 和 { text, url } 格式
 */
function parseLinkValue(value: string): LinkData {
  if (!value) {
    return { text: '', url: '' };
  }

  // 尝试解析 JSON 格式 { text, url }
  if (value.startsWith('{') && value.endsWith('}')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed.text === 'string' && typeof parsed.url === 'string') {
        return { text: parsed.text, url: parsed.url };
      }
    } catch {
      // JSON 解析失败，当作普通字符串处理
    }
  }

  // 普通字符串 URL
  return { text: value, url: value };
}

/**
 * 将链接数据序列化为存储格式
 * - 如果文本和 URL 相同，存储为纯字符串
 * - 如果不同，存储为 JSON 对象
 */
function serializeLinkValue(data: LinkData): string {
  if (!data.url) {
    return '';
  }
  // 如果显示文本和 URL 相同（或文本为空），只存储 URL
  if (!data.text || data.text === data.url) {
    return data.url;
  }
  // 显示文本和 URL 不同，存储为 JSON
  return JSON.stringify({ text: data.text, url: data.url });
}

export function UrlWidget({ fieldName, value, onChange, disabled = false }: UrlWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  
  // 解析当前值
  const linkData = useMemo(() => parseLinkValue(value), [value]);
  
  // 编辑状态
  const [editText, setEditText] = useState(linkData.text);
  const [editUrl, setEditUrl] = useState(linkData.url);

  const handleStartEdit = () => {
    if (disabled) return;
    const data = parseLinkValue(value);
    setEditText(data.text);
    setEditUrl(data.url);
    setIsEditing(true);
  };

  const handleSave = () => {
    const newValue = serializeLinkValue({ text: editText, url: editUrl });
    onChange(newValue);
    setIsEditing(false);
  };

  const handleCancel = () => {
    const data = parseLinkValue(value);
    setEditText(data.text);
    setEditUrl(data.url);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      handleSave();
    } else if (e.key === 'Escape') {
      handleCancel();
    }
  };

  // 验证是否为有效 URL
  const isValidUrl = (url: string) => {
    if (!url) return false;
    try {
      new URL(url);
      return true;
    } catch {
      // 尝试添加 https:// 前缀
      try {
        new URL(`https://${url}`);
        return true;
      } catch {
        return false;
      }
    }
  };

  // 获取显示文本（优先使用自定义文本，否则截断显示 URL）
  const getDisplayText = (data: LinkData) => {
    // 有自定义显示文本且与 URL 不同
    if (data.text && data.text !== data.url) {
      return data.text;
    }
    // 截断显示 URL
    if (!data.url) return '';
    try {
      const parsed = new URL(data.url.startsWith('http') ? data.url : `https://${data.url}`);
      return parsed.hostname + (parsed.pathname !== '/' ? parsed.pathname : '');
    } catch {
      return data.url;
    }
  };

  // 获取可点击的完整 URL
  const getFullUrl = (url: string) => {
    if (!url) return '';
    return url.startsWith('http') ? url : `https://${url}`;
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <Link2 className="w-4 h-4" />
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
      <CardContent className="flex-1 min-h-0 flex items-center">
        {isEditing ? (
          <div className="w-full space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="link-text" className="text-xs text-gray-500">
                文本
              </Label>
              <Input
                id="link-text"
                type="text"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full"
                placeholder="显示文本（可选）"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="link-url" className="text-xs text-gray-500">
                链接
              </Label>
              <Input
                id="link-url"
                type="url"
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full"
                placeholder="https://example.com"
                autoFocus
              />
            </div>
          </div>
        ) : (
          <div className="w-full">
            {linkData.url ? (
              isValidUrl(linkData.url) ? (
                <a
                  href={getFullUrl(linkData.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-blue-600 hover:text-blue-800 hover:underline transition-colors group"
                >
                  <span className="truncate flex-1">{getDisplayText(linkData)}</span>
                  <ExternalLink className="w-4 h-4 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                </a>
              ) : (
                <span className="text-gray-600 break-all">{linkData.text || linkData.url}</span>
              )
            ) : (
              <span className="text-gray-400 italic text-sm">暂无链接</span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
