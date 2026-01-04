/**
 * 单元格内容长度限制
 * 
 * 与 Excel 保持一致：32,767 字符
 * https://support.microsoft.com/en-us/office/excel-specifications-and-limits
 */

// ============== 限制常量 ==============

/** 单元格最大字符数（与 Excel 一致） */
export const MAX_CELL_LENGTH = 32767;

/** 警告阈值（接近限制时提醒） */
export const CELL_LENGTH_WARNING_THRESHOLD = 30000;

/** 显示截断提示的最小截断长度 */
export const MIN_TRUNCATE_NOTIFY_LENGTH = 100;

// ============== 工具函数 ==============

/**
 * 检查内容是否超过限制
 */
export function isOverLimit(value: string | null | undefined): boolean {
  if (!value) return false;
  return value.length > MAX_CELL_LENGTH;
}

/**
 * 检查内容是否接近限制
 */
export function isNearLimit(value: string | null | undefined): boolean {
  if (!value) return false;
  return value.length > CELL_LENGTH_WARNING_THRESHOLD && value.length <= MAX_CELL_LENGTH;
}

/**
 * 截断内容到最大长度
 * @returns 截断后的内容和截断信息
 */
export function truncateToLimit(value: string | null | undefined): {
  value: string;
  truncated: boolean;
  originalLength: number;
  truncatedLength: number;
} {
  if (!value) {
    return { value: '', truncated: false, originalLength: 0, truncatedLength: 0 };
  }
  
  if (value.length <= MAX_CELL_LENGTH) {
    return { value, truncated: false, originalLength: value.length, truncatedLength: 0 };
  }
  
  const truncatedValue = value.slice(0, MAX_CELL_LENGTH);
  return {
    value: truncatedValue,
    truncated: true,
    originalLength: value.length,
    truncatedLength: value.length - MAX_CELL_LENGTH,
  };
}

/**
 * 格式化字符数显示
 */
export function formatCharCount(length: number): string {
  if (length >= 1000) {
    return `${(length / 1000).toFixed(1)}k`;
  }
  return String(length);
}

/**
 * 获取长度状态
 */
export type LengthStatus = 'normal' | 'warning' | 'error';

export function getLengthStatus(value: string | null | undefined): LengthStatus {
  if (!value) return 'normal';
  if (value.length > MAX_CELL_LENGTH) return 'error';
  if (value.length > CELL_LENGTH_WARNING_THRESHOLD) return 'warning';
  return 'normal';
}

/**
 * 生成截断提示消息
 */
export function getTruncateMessage(originalLength: number, truncatedLength: number): string {
  return `内容已截断：原始 ${formatCharCount(originalLength)} 字符，已移除 ${formatCharCount(truncatedLength)} 字符（最大限制 ${formatCharCount(MAX_CELL_LENGTH)} 字符）`;
}

/**
 * 生成接近限制的警告消息
 */
export function getNearLimitMessage(currentLength: number): string {
  const remaining = MAX_CELL_LENGTH - currentLength;
  return `接近字符限制：还可输入 ${formatCharCount(remaining)} 字符`;
}
