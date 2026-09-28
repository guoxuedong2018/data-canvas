/**
 * 文件类型工具库
 * 提供文件类型检测、图标映射、预览能力判断
 */

import {
  FileArchive,
  FileCode,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  Music,
  Video,
} from 'lucide-react';

// ============= 文件类型分类 =============

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'archive'
  | 'code'
  | 'text'
  | 'unknown';

/** 可内嵌预览的类型 */
export type PreviewableCategory = 'image' | 'video' | 'audio' | 'pdf';

interface FileCategoryConfig {
  mimePatterns: RegExp[];
  extensions: string[];
  icon: LucideIcon;
  label: string;
  maxSize: number; // bytes
  canPreview: boolean;
}

export const FILE_CATEGORIES: Record<FileCategory, FileCategoryConfig> = {
  image: {
    mimePatterns: [/^image\//],
    extensions: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'],
    icon: ImageIcon,
    label: '图片',
    maxSize: 10 * 1024 * 1024,
    canPreview: true,
  },
  video: {
    mimePatterns: [/^video\//],
    extensions: ['.mp4', '.webm', '.mov', '.avi'],
    icon: Video,
    label: '视频',
    maxSize: 200 * 1024 * 1024,
    canPreview: true,
  },
  audio: {
    mimePatterns: [/^audio\//],
    extensions: ['.mp3', '.wav', '.ogg', '.m4a', '.flac'],
    icon: Music,
    label: '音频',
    maxSize: 50 * 1024 * 1024,
    canPreview: true,
  },
  pdf: {
    mimePatterns: [/^application\/pdf/],
    extensions: ['.pdf'],
    icon: FileText,
    label: 'PDF',
    maxSize: 50 * 1024 * 1024,
    canPreview: true,
  },
  document: {
    mimePatterns: [
      /application\/(msword|vnd\.openxmlformats.*wordprocessing|vnd\.ms-word|rtf)/,
      /application\/vnd\.openxmlformats.*presentation/,
      /application\/vnd\.ms-powerpoint/,
    ],
    extensions: ['.doc', '.docx', '.ppt', '.pptx', '.rtf', '.odt', '.odp'],
    icon: FileText,
    label: '文档',
    maxSize: 50 * 1024 * 1024,
    canPreview: false,
  },
  spreadsheet: {
    mimePatterns: [/application\/(vnd\.openxmlformats.*spreadsheet|vnd\.ms-excel)/, /text\/csv/],
    extensions: ['.xls', '.xlsx', '.csv', '.ods', '.tsv'],
    icon: FileSpreadsheet,
    label: '表格',
    maxSize: 50 * 1024 * 1024,
    canPreview: false,
  },
  archive: {
    mimePatterns: [/application\/(zip|x-rar|x-7z|x-tar|gzip|x-bzip2)/],
    extensions: ['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.tar.gz', '.tgz'],
    icon: FileArchive,
    label: '压缩包',
    maxSize: 200 * 1024 * 1024,
    canPreview: false,
  },
  code: {
    mimePatterns: [/application\/(json|xml|javascript|typescript)/, /text\/(javascript|typescript|html|css|xml)/],
    extensions: [
      '.json',
      '.xml',
      '.html',
      '.css',
      '.js',
      '.ts',
      '.jsx',
      '.tsx',
      '.py',
      '.java',
      '.go',
      '.rs',
      '.c',
      '.cpp',
      '.h',
      '.sh',
      '.yaml',
      '.yml',
      '.toml',
      '.sql',
      '.md',
    ],
    icon: FileCode,
    label: '代码',
    maxSize: 10 * 1024 * 1024,
    canPreview: false,
  },
  text: {
    mimePatterns: [/^text\/plain/],
    extensions: ['.txt', '.log', '.ini', '.conf', '.cfg'],
    icon: FileText,
    label: '文本',
    maxSize: 10 * 1024 * 1024,
    canPreview: false,
  },
  unknown: {
    mimePatterns: [],
    extensions: [],
    icon: FileIcon,
    label: '文件',
    maxSize: 50 * 1024 * 1024,
    canPreview: false,
  },
};

// ============= 附件数据结构 =============

export interface AttachmentItem {
  url: string;
  key?: string; // 存储对象 key（存储驱动相对路径，用于服务端定位/删除）
  name: string;
  size: number;
  type: string; // MIME type
  uploadedAt: string; // ISO string
}

// ============= 工具函数 =============

/**
 * 通过 MIME 类型或文件名检测文件分类
 */
export function detectFileCategory(input: File | string): FileCategory {
  let mime = '';
  let name = '';

  if (input instanceof File) {
    mime = input.type;
    name = input.name;
  } else {
    name = input;

    // 先检测是否为 MIME 类型字符串（如 "image/jpeg"、"application/vnd.openxmlformats..."）
    // MIME 格式: type/subtype，type 由字母组成
    if (/^[a-z]+\/[a-z0-9.+\-]+$/i.test(input)) {
      for (const [category, config] of Object.entries(FILE_CATEGORIES)) {
        if (category === 'unknown') continue;
        if (config.mimePatterns.some((p) => p.test(input))) {
          return category as FileCategory;
        }
      }
    }

    // 再按文件扩展名推断
    const ext = getExtension(input);
    for (const [category, config] of Object.entries(FILE_CATEGORIES)) {
      if (category === 'unknown') continue;
      if (config.extensions.includes(ext)) {
        return category as FileCategory;
      }
    }
    return 'unknown';
  }

  // 优先用 MIME
  for (const [category, config] of Object.entries(FILE_CATEGORIES)) {
    if (category === 'unknown') continue;
    if (config.mimePatterns.some((p) => p.test(mime))) {
      return category as FileCategory;
    }
  }

  // 兜底用后缀
  const ext = getExtension(name);
  for (const [category, config] of Object.entries(FILE_CATEGORIES)) {
    if (category === 'unknown') continue;
    if (config.extensions.includes(ext)) {
      return category as FileCategory;
    }
  }

  return 'unknown';
}

/**
 * 获取文件图标组件
 */
export function getFileIcon(input: File | string): LucideIcon {
  const category = detectFileCategory(input);
  return FILE_CATEGORIES[category].icon;
}

/**
 * 判断文件是否可内嵌预览
 */
export function canPreviewFile(input: File | string): boolean {
  const category = detectFileCategory(input);
  return FILE_CATEGORIES[category].canPreview;
}

/**
 * 格式化文件大小
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0)} ${units[i]}`;
}

/**
 * 获取文件扩展名（含 .）
 */
function getExtension(name: string): string {
  // 移除 URL query/hash
  const clean = name.split('?')[0].split('#')[0];
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.substring(dot).toLowerCase() : '';
}

/**
 * 生成所有支持的 accept 字符串
 */
export function getAllAcceptString(): string {
  const exts: string[] = [];
  for (const [key, config] of Object.entries(FILE_CATEGORIES)) {
    if (key === 'unknown') continue;
    exts.push(...config.extensions);
  }
  return exts.join(',');
}

/**
 * 解析附件字段值
 * 支持 JSON 数组字符串、单个 JSON 对象字符串
 */
export function parseAttachmentValue(value: string): AttachmentItem[] {
  if (!value || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object' && parsed.url) return [parsed];
    return [];
  } catch {
    return [];
  }
}

/**
 * 序列化附件列表为字段值
 */
export function serializeAttachmentValue(items: AttachmentItem[], multiple: boolean): string {
  if (items.length === 0) return '';
  if (!multiple) return JSON.stringify(items[0]);
  return JSON.stringify(items);
}
