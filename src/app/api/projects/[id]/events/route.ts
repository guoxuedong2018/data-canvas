import { checkProjectAccess, getAuthenticatedUserId, verifyRealtimeToken } from '@/lib/auth';
import { projectEventBus } from '@/lib/serverEvents';
import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  // EventSource 无法发送自定义 header：浏览器通过 ?token= 传短期项目令牌
  // （由 POST /api/projects/[id]/realtime-token 签发）；其他客户端可用 Authorization header。
  // query 里的 userId 不可信，不再读取。
  const { searchParams } = new URL(request.url);
  const realtimeToken = searchParams.get('token');
  const userId = realtimeToken
    ? (verifyRealtimeToken(realtimeToken, projectId)?.userId ?? null)
    : getAuthenticatedUserId(request);
  if (!userId) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 令牌只证明签发时的成员关系，建立连接时再查一次库：
  // 被移出项目的用户不能用尚未过期的令牌重连
  const { hasAccess } = await checkProjectAccess(userId, projectId);
  if (!hasAccess) {
    return new Response('Forbidden', { status: 403 });
  }

  // 用于跟踪连接状态和清理资源
  let isClosed = false;
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  let unsubscribeFn: (() => void) | null = null;

  const cleanup = () => {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
    if (unsubscribeFn) {
      unsubscribeFn();
      unsubscribeFn = null;
    }
  };

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();

      const send = (data: unknown) => {
        // 检查连接是否已关闭，避免向已关闭的 controller 写入
        if (isClosed) return;
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Controller 已关闭，标记并清理
          isClosed = true;
          cleanup();
        }
      };

      // 每条内容事件在发送前重新校验，串行发送保持事件顺序。
      // 成员移除的数据库写入先于事件发布，旧连接不能再收到后续内容。
      const canDeliver = async () => {
        const stillHasAccess = await checkProjectAccess(userId, projectId)
          .then((r) => r.hasAccess)
          .catch(() => false);
        if (isClosed) return false;
        if (stillHasAccess) return true;
        isClosed = true;
        cleanup();
        try {
          controller.close();
        } catch {}
        return false;
      };

      // 初始握手
      send({ type: 'connected', payload: { projectId } });

      let deliveries = Promise.resolve();
      unsubscribeFn = projectEventBus.subscribe(projectId, (evt) => {
        deliveries = deliveries.then(async () => {
          if (await canDeliver()) send(evt);
        });
      });

      heartbeatInterval = setInterval(() => {
        send({ type: 'ping', payload: Date.now() });
      }, 15000);

      try {
        controller.enqueue(enc.encode('retry: 5000\n\n'));
      } catch {
        isClosed = true;
        cleanup();
      }
    },
    cancel() {
      // 客户端断开连接时调用
      isClosed = true;
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
