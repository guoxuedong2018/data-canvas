/**
 * 存储抽象层 - 入口
 *
 * 通过 getStorage() 获取当前激活的存储驱动。默认本地磁盘（local-disk）。
 * 后续可按 STORAGE_DRIVER 环境变量切换到 s3 等驱动（roadmap），上层无需改动。
 */

import { LocalDiskDriver } from './localDiskDriver';
import type { StorageDriver } from './types';

export type { StorageDriver, StoredObject, PutInput } from './types';

let driver: StorageDriver | null = null;

/** 获取当前存储驱动（单例） */
export function getStorage(): StorageDriver {
  if (driver) return driver;

  const kind = (process.env.STORAGE_DRIVER || 'local-disk').toLowerCase();
  switch (kind) {
    // case 's3':  // TODO(loki roadmap): S3 驱动
    case 'local-disk':
    default:
      driver = new LocalDiskDriver();
  }
  return driver;
}
