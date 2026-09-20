import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import jwt, { Algorithm } from 'jsonwebtoken';
import url from 'url';
import { config } from 'dotenv';

// 加载 .env 文件中的环境变量
config();

const PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 3001;
const INACTIVE_TIMEOUT = 30000; // 30秒无活动视为离线

// ============== JWT 验证配置 ==============
// 必须与 src/lib/auth.ts 保持一致
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-do-not-use-in-prod';
const JWT_CONFIG = {
  algorithm: 'HS256' as Algorithm,
  issuer: 'data-canvas',
  audience: 'data-canvas-client',
};

interface TokenPayload {
  userId: string;
  type: 'access' | 'refresh';
}

/**
 * 验证 WebSocket 连接的 JWT Token
 */
function verifyWsToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_CONFIG.algorithm],
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as TokenPayload & { iat: number; exp: number };
    
    // 只接受 access token
    if (decoded.type !== 'access') {
      console.warn('[WS Auth] Rejected refresh token for connection');
      return null;
    }
    
    return { userId: decoded.userId, type: decoded.type };
  } catch (err) {
    console.warn('[WS Auth] Token verification failed:', (err as Error).message);
    return null;
  }
}

// ============== 项目成员校验 ==============
// 本服务没有数据库访问。用户是否属于某个项目，由 Next.js 的
// POST /api/projects/[id]/realtime-token 在查库后签发的短期项目令牌来证明，
// 客户端在 join 消息的 projectToken 字段里带上它。
// audience / type 必须与 src/lib/auth.ts 的 REALTIME_TOKEN_CONFIG 保持一致
const REALTIME_TOKEN_AUDIENCE = 'data-canvas-realtime';
// 签发方与本服务是两个独立部署的进程，允许少量时钟偏差
const REALTIME_TOKEN_CLOCK_TOLERANCE_SEC = 30;

interface JoinError {
  code: 'PROJECT_TOKEN_REQUIRED' | 'PROJECT_TOKEN_INVALID';
  message: string;
}

/**
 * 校验 join 携带的项目令牌：必须是签发给该用户、该项目的有效令牌。
 * 通过返回 null，否则返回拒绝原因
 */
function checkProjectToken(projectToken: unknown, userId: string, projectId: string): JoinError | null {
  if (typeof projectToken !== 'string' || !projectToken) {
    return {
      code: 'PROJECT_TOKEN_REQUIRED',
      message: 'join requires a projectToken issued by POST /api/projects/{id}/realtime-token (project members only)',
    };
  }

  const invalid: JoinError = {
    code: 'PROJECT_TOKEN_INVALID',
    message: 'projectToken is invalid, expired, or was not issued to this user for this project',
  };

  try {
    const decoded = jwt.verify(projectToken, JWT_SECRET, {
      algorithms: [JWT_CONFIG.algorithm],
      issuer: JWT_CONFIG.issuer,
      audience: REALTIME_TOKEN_AUDIENCE,
      clockTolerance: REALTIME_TOKEN_CLOCK_TOLERANCE_SEC,
    }) as { userId?: string; projectId?: string; type?: string };

    if (decoded.type !== 'realtime' || decoded.userId !== userId || decoded.projectId !== projectId) {
      return invalid;
    }
    return null;
  } catch {
    return invalid;
  }
}

// ============= 批处理配置 =============
const BATCH_INTERVAL_MS = 50; // 50ms 批处理窗口
const BATCH_MAX_SIZE = 100;   // 每批最多 100 条消息

// ============= 单元格编辑锁配置 =============
const CELL_LOCK_TIMEOUT = 30000; // 30秒锁超时

interface CellLock {
  rowId: string;
  fieldId: string;
  userId: string;
  userName: string;
  lockedAt: number;
  expiresAt: number;
}

// 单元格锁表: key = `${projectId}:${rowId}:${fieldId}`
const cellLocks = new Map<string, CellLock>();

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
  userId: string;
  userName: string;
  userAvatar?: string;
  projectId: string;
  currentCell?: { rowId: string; fieldId: string };
  lastActive: number;
}

