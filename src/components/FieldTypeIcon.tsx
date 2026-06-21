'use client';

/**
 * 字段类型图标组件
 * 
 * 统一的字段类型图标映射，使用 lucide-react 图标
 * 用于 FieldConfigPanel、AddFieldDialog、TableView 表头等
 */

import {
  Type,
  Link,
  Image,
  Images,
  Video,
  Music,
  Globe,
  FileText,
  Braces,
  CircleDot,
  CheckSquare,
  Hash,
  User,
  FileCode,
  Paperclip,
  MousePointerClick,
} from 'lucide-react';
import type { FieldType } from '@/types';

// 图标大小类型
type IconSize = 'sm' | 'md' | 'lg';

// 图标大小映射
const iconSizeMap: Record<IconSize, string> = {
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
};

interface FieldTypeIconProps {
  type: FieldType;
  size?: IconSize;
  className?: string;
}

/**
 * 字段类型图标组件
 */
export function FieldTypeIcon({ type, size = 'md', className = '' }: FieldTypeIconProps) {
  const sizeClass = iconSizeMap[size];
  const baseClass = `${sizeClass} ${className}`.trim();
  
  switch (type) {
    // 展示类
    case 'text':
      return <Type className={`${baseClass} text-gray-500`} />;
    case 'url':
      return <Link className={`${baseClass} text-blue-500`} />;
    case 'image':
      return <Image className={`${baseClass} text-green-500`} />;
    case 'images':
      return <Images className={`${baseClass} text-green-600`} />;
    case 'video':
      return <Video className={`${baseClass} text-purple-500`} />;
    case 'audio':
      return <Music className={`${baseClass} text-orange-500`} />;
    case 'iframe':
      return <Globe className={`${baseClass} text-cyan-500`} />;
    case 'html':
      return <FileCode className={`${baseClass} text-orange-600`} />;

    // 输入类
    case 'markdown':
      return <FileText className={`${baseClass} text-indigo-500`} />;
    case 'json':
      return <Braces className={`${baseClass} text-amber-600`} />;
    case 'single-select':
      return <CircleDot className={`${baseClass} text-violet-500`} />;
    case 'multi-select':
      return <CheckSquare className={`${baseClass} text-teal-500`} />;
    case 'number':
      return <Hash className={`${baseClass} text-rose-500`} />;
    case 'assignee':
      return <User className={`${baseClass} text-sky-500`} />;
    case 'attachment':
      return <Paperclip className={`${baseClass} text-amber-500`} />;
    case 'button':
      return <MousePointerClick className={`${baseClass} text-fuchsia-500`} />;

    default:
      return <Type className={`${baseClass} text-gray-400`} />;
  }
}

// ============= 字段类型选项配置（统一定义） =============

interface FieldTypeOption {
  value: FieldType;
  label: string;
}

/**
 * 展示类字段类型
 */
export const displayFieldTypes: FieldTypeOption[] = [
  { value: 'text', label: 'Text' },
  { value: 'url', label: 'URL' },
  { value: 'image', label: 'Image' },
  { value: 'images', label: 'Image Gallery' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'iframe', label: 'iFrame' },
  { value: 'html', label: 'HTML' },
];

/**
 * 输入类字段类型
 */
export const inputFieldTypes: FieldTypeOption[] = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'json', label: 'JSON' },
  { value: 'single-select', label: 'Single Select' },
  { value: 'multi-select', label: 'Multi Select' },
  { value: 'number', label: 'Number' },
  { value: 'attachment', label: 'Attachment' },
  { value: 'assignee', label: 'Assignee' },
];

/**
 * 动作类字段类型（触发工作流等）
 */
export const actionFieldTypes: FieldTypeOption[] = [
  { value: 'button', label: 'Button（工作流）' },
];

/**
 * 所有字段类型
 */
export const allFieldTypes: FieldTypeOption[] = [
  ...displayFieldTypes,
  ...inputFieldTypes,
  ...actionFieldTypes,
];
