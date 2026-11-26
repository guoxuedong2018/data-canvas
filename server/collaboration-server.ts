import type http from 'node:http';
import url from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { authorizeProject, verifyAccessToken } from './websocket-auth';
import { checkProjectAccess, isCommittedRelay } from './websocket-data';
import { CellLockStore } from './websocket-locks';
import { canEdit, relayPayload, validCell } from './websocket-payload';

/** Both standalone and combined modes use the browser's lowercase protocol. */
export function attachCollaborationServer(server: http.Server, path?: string) {
  const INACTIVE_TIMEOUT = 30_000;
  const ACCESS_CACHE_MS = 3_000; // 仅用于高频 presence/heartbeat，数据广播始终实时查库
  const BATCH_INTERVAL_MS = 50; // 50ms 批处理窗口
  const BATCH_MAX_SIZE = 100; // 每批最多 100 条消息
  let nextSocketId = 0;

  interface ActiveUser {
    userId: string;
    userName: string;
    userAvatar?: string;
    lastActive: number;
    currentCell?: {
      rowId: string;
      fieldId: string;
    };
  }

  interface ClientInfo {
    socketId: string;
    userId: string;
    userName: string;
    userAvatar?: string;
    projectId: string;
    role: string;
    currentCell?: { rowId: string; fieldId: string };
    lastActive: number;
    accessCheckedAt: number;
  }

  interface WSMessage {
    type:
      | 'join'
      | 'leave'
      | 'heartbeat'
      | 'cell-focus'
      | 'cell-blur'
      | 'cell-update'
      | 'row-update'
      | 'project-update'
      | 'cell-lock-request'
      | 'cell-lock-release'
      | 'cell-typing';
    payload: Record<string, unknown>;
  }

  const clients = new Map<WebSocket, ClientInfo>();
  const outgoing = new Map<WebSocket, Promise<void>>();

  const projectClients = new Map<string, Set<WebSocket>>();

  interface BatchedMessage {
    type: string;
    payload: Record<string, unknown>;
    excludeWs?: WebSocket;
  }

  const pendingBatches = new Map<string, BatchedMessage[]>();
  const batchTimers = new Map<string, NodeJS.Timeout>();

  function queueBroadcast(projectId: string, message: BatchedMessage) {
    const queue = pendingBatches.get(projectId) ?? [];
    pendingBatches.set(projectId, queue);
    queue.push(message);

    if (queue.length >= BATCH_MAX_SIZE) {
      flushBatch(projectId);
      return;
    }

    if (!batchTimers.has(projectId)) {
      const timer = setTimeout(() => {
        flushBatch(projectId);
      }, BATCH_INTERVAL_MS);
      batchTimers.set(projectId, timer);
    }
  }

  function flushBatch(projectId: string) {
    const timer = batchTimers.get(projectId);
    if (timer) {
      clearTimeout(timer);
      batchTimers.delete(projectId);
    }

    const messages = pendingBatches.get(projectId);
    pendingBatches.delete(projectId);

    if (!messages || messages.length === 0) return;

    const projectClientSet = projectClients.get(projectId);
    if (!projectClientSet) return;

    if (messages.length === 1) {
      const msg = messages[0];
      const messageStr = JSON.stringify({ type: msg.type, payload: msg.payload });
      for (const ws of projectClientSet) {
        if (ws !== msg.excludeWs && ws.readyState === WebSocket.OPEN) void sendAuthorized(ws, projectId, messageStr);
      }
      return;
    }

    for (const ws of projectClientSet) {
      if (ws.readyState !== WebSocket.OPEN) continue;

      const clientMessages = messages
        .filter((m) => m.excludeWs !== ws)
        .map((m) => ({ type: m.type, payload: m.payload }));

      if (clientMessages.length === 0) continue;

      if (clientMessages.length === 1) {
        void sendAuthorized(ws, projectId, JSON.stringify(clientMessages[0]));
      } else {
        void sendAuthorized(
          ws,
          projectId,
          JSON.stringify({
            type: 'batch',
            payload: { messages: clientMessages },
          }),
        );
      }
    }
  }

  const wss = new WebSocketServer({ noServer: true });
  const upgrade = (request: http.IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    if (path && new URL(request.url || '/', 'http://localhost').pathname !== path) return;
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  };
  server.on('upgrade', upgrade);

  const cleanupInterval = setInterval(() => {
    const now = Date.now();

    for (const [ws, info] of clients) {
      void authorizeClient(ws);
      if (now - info.lastActive > INACTIVE_TIMEOUT) {
        leaveProject(ws, info.projectId);
        ws.terminate();
      }
    }

    locks.expire(now);
  }, 10000); // 每10秒检查一次

  const locks = new CellLockStore((projectId, lock) =>
    broadcastToProject(projectId, {
      type: 'cell-lock-released',
      payload: { rowId: lock.rowId, fieldId: lock.fieldId },
    }),
  );

  async function authorizeClient(ws: WebSocket, fresh = true) {
    const info = clients.get(ws);
    if (!info) return false;
    if (!fresh && Date.now() - info.accessCheckedAt < ACCESS_CACHE_MS) return true;
    const access = await checkProjectAccess(info.userId, info.projectId).catch(() => ({ hasAccess: false, role: '' }));
    if (clients.get(ws) !== info || ws.readyState !== WebSocket.OPEN) return false;
    if (!access.hasAccess) {
      leaveProject(ws, info.projectId);
      ws.close(1008, 'Project access revoked');
      return false;
    }
    info.role = access.role || '';
    info.accessCheckedAt = Date.now();
    return true;
  }

  function sendAuthorized(ws: WebSocket, projectId: string, data: string, fresh = true) {
    const recipient = clients.get(ws);
    if (!recipient || recipient.projectId !== projectId) return;
    // Membership queries may resolve out of order. Serialize deliveries per socket,
    // retaining the room session captured when this message was queued.
    const sending = (outgoing.get(ws) ?? Promise.resolve())
      .then(async () => {
        if (clients.get(ws) !== recipient || !(await authorizeClient(ws, fresh))) return;
        if (clients.get(ws) === recipient && ws.readyState === WebSocket.OPEN) ws.send(data);
      })
      .catch((error) => console.warn('WebSocket delivery rejected:', error));
    outgoing.set(ws, sending);
    void sending.then(() => {
      if (outgoing.get(ws) === sending) outgoing.delete(ws);
    });
    return sending;
  }

  function broadcastToProject(projectId: string, message: object, excludeWs?: WebSocket, fresh = true) {
    const projectClientSet = projectClients.get(projectId);
    if (!projectClientSet) return;

    const messageStr = JSON.stringify(message);
    for (const ws of projectClientSet) {
      if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) void sendAuthorized(ws, projectId, messageStr, fresh);
    }
  }

  function sendAck(ws: WebSocket, messageId: string) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'message-ack', payload: { _messageId: messageId } }));
    }
  }

  function getProjectUsers(projectId: string): ActiveUser[] {
    const projectClientSet = projectClients.get(projectId);
    if (!projectClientSet) return [];

    const userMap = new Map<string, ActiveUser>();

    for (const ws of projectClientSet) {
      const info = clients.get(ws);
      if (info) {
        const existing = userMap.get(info.userId);
        if (!existing || info.lastActive > (existing.lastActive || 0)) {
          userMap.set(info.userId, {
            userId: info.userId,
            userName: info.userName,
            userAvatar: info.userAvatar,
            lastActive: info.lastActive,
            currentCell: info.currentCell,
          });
        }
      }
    }

    return Array.from(userMap.values());
  }

  const authenticatedUsers = new Map<WebSocket, string>();

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    let token: string | undefined;

    const protocols = req.headers['sec-websocket-protocol'];
    if (protocols) {
      const parts = protocols.split(',').map((part) => part.trim());
      if (parts.length >= 2 && parts[0] === 'auth') {
        token = parts[1];
      }
    }

    if (!token) {
      const parsedUrl = url.parse(req.url || '', true);
      token = parsedUrl.query.token as string | undefined;
    }

    if (!token) {
      console.warn('[WS Auth] Connection rejected: No token provided');
      ws.close(1008, 'Authentication required'); // 1008 = Policy Violation
      return;
    }

    const payload = verifyAccessToken(token);
    if (!payload) {
      console.warn('[WS Auth] Connection rejected: Invalid token');
      ws.close(1008, 'Invalid or expired token');
      return;
    }

    authenticatedUsers.set(ws, payload.userId);

    let handling = Promise.resolve();
    ws.on('message', (data: Buffer) => {
      try {
        const message = JSON.parse(data.toString());
        if (
          !message ||
          typeof message.type !== 'string' ||
          !message.payload ||
          typeof message.payload !== 'object' ||
          Array.isArray(message.payload)
        )
          return;
        handling = handling
          .then(() => handleMessage(ws, message as WSMessage))
          .catch((error) => {
            console.warn('WebSocket message rejected:', error);
          });
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    });

    ws.on('close', () => {
      authenticatedUsers.delete(ws);
      handleDisconnect(ws);
    });

    ws.on('error', (error) => {
      console.error('WebSocket error:', error);
      authenticatedUsers.delete(ws);
      handleDisconnect(ws);
    });
  });

  async function handleMessage(ws: WebSocket, message: WSMessage) {
    if (ws.readyState !== WebSocket.OPEN) return;
    const { type, payload } = message;
    const messageId = payload?._messageId as string | undefined;

    const clientInfo = clients.get(ws);
    if (clientInfo) {
      const presenceOnly = ['heartbeat', 'cell-focus', 'cell-blur', 'cell-typing'].includes(type);
      if (message.type !== 'leave' && !(await authorizeClient(ws, !presenceOnly))) return;
      clientInfo.lastActive = Date.now();
    }

    switch (type) {
      case 'join': {
        const { userId, userName, userAvatar, projectId, projectToken } = payload as {
          userId: string;
          userName: string;
          userAvatar?: string;
          projectId: string;
          projectToken?: string;
        };
        if (typeof userId !== 'string' || typeof projectId !== 'string' || !projectId) return;

        const authenticatedUserId = authenticatedUsers.get(ws);
        if (!authenticatedUserId) {
          console.warn('[WS Security] Join rejected: Connection not authenticated');
          ws.close(1008, 'Not authenticated');
          return;
        }
        if (authenticatedUserId !== userId) {
          console.warn(`[WS Security] Join rejected: userId mismatch (token=${authenticatedUserId}, join=${userId})`);
          ws.close(1008, 'User ID mismatch');
          return;
        }

        const authorization = authorizeProject(projectToken, userId, projectId);
        const joinError = authorization.error;
        if (joinError) {
          console.warn(`[WS Security] Join rejected: ${joinError.code} (userId=${userId}, projectId=${projectId})`);
          ws.send(
            JSON.stringify({
              type: 'join-error',
              payload: { projectId, code: joinError.code, message: joinError.message, _messageId: messageId },
            }),
          );
          return;
        }

        const currentAccess = await checkProjectAccess(userId, projectId).catch(() => ({ hasAccess: false, role: '' }));
        if (!currentAccess.hasAccess || ws.readyState !== WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'join-error', payload: { projectId, code: 'PROJECT_ACCESS_DENIED' } }));
          return;
        }
        const oldInfo = clients.get(ws);
        if (oldInfo && oldInfo.projectId !== projectId) {
          leaveProject(ws, oldInfo.projectId);
        }

        const now = Date.now();
        clients.set(ws, {
          socketId: oldInfo?.socketId ?? `ws-${++nextSocketId}`,
          userId,
          userName: typeof userName === 'string' ? userName : 'Unknown',
          userAvatar: typeof userAvatar === 'string' ? userAvatar : undefined,
          projectId,
          role: currentAccess.role || '',
          lastActive: now,
          accessCheckedAt: now,
        });

        if (!projectClients.has(projectId)) {
          projectClients.set(projectId, new Set());
        }
        projectClients.get(projectId)?.add(ws);

        broadcastUserList(projectId);

        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'leave': {
        const info = clients.get(ws);
        if (info) {
          leaveProject(ws, info.projectId);
        }
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'heartbeat': {
        ws.send(JSON.stringify({ type: 'heartbeat-ack' }));
        break;
      }

      case 'cell-focus': {
        const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
        const info = clients.get(ws);
        if (info && validCell(payload)) {
          info.currentCell = { rowId, fieldId };
          broadcastUserList(info.projectId);
        }
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'cell-blur': {
        const info = clients.get(ws);
        if (info) {
          info.currentCell = undefined;
          broadcastUserList(info.projectId);
        }
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'cell-update':
      case 'row-update':
      case 'project-update': {
        const info = clients.get(ws);
        if (!info || !canEdit(info.role)) break;
        const normalized = relayPayload(type, payload, info);
        if (!normalized || !(await isCommittedRelay(type, normalized, info.projectId))) break;
        if (clients.get(ws) !== info || ws.readyState !== WebSocket.OPEN) break;
        queueBroadcast(info.projectId, { type, payload: normalized, excludeWs: ws });
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'cell-lock-request': {
        const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
        const info = clients.get(ws);
        if (info && canEdit(info.role) && validCell(payload)) {
          const result = locks.requestCellLock(
            info.projectId,
            rowId,
            fieldId,
            info.userId,
            info.userName,
            info.socketId,
          );

          ws.send(
            JSON.stringify({
              type: 'cell-lock-response',
              payload: {
                rowId,
                fieldId,
                granted: result.granted,
                lock: result.lock,
                reason: result.reason,
              },
            }),
          );

          if (result.granted && result.lock) {
            broadcastToProject(
              info.projectId,
              {
                type: 'cell-lock-acquired',
                payload: { lock: result.lock },
              },
              ws,
            );
          }
        } else {
          ws.send(
            JSON.stringify({
              type: 'cell-lock-response',
              payload: { rowId, fieldId, granted: false, reason: 'forbidden' },
            }),
          );
        }
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'cell-lock-release': {
        const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
        const info = clients.get(ws);
        if (info) {
          const released = locks.releaseCellLock(info.projectId, rowId, fieldId, info.userId);
          if (released) {
            broadcastToProject(info.projectId, {
              type: 'cell-lock-released',
              payload: { rowId, fieldId },
            });
          }
        }
        if (messageId) sendAck(ws, messageId);
        break;
      }

      case 'cell-typing': {
        const { rowId, fieldId, isTyping } = payload as { rowId: string; fieldId: string; isTyping: boolean };
        const info = clients.get(ws);
        if (info && canEdit(info.role) && validCell(payload) && typeof isTyping === 'boolean') {
          broadcastToProject(
            info.projectId,
            {
              type: 'cell-typing',
              payload: {
                rowId,
                fieldId,
                isTyping,
                userId: info.userId,
                userName: info.userName,
              },
            },
            ws,
            false,
          );
        }
        break;
      }
    }
  }

  function leaveProject(ws: WebSocket, projectId: string) {
    const info = clients.get(ws);

    if (info) {
      locks.releaseUserLocks(projectId, info.socketId);
    }

    const projectClientSet = projectClients.get(projectId);
    if (projectClientSet) {
      projectClientSet.delete(ws);
      if (projectClientSet.size === 0) {
        projectClients.delete(projectId);
      } else {
        broadcastUserList(projectId);
      }
    }
    clients.delete(ws);
    outgoing.delete(ws);
  }

  function broadcastUserList(projectId: string) {
    const users = getProjectUsers(projectId);
    broadcastToProject(
      projectId,
      {
        type: 'users-update',
        payload: { users },
      },
      undefined,
      false,
    );
  }

  function handleDisconnect(ws: WebSocket) {
    const info = clients.get(ws);
    if (info) {
      leaveProject(ws, info.projectId);
    }
  }

  wss.on('close', () => {
    clearInterval(cleanupInterval);
    server.off('upgrade', upgrade);
    for (const timer of batchTimers.values()) clearTimeout(timer);
    batchTimers.clear();
    pendingBatches.clear();
    clients.clear();
    outgoing.clear();
    projectClients.clear();
    authenticatedUsers.clear();
  });
  return wss;
}