interface WSMessage {
  type: 'join' | 'leave' | 'heartbeat' | 'cell-focus' | 'cell-blur' | 'cell-update' | 'row-update' | 'project-update' | 'cell-lock-request' | 'cell-lock-release' | 'cell-typing';
  payload: Record<string, unknown>;
}

// 存储连接的客户端
const clients = new Map<WebSocket, ClientInfo>();

// 按项目分组的客户端
const projectClients = new Map<string, Set<WebSocket>>();

// ============= 消息批处理队列 =============
interface BatchedMessage {
  type: string;
  payload: Record<string, unknown>;
  excludeWs?: WebSocket;
}

// 每个项目的待发送消息队列
const pendingBatches = new Map<string, BatchedMessage[]>();
// 每个项目的批处理定时器
const batchTimers = new Map<string, NodeJS.Timeout>();

// 将消息加入批处理队列
function queueBroadcast(projectId: string, message: BatchedMessage) {
  if (!pendingBatches.has(projectId)) {
    pendingBatches.set(projectId, []);
  }
  
  const queue = pendingBatches.get(projectId)!;
  queue.push(message);
  
  // 如果队列达到上限，立即发送
  if (queue.length >= BATCH_MAX_SIZE) {
    flushBatch(projectId);
    return;
  }
  
  // 如果没有定时器，启动一个
  if (!batchTimers.has(projectId)) {
    const timer = setTimeout(() => {
      flushBatch(projectId);
    }, BATCH_INTERVAL_MS);
    batchTimers.set(projectId, timer);
  }
}

// 发送批处理队列中的所有消息
function flushBatch(projectId: string) {
  // 清除定时器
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
  
  // 如果只有一条消息，直接发送（不包装）
  if (messages.length === 1) {
    const msg = messages[0];
    const messageStr = JSON.stringify({ type: msg.type, payload: msg.payload });
    projectClientSet.forEach((ws) => {
      if (ws !== msg.excludeWs && ws.readyState === WebSocket.OPEN) {
        ws.send(messageStr);
      }
    });
    return;
  }
  
  // 多条消息，按 excludeWs 分组发送
  // 收集所有需要排除的 ws
  const excludeWsSet = new Set<WebSocket>();
  messages.forEach(m => { if (m.excludeWs) excludeWsSet.add(m.excludeWs); });
  
  // 为每个客户端构建其应收到的消息列表
  projectClientSet.forEach((ws) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    
    const clientMessages = messages
      .filter(m => m.excludeWs !== ws)
      .map(m => ({ type: m.type, payload: m.payload }));
    
    if (clientMessages.length === 0) return;
    
    if (clientMessages.length === 1) {
      // 只有一条，直接发送
      ws.send(JSON.stringify(clientMessages[0]));
    } else {
      // 多条，发送批量消息
      ws.send(JSON.stringify({
        type: 'batch',
        payload: { messages: clientMessages }
      }));
    }
  });
}

// 创建 HTTP 服务器
const server = http.createServer((req, res) => {
  // 健康检查端点
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', connections: clients.size }));
    return;
  }
  res.writeHead(404);
  res.end();
});

// 创建 WebSocket 服务器
const wss = new WebSocketServer({ server });

// 定期清理不活跃的客户端和过期锁
setInterval(() => {
  const now = Date.now();
  
  // 清理不活跃客户端
  clients.forEach((info, ws) => {
    if (now - info.lastActive > INACTIVE_TIMEOUT) {
      console.log(`Removing inactive client: ${info.userName}`);
      // 释放该用户持有的所有锁
      releaseUserLocks(info.projectId, info.userId);
      leaveProject(ws, info.projectId);
      ws.terminate();
    }
  });
  
  // 清理过期锁
  for (const [key, lock] of cellLocks) {
    if (lock.expiresAt < now) {
      const [projectId] = key.split(':');
      cellLocks.delete(key);
      console.log(`[Lock] Expired lock released: ${key}`);
      // 广播锁释放
      broadcastToProject(projectId, {
        type: 'cell-lock-released',
        payload: { rowId: lock.rowId, fieldId: lock.fieldId }
      });
    }
  }
}, 10000); // 每10秒检查一次

