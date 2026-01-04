/**
 * Custom Server - 合并 Next.js 和 WebSocket 到同一端口
 * 用于 HTTPS 环境下的 WSS 支持
 * 
 * 使用方式：
 *   SERVICE_TYPE=combined npx tsx server/custom-server.ts
 *   或
 *   SERVICE_TYPE=combined node server/custom-server.js
 */

import { createServer, IncomingMessage, ServerResponse } from 'http';
import { parse } from 'url';
import next from 'next';
import { WebSocketServer, WebSocket } from 'ws';

// ============== 导入 WebSocket 处理逻辑 ==============
// 复用 websocket-server.ts 的核心逻辑
import jwt, { Algorithm } from 'jsonwebtoken';

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

// JWT 配置 - 与 auth.ts 保持一致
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

function verifyWsToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_CONFIG.algorithm],
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as TokenPayload & { iat: number; exp: number };
    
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

// ============== WebSocket 状态管理 ==============
const INACTIVE_TIMEOUT = 30000;
const BATCH_INTERVAL_MS = 50;
const BATCH_MAX_SIZE = 100;

interface ClientInfo {
  projectId: string;
  userId: string;
  userName: string;
  lastActive: number;
  editingCells: Map<string, { fieldId: string; rowId: string }>;
  messageQueue: Array<{ type: string; payload: Record<string, unknown> }>;
  batchTimer?: ReturnType<typeof setTimeout>;
}

interface CellLock {
  cellId: string;
  fieldId: string;
  rowId: string;
  lockedBy: string;
  lockedByName: string;
  lockedAt: number;
}

interface ProjectState {
  clients: Set<WebSocket>;
  cellLocks: Map<string, CellLock>;
}

const clients = new Map<WebSocket, ClientInfo>();
const projects = new Map<string, ProjectState>();

// ============== WebSocket 核心逻辑 ==============
function getProjectState(projectId: string): ProjectState {
  if (!projects.has(projectId)) {
    projects.set(projectId, { clients: new Set(), cellLocks: new Map() });
  }
  return projects.get(projectId)!;
}

function joinProject(ws: WebSocket, projectId: string, userId: string, userName: string) {
  const project = getProjectState(projectId);
  project.clients.add(ws);
  
  clients.set(ws, {
    projectId,
    userId,
    userName,
    lastActive: Date.now(),
    editingCells: new Map(),
    messageQueue: [],
  });
  
  console.log(`[WS] User ${userName} (${userId}) joined project ${projectId}`);
  
  broadcastToProject(projectId, 'USER_JOINED', {
    userId,
    userName,
    timestamp: Date.now(),
  }, ws);
  
  sendOnlineUsers(projectId);
}

function leaveProject(ws: WebSocket, projectId: string) {
  const info = clients.get(ws);
  if (!info) return;
  
  // 释放用户持有的所有锁
  const project = getProjectState(projectId);
  for (const [cellId, lock] of project.cellLocks.entries()) {
    if (lock.lockedBy === info.userId) {
      project.cellLocks.delete(cellId);
      broadcastToProject(projectId, 'CELL_UNLOCKED', {
        cellId,
        fieldId: lock.fieldId,
        rowId: lock.rowId,
      });
    }
  }
  
  project.clients.delete(ws);
  clients.delete(ws);
  
  broadcastToProject(projectId, 'USER_LEFT', {
    userId: info.userId,
    userName: info.userName,
    timestamp: Date.now(),
  });
  
  sendOnlineUsers(projectId);
  
  if (project.clients.size === 0) {
    projects.delete(projectId);
  }
}

function sendOnlineUsers(projectId: string) {
  const project = projects.get(projectId);
  if (!project) return;
  
  const users = Array.from(project.clients)
    .map(ws => {
      const info = clients.get(ws);
      return info ? { id: info.userId, name: info.userName } : null;
    })
    .filter(Boolean);
  
  broadcastToProject(projectId, 'ONLINE_USERS', { users });
}

