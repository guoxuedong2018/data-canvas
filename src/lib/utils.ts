import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * 生成 UUID，兼容 HTTP 协议
 * 
 * crypto.randomUUID() 是 Secure Context API，只能在 HTTPS/localhost 下使用。
 * 在 HTTP 协议下会抛出错误，需要 fallback 到基于 Math.random() 的实现。
 * 
 * @returns UUID v4 格式的字符串
 */
export function generateUUID(): string {
  // 优先使用 crypto.randomUUID()（安全上下文中可用）
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // Secure Context 不可用，fallback
    }
  }
  
  // Fallback: 使用 crypto.getRandomValues（更安全）或 Math.random()
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    // 使用 crypto.getRandomValues 生成更安全的随机数
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    
    // 设置 UUID v4 版本位
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    
    const hex = Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  
  // 最后的 fallback：Math.random()（不推荐，但兼容性最好）
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 生成唯一的字段名
 * 如果字段名已存在，自动添加后缀 (1), (2), (3)...
 * 
 * @param baseName 原始字段名
 * @param existingNames 已存在的字段名列表
 * @returns 唯一的字段名
 */
export function generateUniqueFieldName(baseName: string, existingNames: Set<string> | string[]): string {
  const nameSet = existingNames instanceof Set ? existingNames : new Set(existingNames);
  
  if (!nameSet.has(baseName)) {
    return baseName;
  }
  
  // 提取基础名和已有的后缀数字
  const match = baseName.match(/^(.+?)\s*\((\d+)\)$/);
  const coreName = match ? match[1] : baseName;
  
  let counter = 1;
  let newName = `${coreName} (${counter})`;
  
  while (nameSet.has(newName)) {
    counter++;
    newName = `${coreName} (${counter})`;
  }
  
  return newName;
}

/**
 * 批量处理字段名去重
 * 返回去重后的名称数组，以及重命名映射（用于提示用户）
 * 
 * @param fieldNames 字段名数组
 * @param existingNames 已存在的字段名列表（可选，用于与现有字段合并时检查）
 * @returns { uniqueNames: 去重后的名称数组, renamedFields: 重命名映射 }
 */
export function deduplicateFieldNames(
  fieldNames: string[],
  existingNames: string[] = []
): { uniqueNames: string[]; renamedFields: Map<string, string> } {
  const usedNames = new Set(existingNames);
  const uniqueNames: string[] = [];
  const renamedFields = new Map<string, string>();
  
  for (const name of fieldNames) {
    const uniqueName = generateUniqueFieldName(name, usedNames);
    usedNames.add(uniqueName);
    uniqueNames.push(uniqueName);
    
    if (uniqueName !== name) {
      renamedFields.set(name, uniqueName);
    }
  }
  
  return { uniqueNames, renamedFields };
}