// ============= 单元格锁管理函数 =============

function getLockKey(projectId: string, rowId: string, fieldId: string): string {
  return `${projectId}:${rowId}:${fieldId}`;
}

function requestCellLock(
  projectId: string,
  rowId: string,
  fieldId: string,
  userId: string,
  userName: string
): { granted: boolean; lock?: CellLock; reason?: string } {
  const key = getLockKey(projectId, rowId, fieldId);
  const existing = cellLocks.get(key);
  const now = Date.now();
  
  console.log(`[Lock] requestCellLock: key=${key}, userId=${userId}, existing=${existing ? `userId=${existing.userId}, expiresAt=${existing.expiresAt}, now=${now}` : 'none'}`);
  
  // 检查现有锁
  if (existing) {
    // 同一用户持有锁 - 续期
    if (existing.userId === userId) {
      existing.expiresAt = now + CELL_LOCK_TIMEOUT;
      console.log(`[Lock] 续期锁: ${key}`);
      return { granted: true, lock: existing };
    }
    // 锁未过期 - 拒绝
    if (existing.expiresAt > now) {
      console.log(`[Lock] 锁被占用: ${key}, holder=${existing.userName}`);
      return { granted: false, lock: existing, reason: 'already_locked' };
    }
    // 锁已过期 - 释放
    console.log(`[Lock] 锁已过期，释放: ${key}`);
    cellLocks.delete(key);
  }
  
  // 创建新锁
  const lock: CellLock = {
    rowId,
    fieldId,
    userId,
    userName,
    lockedAt: now,
    expiresAt: now + CELL_LOCK_TIMEOUT,
  };
  cellLocks.set(key, lock);
  console.log(`[Lock] Acquired: ${key} by ${userName}`);
  
  return { granted: true, lock };
}

function releaseCellLock(projectId: string, rowId: string, fieldId: string, userId: string): boolean {
  const key = getLockKey(projectId, rowId, fieldId);
  const existing = cellLocks.get(key);
  
  if (existing && existing.userId === userId) {
    cellLocks.delete(key);
    console.log(`[Lock] Released: ${key}`);
    return true;
  }
  return false;
}

function releaseUserLocks(projectId: string, userId: string): void {
  const prefix = projectId + ':';
  const toDelete: string[] = [];
  
  for (const [key, lock] of cellLocks) {
    if (key.startsWith(prefix) && lock.userId === userId) {
      toDelete.push(key);
    }
  }
  
  for (const key of toDelete) {
    const lock = cellLocks.get(key)!;
    cellLocks.delete(key);
    console.log(`[Lock] User lock released: ${key}`);
    // 广播锁释放
    broadcastToProject(projectId, {
      type: 'cell-lock-released',
      payload: { rowId: lock.rowId, fieldId: lock.fieldId }
    });
  }
}

function getProjectLocks(projectId: string): CellLock[] {
  const result: CellLock[] = [];
  const now = Date.now();
  const prefix = projectId + ':';
  
  for (const [key, lock] of cellLocks) {
    if (key.startsWith(prefix) && lock.expiresAt > now) {
      result.push(lock);
    }
  }
  return result;
}

// 广播给项目内的所有客户端
function broadcastToProject(projectId: string, message: object, excludeWs?: WebSocket) {
  const projectClientSet = projectClients.get(projectId);
  if (!projectClientSet) return;

  const messageStr = JSON.stringify(message);
  projectClientSet.forEach((ws) => {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(messageStr);
    }
  });
}

// 发送消息确认
function sendAck(ws: WebSocket, messageId: string) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'message-ack', payload: { _messageId: messageId } }));
  }
}

