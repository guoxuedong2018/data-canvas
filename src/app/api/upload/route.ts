/**
 * 文件上传 API（服务端）
 *
 * POST /api/upload
 * Body: FormData { file: File, projectId?: string }
 * 返回: { success: true, url, key, name, size, type }
 *
 * 通过存储抽象层（默认本地磁盘驱动）落盘，不依赖任何云厂商 SDK。
 * 本地驱动返回的 url 形如 /api/files/<key>，由 /api/files 路由提供访问。
 */

import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import { getStorage } from '@/lib/storage';
import { fileSession, personalFilePrefix } from '@/lib/storage/fileAccess';
import { type NextRequest, NextResponse } from 'next/server';

// 上传大小上限 200MB
const MAX_UPLOAD_SIZE = 200 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const projectId = formData.get('projectId');

    if (projectId !== null && (typeof projectId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(projectId))) {
      return NextResponse.json({ success: false, error: 'Invalid projectId' }, { status: 400 });
    }

    // projectId 会成为存储 key 的前缀：只有对该项目有编辑权限的成员才能往它名下写文件
    if (projectId && !(await checkEditPermission(userId, projectId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: '未提供文件' }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_SIZE) {
      return NextResponse.json({ success: false, error: '文件大小超过 200MB 限制' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const stored = await getStorage().put({
      buffer,
      fileName: file.name,
      contentType: file.type,
      prefix: projectId || personalFilePrefix(userId),
    });

    return fileSession(
      NextResponse.json({
        success: true,
        url: stored.url,
        key: stored.key,
        name: stored.name,
        size: stored.size,
        type: stored.type,
      }),
      request,
    );
  } catch (error) {
    getLogger().error('[Upload] 上传失败:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : '上传失败' },
      { status: 500 },
    );
  }
}
