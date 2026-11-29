/**
 * 本地磁盘存储驱动
 *
 * 将上传文件写入仓库根目录的 ./uploads/，并返回经由 /api/files/<key> 访问的 URL。
 * 纯本地实现，不依赖任何云厂商 SDK，开箱即用，适合开源版 / 本地开发。
 *
 * key 结构：<prefix?>/<YYYYMMDD>/<timestamp>_<random>.<ext>
 * 落盘路径：<repo-root>/uploads/<key>
 * 访问 URL：/api/files/<key>
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getExtension, getMimeType } from './mimeTypes';
import type { PutInput, StorageDriver, StoredObject } from './types';

/** 上传根目录（仓库根 ./uploads）。可用 LOCAL_STORAGE_DIR 覆盖。 */
const UPLOAD_ROOT = process.env.LOCAL_STORAGE_DIR
  ? path.resolve(process.env.LOCAL_STORAGE_DIR)
  : path.join(process.cwd(), 'uploads');

/** 对外访问 URL 前缀（由 /api/files 路由提供） */
const PUBLIC_URL_PREFIX = '/api/files';

/**
 * 生成对象 key（相对路径）
 * 形如：<prefix?>/20260620/1718000000000_a1b2c3.png
 */
function generateKey(fileName: string, prefix?: string): string {
  const candidate = getExtension(fileName);
  const ext = /^[a-zA-Z0-9]{1,16}$/.test(candidate) ? candidate : 'bin';
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
  // 仅保留安全的 prefix 片段，避免路径穿越
  const safePrefix = prefix ? prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  const dir = safePrefix ? `${safePrefix}/${date}` : date;
  return `${dir}/${timestamp}_${random}.${ext}`;
}

export class LocalDiskDriver implements StorageDriver {
  async put(input: PutInput): Promise<StoredObject> {
    const { buffer, fileName, contentType, prefix } = input;

    const key = generateKey(fileName, prefix);
    const absPath = path.join(UPLOAD_ROOT, key);

    // 确保目录存在并写入
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, buffer);

    return {
      url: `${PUBLIC_URL_PREFIX}/${key}`,
      key,
      name: fileName,
      size: buffer.length,
      type: getMimeType(fileName, contentType),
    };
  }

  async delete(key: string): Promise<void> {
    const absPath = resolveKeyPath(key);
    if (!absPath) return;
    await fs.rm(absPath, { force: true });
  }
}

/**
 * 将对象 key 解析为安全的绝对落盘路径（防止路径穿越）。
 * 返回 null 表示 key 非法或越界。供文件服务路由复用。
 */
export function resolveKeyPath(key: string): string | null {
  // 归一化并禁止穿越到上传根目录之外
  let decoded: string;
  try {
    decoded = decodeURIComponent(key);
  } catch {
    return null;
  }
  if (
    !decoded ||
    decoded.includes('\0') ||
    decoded.split(/[\\/]/).some((part) => !part || part === '.' || part === '..')
  ) {
    return null;
  }
  const absPath = path.normalize(path.join(UPLOAD_ROOT, decoded));
  const root = path.normalize(UPLOAD_ROOT + path.sep);
  if (absPath !== path.normalize(UPLOAD_ROOT) && !absPath.startsWith(root)) {
    return null;
  }
  return absPath;
}

export { UPLOAD_ROOT, PUBLIC_URL_PREFIX };
