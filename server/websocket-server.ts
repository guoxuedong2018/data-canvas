import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';

const PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 3001;
const INACTIVE_TIMEOUT = 30000; // 30秒无活动视为离线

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
      // 单元格数据更新，广播给项目内其他用户
      const info = clients.get(ws);
      if (info) {
        console.log(`Broadcasting cell-update from ${info.userName} in project ${info.projectId}`);
        broadcastToProject(info.projectId, {
          type: 'cell-update',
          payload,
        }, ws);
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'row-update': {
      // 行数据更新（添加/删除行）
      const info = clients.get(ws);
      if (info) {
        broadcastToProject(info.projectId, {
          type: 'row-update',
          payload,
        }, ws);
      }
      if (messageId) sendAck(ws, messageId);
      break;
    }

    case 'project-update': {
      // 项目结构更新（字段变更等）
      const info = clients.get(ws);
      if (info) {
        broadcastToProject(info.projectId, {
          type: 'project-update',
          payload,
        }, ws);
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
