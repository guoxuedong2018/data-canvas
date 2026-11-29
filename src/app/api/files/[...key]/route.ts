/**
 * 本地文件服务路由
 *
 * GET /api/files/<key...> —— 从 ./uploads/ 流式返回文件，带正确的 Content-Type。
 * 与本地磁盘存储驱动（local-disk）配套：上传返回的 url 形如 /api/files/<key>。
 *
 * 注意：使用 STORAGE_DRIVER=s3 等其他驱动时，url 直接指向对象存储，不会经过本路由。
 */

import { promises as fs } from 'node:fs';
import { getLogger } from '@/lib/log/app-logger';
import { canReadFile } from '@/lib/storage/fileAccess';
import { resolveKeyPath } from '@/lib/storage/localDiskDriver';
import { getMimeType } from '@/lib/storage/mimeTypes';
import { type NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  try {
    const { key } = await params;
    const keyPath = (key || []).join('/');
    if (!keyPath) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const absPath = resolveKeyPath(keyPath);
    if (!absPath) {
      // 路径穿越等非法访问
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!(await canReadFile(request, keyPath))) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }

    let data: Buffer;
    try {
      data = await fs.readFile(absPath);
    } catch {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const contentType = getMimeType(keyPath);
    // Buffer -> Uint8Array，满足 BodyInit 类型
    const body = new Uint8Array(data);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "sandbox; default-src 'none'",
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch (error) {
    getLogger().error('[Files] 读取文件失败:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
