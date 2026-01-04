/**
 * 剪贴板工具函数
 * 
 * 解决生产环境中 navigator.clipboard API 的限制：
 * 1. HTTPS 要求：readText() 只能在安全上下文（HTTPS 或 localhost）中工作
 * 2. 用户手势要求：必须由用户操作直接触发
 * 3. 权限问题：某些浏览器需要明确的剪贴板权限
 * 4. 跨浏览器兼容：Safari 等浏览器有不同的行为
 */

/**
 * 检查是否在安全上下文中（HTTPS 或 localhost）
 */
export function isSecureContext(): boolean {
  if (typeof window === 'undefined') return false;
  return window.isSecureContext || 
         window.location.protocol === 'https:' || 
         window.location.hostname === 'localhost' ||
         window.location.hostname === '127.0.0.1';
}

/**
 * 检查剪贴板 API 是否可用
 */
export function isClipboardAvailable(): boolean {
  return typeof navigator !== 'undefined' && 
         'clipboard' in navigator && 
         typeof navigator.clipboard.readText === 'function';
}

/**
 * 检查剪贴板读取权限
 * @returns 'granted' | 'denied' | 'prompt' | 'unavailable'
 */
export async function checkClipboardPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unavailable'> {
  if (!isClipboardAvailable()) {
    return 'unavailable';
  }
  
  try {
    // Safari 不支持 permissions API
    if (!navigator.permissions) {
      return 'prompt';
    }
    
    const permission = await navigator.permissions.query({ 
      name: 'clipboard-read' as PermissionName 
    });
    return permission.state;
  } catch {
    // 某些浏览器不支持 clipboard-read 权限查询
    return 'prompt';
  }
}

/**
 * 安全地写入剪贴板
 * @param text 要写入的文本
 * @returns 是否成功
 */
export async function writeToClipboard(text: string): Promise<boolean> {
  try {
    // 首选：使用现代 Clipboard API
    if (isClipboardAvailable()) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    
    // 回退：使用 execCommand（已废弃但仍广泛支持）
    return fallbackCopyText(text);
  } catch (error) {
    console.warn('[clipboard] writeText failed, trying fallback:', error);
    return fallbackCopyText(text);
  }
}

/**
 * 安全地读取剪贴板
 * @returns 剪贴板文本，如果失败返回 null
 */
export async function readFromClipboard(): Promise<string | null> {
  // 检查基本可用性
  if (!isClipboardAvailable()) {
    console.warn('[clipboard] Clipboard API not available');
    return null;
  }
  
  // 检查安全上下文
  if (!isSecureContext()) {
    console.warn('[clipboard] Not in secure context (HTTPS required for clipboard access)');
    return null;
  }
  
  try {
    const text = await navigator.clipboard.readText();
    return text;
  } catch (error) {
    // 常见错误：
    // - NotAllowedError: 用户拒绝权限或不在用户手势中
    // - DOMException: 文档没有焦点
    if (error instanceof Error) {
      if (error.name === 'NotAllowedError') {
        console.warn('[clipboard] Permission denied. User may need to grant clipboard access.');
      } else if (error.message.includes('focus')) {
        console.warn('[clipboard] Document must have focus to read clipboard.');
      } else {
        console.warn('[clipboard] Failed to read:', error.message);
      }
    }
    return null;
  }
}

/**
 * 使用 execCommand 的回退复制方案
 */
function fallbackCopyText(text: string): boolean {
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    
    // 避免滚动到底部
    textArea.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 2em;
      height: 2em;
      padding: 0;
      border: none;
      outline: none;
      box-shadow: none;
      background: transparent;
      opacity: 0;
    `;
    
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    const success = document.execCommand('copy');
    document.body.removeChild(textArea);
    
    return success;
  } catch {
    return false;
  }
}

/**
 * 获取剪贴板不可用的原因
 */
export function getClipboardUnavailableReason(): string {
  if (typeof navigator === 'undefined') {
    return '浏览器不支持';
  }
  
  if (!('clipboard' in navigator)) {
    return '浏览器不支持剪贴板 API';
  }
  
  if (!isSecureContext()) {
    return '需要 HTTPS 安全连接';
  }
  
  return '未知原因';
}