// 获取项目内的活跃用户列表（按 userId 去重，保留最新活跃的）
function getProjectUsers(projectId: string): ActiveUser[] {
  const projectClientSet = projectClients.get(projectId);
  if (!projectClientSet) return [];

  // 按 userId 聚合，保留最新活跃的连接信息
  const userMap = new Map<string, ActiveUser>();
  
  projectClientSet.forEach((ws) => {
    const info = clients.get(ws);
    if (info) {
      const existing = userMap.get(info.userId);
      // 如果该用户还没记录，或者这个连接更活跃，则更新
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
  });
  
  return Array.from(userMap.values());
}

// 存储认证用户 ID 与 WebSocket 的映射
const authenticatedUsers = new Map<WebSocket, string>();

// 处理客户端连接
wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  // ============== WebSocket 认证 ==============
  // 优先从 Sec-WebSocket-Protocol header 获取 token（代理友好）
  // 格式: "auth, <jwt_token>" 或回退到 URL 查询参数
  let token: string | undefined;
  
  const protocols = req.headers['sec-websocket-protocol'];
  if (protocols) {
    // Sec-WebSocket-Protocol: auth, eyJhbGciOiJIUzI1NiIs...
    const parts = protocols.split(', ');
    if (parts.length >= 2 && parts[0] === 'auth') {
      token = parts[1];
      console.log('[WS Auth] Token from Sec-WebSocket-Protocol header');
    }
  }
  
  // 回退: 从 URL 查询参数获取 token
  if (!token) {
    const parsedUrl = url.parse(req.url || '', true);
    token = parsedUrl.query.token as string | undefined;
    if (token) {
      console.log('[WS Auth] Token from URL query parameter');
    }
  }
  
  if (!token) {
    console.warn('[WS Auth] Connection rejected: No token provided');
    ws.close(1008, 'Authentication required'); // 1008 = Policy Violation
    return;
  }
  
  const payload = verifyWsToken(token);
  if (!payload) {
    console.warn('[WS Auth] Connection rejected: Invalid token');
    ws.close(1008, 'Invalid or expired token');
    return;
  }
  
  // 存储认证的 userId
  authenticatedUsers.set(ws, payload.userId);
  console.log(`[WS Auth] Client authenticated: userId=${payload.userId}`);

  ws.on('message', (data: Buffer) => {
    try {
      const message: WSMessage = JSON.parse(data.toString());
      handleMessage(ws, message);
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

// 处理消息
function handleMessage(ws: WebSocket, message: WSMessage) {
  const { type, payload } = message;
  const messageId = payload?._messageId as string | undefined;

  // 调试日志：记录所有消息类型
  if (['cell-lock-request', 'cell-lock-release'].includes(type)) {
    console.log(`[WS] 📥 Received message type: ${type}`);
  }

  // 更新客户端活跃时间
  const clientInfo = clients.get(ws);
  if (clientInfo) {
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

      // ============== 安全检查：验证 userId 与 token 一致 ==============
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

      // ============== 安全检查：验证用户是该项目的成员 ==============
      // 拒绝时只回复错误、不关闭连接也不改变已有房间：同一连接仍可加入用户有权限的项目
      const joinError = checkProjectToken(projectToken, userId, projectId);
      if (joinError) {
        console.warn(`[WS Security] Join rejected: ${joinError.code} (userId=${userId}, projectId=${projectId})`);
        ws.send(JSON.stringify({
          type: 'join-error',
          payload: { projectId, code: joinError.code, message: joinError.message, _messageId: messageId },
        }));
        return;
      }

      // 如果之前在其他项目，先离开
      const oldInfo = clients.get(ws);
      if (oldInfo && oldInfo.projectId !== projectId) {
        leaveProject(ws, oldInfo.projectId);
      }

      // 加入新项目
      clients.set(ws, { userId, userName, userAvatar, projectId, lastActive: Date.now() });

      if (!projectClients.has(projectId)) {
        projectClients.set(projectId, new Set());
      }
      projectClients.get(projectId)!.add(ws);

      console.log(`User ${userName} joined project ${projectId}`);

      // 广播用户列表更新
      broadcastUserList(projectId);
      
      // 发送确认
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
      // 心跳，活跃时间已在上面更新
      // 回复心跳
      ws.send(JSON.stringify({ type: 'heartbeat-ack' }));
      break;
    }

    case 'cell-focus': {
      const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
      const info = clients.get(ws);
      if (info) {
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

    case 'cell-update': {
      // 单元格数据更新，使用批处理队列广播给项目内其他用户
      const info = clients.get(ws);
      if (info) {
        queueBroadcast(info.projectId, {
          type: 'cell-update',
          payload,
          excludeWs: ws
        });
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'row-update': {
      // 行数据更新（添加/删除行），使用批处理队列
      const info = clients.get(ws);
      if (info) {
        queueBroadcast(info.projectId, {
          type: 'row-update',
          payload,
          excludeWs: ws
        });
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'project-update': {
      // 项目结构更新（字段变更等），使用批处理队列
      const info = clients.get(ws);
      if (info) {
        queueBroadcast(info.projectId, {
          type: 'project-update',
          payload,
          excludeWs: ws
        });
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'cell-lock-request': {
      // 请求单元格编辑锁
      const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
      const info = clients.get(ws);
      console.log(`[Lock] Request received: rowId=${rowId}, fieldId=${fieldId}, hasInfo=${!!info}`);
      if (info) {
        const result = requestCellLock(info.projectId, rowId, fieldId, info.userId, info.userName);
        console.log(`[Lock] Result: granted=${result.granted}, reason=${result.reason || 'N/A'}`);
        
        // 发送锁请求结果给请求者
        ws.send(JSON.stringify({
          type: 'cell-lock-response',
          payload: {
            rowId,
            fieldId,
            granted: result.granted,
            lock: result.lock,
            reason: result.reason,
          }
        }));
        console.log(`[Lock] Response sent to client`);
        
        // 如果获取到锁，广播给其他用户
        if (result.granted && result.lock) {
          broadcastToProject(info.projectId, {
            type: 'cell-lock-acquired',
            payload: { lock: result.lock }
          }, ws);
        }
      } else {
        console.warn(`[Lock] No client info for this connection, cannot process lock request`);
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'cell-lock-release': {
      // 释放单元格编辑锁
      const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
      const info = clients.get(ws);
      if (info) {
        const released = releaseCellLock(info.projectId, rowId, fieldId, info.userId);
        if (released) {
          // 广播锁释放给所有用户
          broadcastToProject(info.projectId, {
            type: 'cell-lock-released',
            payload: { rowId, fieldId }
          });
        }
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'cell-typing': {
      // 广播用户正在输入状态（不发送给自己）
      const { rowId, fieldId, isTyping } = payload as { rowId: string; fieldId: string; isTyping: boolean };
      const info = clients.get(ws);
      if (info) {
        broadcastToProject(info.projectId, {
          type: 'cell-typing',
          payload: {
            rowId,
            fieldId,
            isTyping,
            userId: info.userId,
            userName: info.userName
          }
        }, ws); // 排除发送者自己
      }
      // typing 消息不需要 ack
      break;
    }
  }
}

// 离开项目
function leaveProject(ws: WebSocket, projectId: string) {
  const info = clients.get(ws);
  
  // 释放该用户在该项目的所有锁
  if (info) {
    releaseUserLocks(projectId, info.userId);
  }
  
  const projectClientSet = projectClients.get(projectId);
  if (projectClientSet) {
    projectClientSet.delete(ws);
    if (projectClientSet.size === 0) {
      projectClients.delete(projectId);
    } else {
      // 广播用户列表更新
      broadcastUserList(projectId);
    }
  }
  clients.delete(ws);
}

// 广播用户列表
function broadcastUserList(projectId: string) {
  const users = getProjectUsers(projectId);
  broadcastToProject(projectId, {
    type: 'users-update',
    payload: { users },
  });
}

// 处理断开连接
function handleDisconnect(ws: WebSocket) {
  const info = clients.get(ws);
  if (info) {
    console.log(`User ${info.userName} disconnected from project ${info.projectId}`);
    leaveProject(ws, info.projectId);
  }
}

// 启动服务器
server.listen(PORT, () => {
  console.log(`WebSocket server is running on ws://localhost:${PORT}`);
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing server...');
  wss.close(() => {
    server.close(() => {
      console.log('Server closed');
      process.exit(0);
    });
  });
});
