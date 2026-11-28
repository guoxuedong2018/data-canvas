/**
 * 文件上传客户端 - 纯浏览器端模块
 *
 * 通过 fetch / XMLHttpRequest 调用服务端 /api/upload 完成文件上传。
 * 不依赖任何 Node.js / 云厂商 SDK，可安全地在客户端组件中导入。
 *
 * 后端默认走本地磁盘存储驱动，返回的 url 形如 /api/files/<key>，稳定可直接访问，
 * 因此无需签名 URL 刷新逻辑（与 OSS 私有桶不同）。
 */

'use client';

import { tokenManager } from './api';
import type { ParsedWorkbookSheet } from './spreadsheetParser';

export interface UploadResult {
  success: boolean;
  url?: string;
  key?: string;
  name?: string;
  size?: number;
  type?: string;
  error?: string;
}

export type UploadProgressCallback = (percent: number) => void;

/**
 * 上传文件（通过服务端 /api/upload）
 * 使用 XMLHttpRequest 以支持上传进度回调
 */
export async function uploadFile(
  file: File,
  options?: {
    projectId?: string;
    onProgress?: UploadProgressCallback;
  },
): Promise<UploadResult> {
  return new Promise((resolve) => {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.projectId) {
      formData.append('projectId', options.projectId);
    }

    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const percent = Math.round((e.loaded / e.total) * 100);
        options?.onProgress?.(percent);
      }
    });

    xhr.addEventListener('load', () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.success) {
          resolve({
            success: true,
            url: data.url,
            key: data.key,
            name: data.name,
            size: data.size,
            type: data.type,
          });
        } else {
          resolve({ success: false, error: data.error || `上传失败 (${xhr.status})` });
        }
      } catch {
        resolve({ success: false, error: `解析响应失败 (${xhr.status})` });
      }
    });

    xhr.addEventListener('error', () => {
      resolve({ success: false, error: '网络错误，上传失败' });
    });

    xhr.addEventListener('abort', () => {
      resolve({ success: false, error: '上传已取消' });
    });

    xhr.open('POST', '/api/upload');
    const token = tokenManager.getAccessToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.send(formData);
  });
}

/**
 * 上传 Blob（支持粘贴板图片等）
 */
export async function uploadBlob(
  blob: Blob,
  options?: {
    projectId?: string;
    fileName?: string;
    onProgress?: UploadProgressCallback;
  },
): Promise<UploadResult> {
  const ext = blob.type.split('/')[1] || 'png';
  const fileName = options?.fileName || `paste_${Date.now()}.${ext}`;
  const file = new File([blob], fileName, { type: blob.type });
  return uploadFile(file, options);
}

/**
 * 上传本地 Excel (.xlsx) 到服务端解析为工作表结构，避免将重型表格解析库打入浏览器包。
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbookSheet[]> {
  const formData = new FormData();
  formData.append('file', file);
  const headers: Record<string, string> = {};
  const token = tokenManager.getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch('/api/upload/parse-xlsx', {
    method: 'POST',
    headers,
    body: formData,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    sheets?: ParsedWorkbookSheet[];
    error?: string;
  };
  if (!response.ok || !Array.isArray(payload.sheets)) {
    throw new Error(payload.error || '读取 Excel 文件失败，请确保文件格式正确');
  }
  return payload.sheets;
}
