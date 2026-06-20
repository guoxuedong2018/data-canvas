/**
 * 存储抽象层 - 类型定义
 *
 * 提供与具体存储后端（本地磁盘 / S3 / OSS ...）解耦的统一接口。
 * 当前默认实现为本地磁盘驱动（local-disk），文件写入仓库根目录的 ./uploads/。
 * 后续可按 loki roadmap 增加 S3 等驱动而无需改动上层（上传 API / 组件）。
 */

/** 上传成功后返回的对象元数据 */
export interface StoredObject {
  /** 浏览器可直接访问的 URL（本地驱动形如 /api/files/<key>） */
  url: string;
  /** 对象存储 key（相对路径，用于服务端定位 / 删除） */
  key: string;
  /** 原始文件名 */
  name: string;
  /** 文件大小（bytes） */
  size: number;
  /** MIME 类型 */
  type: string;
}

/** 上传输入 */
export interface PutInput {
  /** 文件内容 */
  buffer: Buffer;
  /** 原始文件名（用于推断扩展名 / MIME） */
  fileName: string;
  /** MIME 类型（可选，缺省时按扩展名兜底推断） */
  contentType?: string;
  /** 业务分区，本地驱动用作子目录（如 projectId） */
  prefix?: string;
}

/**
 * 存储驱动接口
 *
 * 任意后端只需实现 put（必需）与 delete（可选）即可被上层复用。
 */
export interface StorageDriver {
  /** 写入一个对象并返回可访问元数据 */
  put(input: PutInput): Promise<StoredObject>;
  /** 删除一个对象（可选实现） */
  delete?(key: string): Promise<void>;
}
