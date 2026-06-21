/**
 * 扩展名 → MIME 类型映射（服务端兜底用）
 *
 * 上传时客户端通常会带 contentType；当缺失或为 application/octet-stream 时，
 * 以及文件服务路由（/api/files）流式返回时，用本表按扩展名推断。
 */
const EXT_MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  zip: 'application/zip',
  gz: 'application/gzip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  html: 'text/html',
  css: 'text/css',
  js: 'application/javascript',
};

/** 取文件名的小写扩展名（不含 .） */
export function getExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() || '';
}

/**
 * 推断 MIME 类型
 * @param fileName 文件名（用于扩展名兜底）
 * @param clientType 客户端提供的 MIME（优先，除非为通用二进制）
 */
export function getMimeType(fileName: string, clientType?: string): string {
  if (clientType && clientType !== 'application/octet-stream') {
    return clientType;
  }
  return EXT_MIME_MAP[getExtension(fileName)] || 'application/octet-stream';
}
