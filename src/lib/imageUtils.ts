/**
 * 图片处理工具函数
 * 支持 Base64 格式检测、URL 标准化等
 */

// Base64 图片大小限制 (5MB)
export const BASE64_SIZE_LIMIT = 5 * 1024 * 1024;

export interface ImageValidationResult {
  isValid: boolean;
  normalizedSrc: string;
  isBase64: boolean;
  sizeBytes?: number;
  error?: string;
}

/**
 * 检测字符串是否为 Base64 图片格式
 */
export function isBase64Image(value: string): boolean {
  if (!value) return false;
  
  // 带 data URI 前缀的 Base64
  if (value.startsWith('data:image/')) {
    return true;
  }
  
  // 纯 Base64 字符串（无前缀，至少 100 字符以避免误判）
  // Base64 字符集: A-Z, a-z, 0-9, +, /, =
  if (/^[A-Za-z0-9+/=]{100,}$/.test(value)) {
    return true;
  }
  
  return false;
}

/**
 * 计算 Base64 字符串的实际字节大小
 * Base64 编码后大小约为原始大小的 4/3
 */
export function getBase64SizeBytes(base64String: string): number {
  // 移除 data URI 前缀
  let base64 = base64String;
  const dataUriMatch = base64String.match(/^data:image\/[^;]+;base64,(.+)$/);
  if (dataUriMatch) {
    base64 = dataUriMatch[1];
  }
  
  // 移除填充字符并计算
  const padding = (base64.match(/=/g) || []).length;
  return Math.floor((base64.length * 3) / 4) - padding;
}

/**
 * 格式化字节大小为可读字符串
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/**
 * 验证并标准化图片源
 * - 支持 HTTP/HTTPS URL
 * - 支持带前缀的 Base64 (data:image/...)
 * - 支持纯 Base64 字符串（自动补全前缀）
 * - 检测 Base64 大小是否超限
 */
export function validateAndNormalizeImage(value: string): ImageValidationResult {
  if (!value || !value.trim()) {
    return {
      isValid: false,
      normalizedSrc: '',
      isBase64: false,
      error: '图片地址为空',
    };
  }

  const trimmedValue = value.trim();

  // HTTP/HTTPS URL
  if (trimmedValue.startsWith('http://') || trimmedValue.startsWith('https://')) {
    return {
      isValid: true,
      normalizedSrc: trimmedValue,
      isBase64: false,
    };
  }

  // 相对路径
  if (trimmedValue.startsWith('/')) {
    return {
      isValid: true,
      normalizedSrc: trimmedValue,
      isBase64: false,
    };
  }

  // 带 data URI 前缀的 Base64
  if (trimmedValue.startsWith('data:image/')) {
    const sizeBytes = getBase64SizeBytes(trimmedValue);
    
    if (sizeBytes > BASE64_SIZE_LIMIT) {
      return {
        isValid: false,
        normalizedSrc: trimmedValue,
        isBase64: true,
        sizeBytes,
        error: `图片过大 (${formatBytes(sizeBytes)})，超过 ${formatBytes(BASE64_SIZE_LIMIT)} 限制`,
      };
    }
    
    return {
      isValid: true,
      normalizedSrc: trimmedValue,
      isBase64: true,
      sizeBytes,
    };
  }

  // 纯 Base64 字符串（无前缀）
  if (/^[A-Za-z0-9+/=]{100,}$/.test(trimmedValue)) {
    const sizeBytes = getBase64SizeBytes(trimmedValue);
    
    if (sizeBytes > BASE64_SIZE_LIMIT) {
      return {
        isValid: false,
        normalizedSrc: `data:image/png;base64,${trimmedValue}`,
        isBase64: true,
        sizeBytes,
        error: `图片过大 (${formatBytes(sizeBytes)})，超过 ${formatBytes(BASE64_SIZE_LIMIT)} 限制`,
      };
    }
    
    // 自动补全为 PNG 格式的 data URI（最通用）
    return {
      isValid: true,
      normalizedSrc: `data:image/png;base64,${trimmedValue}`,
      isBase64: true,
      sizeBytes,
    };
  }

  // 无法识别的格式，尝试作为 URL 处理
  return {
    isValid: true,
    normalizedSrc: trimmedValue,
    isBase64: false,
  };
}

/**
 * 快速检查图片是否有效（不包含详细错误信息）
 */
export function isValidImageSource(value: string): boolean {
  return validateAndNormalizeImage(value).isValid;
}

/**
 * 获取标准化的图片 src（简化版本）
 */
export function normalizeImageSrc(value: string): string {
  return validateAndNormalizeImage(value).normalizedSrc;
}