function broadcastToProject(
  projectId: string,
  type: string,
  payload: Record<string, unknown>,
  excludeWs?: WebSocket
) {
  const project = projects.get(projectId);
  if (!project) return;
  
  const message = JSON.stringify({ type, payload });
  
  for (const ws of project.clients) {
    if (ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

function handleMessage(ws: WebSocket, data: string) {
  const info = clients.get(ws);
  if (!info) return;
  
  info.lastActive = Date.now();
  
  try {
    const message = JSON.parse(data);
    const { type, payload } = message;
    
    switch (type) {
      case 'HEARTBEAT':
        ws.send(JSON.stringify({ type: 'HEARTBEAT_ACK', payload: { timestamp: Date.now() } }));
        break;
        
      case 'CELL_LOCK_REQUEST':
        handleCellLockRequest(ws, info, payload);
        break;
        
      case 'CELL_UNLOCK':
        handleCellUnlock(ws, info, payload);
        break;
        
      case 'CELL_UPDATE':
        broadcastToProject(info.projectId, 'CELL_UPDATE', {
          ...payload,
          userId: info.userId,
          userName: info.userName,
        }, ws);
        break;
        
      case 'ROW_ADDED':
      case 'ROW_DELETED':
      case 'ROWS_REORDERED':
      case 'FIELD_ADDED':
      case 'FIELD_UPDATED':
      case 'FIELD_DELETED':
      case 'FIELDS_REORDERED':
        broadcastToProject(info.projectId, type, {
          ...payload,
          userId: info.userId,
          userName: info.userName,
        }, ws);
        break;
        
      default:
        console.log(`[WS] Unknown message type: ${type}`);
    }
  } catch (err) {
    console.error('[WS] Failed to parse message:', err);
  }
}

function handleCellLockRequest(ws: WebSocket, info: ClientInfo, payload: any) {
  const { cellId, fieldId, rowId } = payload;
  const project = getProjectState(info.projectId);
  
  const existingLock = project.cellLocks.get(cellId);
  
  if (existingLock && existingLock.lockedBy !== info.userId) {
    ws.send(JSON.stringify({
      type: 'CELL_LOCK_RESPONSE',
      payload: {
        cellId,
        granted: false,
        reason: `Cell is locked by ${existingLock.lockedByName}`,
        lockedBy: existingLock.lockedBy,
        lockedByName: existingLock.lockedByName,
      },
    }));
    return;
  }
  
  const lock: CellLock = {
    cellId,
    fieldId,
    rowId,
    lockedBy: info.userId,
    lockedByName: info.userName,
    lockedAt: Date.now(),
  };
  
  project.cellLocks.set(cellId, lock);
  info.editingCells.set(cellId, { fieldId, rowId });
  
  ws.send(JSON.stringify({
    type: 'CELL_LOCK_RESPONSE',
    payload: { cellId, granted: true },
  }));
  
  broadcastToProject(info.projectId, 'CELL_LOCKED', {
    cellId,
    fieldId,
    rowId,
    lockedBy: info.userId,
    lockedByName: info.userName,
  }, ws);
}

function handleCellUnlock(ws: WebSocket, info: ClientInfo, payload: any) {
  const { cellId } = payload;
  const project = getProjectState(info.projectId);
  
  const lock = project.cellLocks.get(cellId);
  if (lock && lock.lockedBy === info.userId) {
    project.cellLocks.delete(cellId);
    info.editingCells.delete(cellId);
    
    broadcastToProject(info.projectId, 'CELL_UNLOCKED', {
      cellId,
      fieldId: lock.fieldId,
      rowId: lock.rowId,
    });
  }
}

// ============== 启动服务 ==============
async function startServer() {
  console.log('=== Custom Server (Combined Mode) 启动 ===');
  console.log(`模式: ${dev ? '开发' : '生产'}`);
  console.log(`端口: ${port}`);
  console.log(`WebSocket 路径: /ws`);
  
  // 初始化 Next.js
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  
  await app.prepare();
  console.log('✅ Next.js 已就绪');
  
  // 创建 HTTP 服务器
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const parsedUrl = parse(req.url!, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error('Error handling request:', err);
      res.statusCode = 500;
      res.end('Internal Server Error');
    }
  });
  
  // 创建 WebSocket 服务器
  const wss = new WebSocketServer({ 
    noServer: true,
    path: '/ws',
  });
  
  // 处理 WebSocket 升级请求
  server.on('upgrade', (request, socket, head) => {
    const { pathname, query } = parse(request.url!, true);
    
    // 只处理 /ws 路径
    if (pathname === '/ws') {
      const token = query.token as string;
      
      if (!token) {
        console.warn('[WS] Connection rejected: No token provided');
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      
      const tokenPayload = verifyWsToken(token);
      if (!tokenPayload) {
        console.warn('[WS] Connection rejected: Invalid token');
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      
      wss.handleUpgrade(request, socket, head, (ws) => {
        (ws as any).userId = tokenPayload.userId;
        wss.emit('connection', ws, request);
      });
    } else {
      // 非 /ws 路径，可能是 HMR 等 Next.js 内部 WebSocket
      // 不做处理，让 Next.js 自己处理
    }
  });
  
  // WebSocket 连接处理
  wss.on('connection', (ws: WebSocket, request: IncomingMessage) => {
    const userId = (ws as any).userId;
    const { query } = parse(request.url!, true);
    const projectId = query.projectId as string;
    const userName = decodeURIComponent(query.userName as string || 'Anonymous');
    
    if (!projectId) {
      console.warn('[WS] Connection rejected: No projectId');
      ws.close(4001, 'Missing projectId');
      return;
    }
    
    console.log(`[WS] ✅ Connected: userId=${userId}, projectId=${projectId}, userName=${userName}`);
    
    joinProject(ws, projectId, userId, userName);
    
    ws.on('message', (data) => {
      handleMessage(ws, data.toString());
    });
    
    ws.on('close', (code, reason) => {
      console.log(`[WS] ❌ Disconnected: userId=${userId}, code=${code}`);
      const info = clients.get(ws);
      if (info) {
        leaveProject(ws, info.projectId);
      }
    });
    
    ws.on('error', (err) => {
      console.error(`[WS] Error for userId=${userId}:`, err);
    });
  });
  
  // 启动服务器
  server.listen(port, () => {
    console.log(`✅ Server running at http://${hostname}:${port}`);
    console.log(`✅ WebSocket available at ws://${hostname}:${port}/ws`);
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
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
