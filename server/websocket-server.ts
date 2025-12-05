import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';

const PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 3001;
const INACTIVE_TIMEOUT = 30000; // 30秒无活动视为离线

// ============= 批处理配置 =============
const BATCH_INTERVAL_MS = 50; // 50ms 批处理窗口
const BATCH_MAX_SIZE = 100;   // 每批最多 100 条消息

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
  type: 'join' | 'leave' | 'heartbeat' | 'cell-focus' | 'cell-blur' | 'cell-update' | 'row-update' | 'project-update';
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

// 定期清理不活跃的客户端
setInterval(() => {
  const now = Date.now();
  clients.forEach((info, ws) => {
    if (now - info.lastActive > INACTIVE_TIMEOUT) {
      console.log(`Removing inactive client: ${info.userName}`);
      leaveProject(ws, info.projectId);
      ws.terminate();
    }
  });
}, 10000); // 每10秒检查一次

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

// 获取项目内的活跃用户列表
function getProjectUsers(projectId: string): ActiveUser[] {
  const projectClientSet = projectClients.get(projectId);
  if (!projectClientSet) return [];

  const users: ActiveUser[] = [];
  projectClientSet.forEach((ws) => {
    const info = clients.get(ws);
    if (info) {
      users.push({
        userId: info.userId,
        userName: info.userName,
        userAvatar: info.userAvatar,
        lastActive: info.lastActive,
        currentCell: info.currentCell,
      });
    }
  });
  return users;
}

// 处理客户端连接
wss.on('connection', (ws: WebSocket) => {
  console.log('New client connected');

  ws.on('message', (data: Buffer) => {
    try {
      const message: WSMessage = JSON.parse(data.toString());
      handleMessage(ws, message);
    } catch (e) {
      console.error('Failed to parse message:', e);
    }
  });

  ws.on('close', () => {
    handleDisconnect(ws);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    handleDisconnect(ws);
  });
});

// 处理消息
function handleMessage(ws: WebSocket, message: WSMessage) {
  const { type, payload } = message;
  const messageId = payload._messageId as string | undefined;

  // 更新客户端活跃时间
  const clientInfo = clients.get(ws);
  if (clientInfo) {
    clientInfo.lastActive = Date.now();
  }

  switch (type) {
    case 'join': {
      const { userId, userName, userAvatar, projectId } = payload as {
        userId: string;
        userName: string;
        userAvatar?: string;
        projectId: string;
      };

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
  }
}

// 离开项目
function leaveProject(ws: WebSocket, projectId: string) {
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
