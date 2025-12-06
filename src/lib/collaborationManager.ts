import type { ActiveUser } from '@/types';

declare const process: { env: { NEXT_PUBLIC_WS_URL?: string } };

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3001';
const HEARTBEAT_INTERVAL = 15000; // 15 seconds - 减少心跳频率
const HEARTBEAT_TIMEOUT = 20000; // 20 seconds - 心跳超时时间
const RECONNECT_DELAY = 2000; // 2 seconds - 初始重连延迟
const MAX_RECONNECT_ATTEMPTS = 10; // 最大重连次数
const LOCAL_CHANNEL_KEY = 'data-canvas-collab';
const MESSAGE_TIMEOUT = 5000; // 消息确认超时时间

type MessageHandler = (type: string, payload: Record<string, unknown>) => void;
type TimerId = ReturnType<typeof setTimeout>;

interface PendingMessage {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
  resolve: () => void;
  reject: (error: Error) => void;
}

export class CollaborationManager {
  private ws: WebSocket | null = null;
  private currentUserId: string | null = null;
  private currentUserName: string | null = null;
  private currentUserAvatar: string | undefined = undefined;
  private currentProjectId: string | null = null;
  private heartbeatTimer: TimerId | null = null;
  private heartbeatTimeoutTimer: TimerId | null = null;
  private reconnectTimer: TimerId | null = null;
  private reconnectAttempts = 0;
  private listeners: Array<(users: ActiveUser[]) => void> = [];
  private messageHandlers: MessageHandler[] = [];
  private cachedUsers: ActiveUser[] = [];
  private localChannel: BroadcastChannel | null = null;
  private isConnecting = false;
  private pendingMessages: Map<string, PendingMessage> = new Map();
  private messageIdCounter = 0;
  private connectionState: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private connectionStateListeners: Array<(state: string) => void> = [];

  // 连接 WebSocket
  private connect(): void {
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) {
      return;
    }

    this.isConnecting = true;
    this.setConnectionState('connecting');

    try {
      this.ws = new WebSocket(WS_URL);

      this.ws.onopen = () => {
        console.log('WebSocket: Connected');
        this.isConnecting = false;
        this.reconnectAttempts = 0; // 重置重连计数
        this.setConnectionState('connected');

        // 如果有用户信息，发送加入消息
        if (this.currentUserId && this.currentProjectId) {
          this.sendJoin();
        }

        // 启动心跳
        this.startHeartbeat();
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (e) {
          console.warn('WebSocket: Failed to parse message:', e);
        }
      };

      this.ws.onclose = () => {
        // 只在首次断开时打印，避免重连时刷屏
        if (this.reconnectAttempts === 0) {
          console.log('WebSocket: Disconnected');
        }
        this.isConnecting = false;
        this.setConnectionState('disconnected');
        this.stopHeartbeat();
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        // WebSocket 错误通常会触发 onclose，不需要重复打印
        this.isConnecting = false;
      };
    } catch (e) {
      console.warn('WebSocket: Failed to create connection');
      this.isConnecting = false;
      this.setConnectionState('disconnected');
      this.scheduleReconnect();
    }
  }

  // 发送消息（基础方法）
  private send(type: string, payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  // 生成消息ID
  private generateMessageId(): string {
    return `msg-${Date.now()}-${++this.messageIdCounter}`;
  }

  // 发送带确认的消息
  private sendWithAck(type: string, payload: Record<string, unknown>): Promise<void> {
    return new Promise((resolve, reject) => {
      const messageId = this.generateMessageId();
      const message: PendingMessage = {
        id: messageId,
        type,
        payload,
        timestamp: Date.now(),
        retries: 0,
        resolve,
        reject
      };

      this.pendingMessages.set(messageId, message);

      // 发送消息
      this.send(type, { ...payload, _messageId: messageId });

      // 设置超时
      setTimeout(() => {
        const pending = this.pendingMessages.get(messageId);
        if (pending) {
          this.pendingMessages.delete(messageId);
          // 超时不报错，静默处理（消息可能已经成功）
          resolve();
        }
      }, MESSAGE_TIMEOUT);
    });
  }

  // 发送加入消息
  private sendJoin(): void {
    if (!this.currentUserId || !this.currentProjectId) return;
    this.send('join', {
      userId: this.currentUserId,
      userName: this.currentUserName || 'Unknown',
      userAvatar: this.currentUserAvatar,
      projectId: this.currentProjectId,
    });
  }

  // 设置连接状态
  private setConnectionState(state: 'disconnected' | 'connecting' | 'connected'): void {
    this.connectionState = state;
    this.connectionStateListeners.forEach(listener => listener(state));
  }

  // 处理收到的消息
  private handleMessage(message: { type: string; payload?: Record<string, unknown> }): void {
    const { type, payload } = message;
    
    // 确保 payload 存在
    if (!payload) {
      // 对于某些消息类型，payload 可能不存在
      if (type === 'heartbeat-ack') {
        this.resetHeartbeatTimeout();
      }
      return;
    }

    // 处理消息确认
    if (payload._messageId) {
      const pending = this.pendingMessages.get(payload._messageId as string);
      if (pending) {
        this.pendingMessages.delete(payload._messageId as string);
        pending.resolve();
      }
    }

    // 重置心跳超时（收到任何消息表示连接正常）
    this.resetHeartbeatTimeout();

    switch (type) {
      case 'users-update': {
        const users = payload.users as ActiveUser[];
        this.cachedUsers = users;
        this.notifyListeners();
        break;
      }

      case 'heartbeat-ack': {
        // 心跳确认 - 连接正常
        break;
      }

      case 'message-ack': {
        // 消息确认已在上面处理
        break;
      }

      case 'cell-update':
      case 'row-update':
      case 'project-update': {
        // 通知消息处理器
        this.messageHandlers.forEach(handler => handler(type, payload));
        // 同时通过本地 BroadcastChannel 通知其他标签页
        if (this.localChannel) {
          this.localChannel.postMessage({ type, payload });
        }
        break;
      }

      case 'batch': {
        // 批量消息处理：服务端将多条消息合并发送
        const messages = payload.messages as Array<{ type: string; payload: Record<string, unknown> }>;
        if (Array.isArray(messages)) {
          messages.forEach(msg => {
            // 递归处理每条消息
            this.messageHandlers.forEach(handler => handler(msg.type, msg.payload));
            // 同时通过本地 BroadcastChannel 通知其他标签页
            if (this.localChannel) {
              this.localChannel.postMessage({ type: msg.type, payload: msg.payload });
            }
          });
        }
        break;
      }
    }
  }

  // 重置心跳超时
  private resetHeartbeatTimeout(): void {
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
    }
    this.heartbeatTimeoutTimer = setTimeout(() => {
      console.warn('Heartbeat timeout, reconnecting...');
      this.handleHeartbeatTimeout();
    }, HEARTBEAT_TIMEOUT);
  }

  // 处理心跳超时
  private handleHeartbeatTimeout(): void {
    // 关闭当前连接，触发重连
    if (this.ws) {
      this.ws.close();
    }
  }

  // 启动心跳
  private startHeartbeat(): void {
    this.stopHeartbeat();
    // 立即开始心跳超时检测
    this.resetHeartbeatTimeout();
    this.heartbeatTimer = setInterval(() => {
      this.send('heartbeat', {});
    }, HEARTBEAT_INTERVAL);
  }

  // 停止心跳
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
  }

  // 计划重连
  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (!this.currentUserId) return; // 用户已退出，不重连
    
    // 检查重连次数
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      // 使用 warn 而非 error，因为这是预期的行为（服务器可能未运行）
      console.warn('WebSocket: Max reconnect attempts reached. Collaboration features disabled.');
      this.connectionStateListeners.forEach(listener => listener('failed'));
      // 60秒后重置重连计数，允许用户操作后再次尝试
      setTimeout(() => {
        this.reconnectAttempts = 0;
      }, 60000);
      return;
    }

    this.reconnectAttempts++;
    // 指数退避：2s, 4s, 8s, 16s, 最大30s
    const delay = Math.min(RECONNECT_DELAY * Math.pow(2, this.reconnectAttempts - 1), 30000);
    if (this.reconnectAttempts <= 3) {
      // 只在前几次重连时打印日志，避免日志刷屏
      console.log(`WebSocket: Reconnecting (${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}) in ${delay/1000}s...`);
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  // 开始会话（用户上线）
  startSession(userId: string, userName: string, userAvatar?: string, projectId?: string): void {
    this.currentUserId = userId;
    this.currentUserName = userName;
    this.currentUserAvatar = userAvatar;
    this.currentProjectId = projectId || null;

    // 连接 WebSocket
    this.connect();

    // 本地 BroadcastChannel（同一浏览器的标签页同步）
    try {
      this.localChannel = new BroadcastChannel(LOCAL_CHANNEL_KEY);
      this.localChannel.onmessage = (event) => {
        if (event?.data?.type && event.data.payload) {
          this.messageHandlers.forEach(handler => handler(event.data.type, event.data.payload));
        }
      };
    } catch {
      this.localChannel = null;
    }

    // 页面关闭时清理
    window.addEventListener('beforeunload', this.handleBeforeUnload);
  }

  // 切换项目
  switchProject(projectId: string): void {
    if (this.currentProjectId === projectId) return;

    // 离开旧项目
    if (this.currentProjectId) {
      this.send('leave', { projectId: this.currentProjectId });
    }

    this.currentProjectId = projectId;
    this.cachedUsers = [];

    // 加入新项目
    this.sendJoin();
  }

  // 结束会话（用户下线）
  endSession(): void {
    // 发送离开消息
    if (this.currentProjectId) {
      this.send('leave', { projectId: this.currentProjectId });
    }

    this.currentUserId = null;
    this.currentUserName = null;
    this.currentUserAvatar = undefined;
    this.currentProjectId = null;
    this.cachedUsers = [];

    this.stopHeartbeat();

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    if (this.localChannel) {
      try { this.localChannel.close(); } catch {}
      this.localChannel = null;
    }

    window.removeEventListener('beforeunload', this.handleBeforeUnload);
  }

  // 页面关闭处理
  private handleBeforeUnload = (): void => {
    if (this.currentProjectId) {
      this.send('leave', { projectId: this.currentProjectId });
    }
  };

  // 更新当前用户编辑的单元格
  updateCurrentCell(rowId: string | null, fieldId: string | null): void {
    if (!this.currentUserId) return;

    if (rowId && fieldId) {
      this.send('cell-focus', { rowId, fieldId });
    } else {
      this.send('cell-blur', {});
    }
  }

  // 广播单元格更新
  broadcastCellUpdate(rowId: string, fieldId: string, value: unknown): void {
    this.send('cell-update', { rowId, fieldId, value });
  }

  // 广播行更新
  broadcastRowUpdate(action: 'add' | 'delete' | 'reorder', data: Record<string, unknown>): void {
    this.send('row-update', { action, ...data });
  }

  // 广播项目更新
  broadcastProjectUpdate(action: string, data: Record<string, unknown>): void {
    this.send('project-update', { action, ...data });
  }

  // 获取当前用户ID
  getCurrentUserId(): string | null {
    return this.currentUserId;
  }

  // 获取当前连接状态
  getConnectionState(): string {
    return this.connectionState;
  }

  // 订阅连接状态变化
  onConnectionStateChange(callback: (state: string) => void): () => void {
    this.connectionStateListeners.push(callback);
    // 立即通知当前状态
    callback(this.connectionState);
    return () => {
      this.connectionStateListeners = this.connectionStateListeners.filter(l => l !== callback);
    };
  }

  // 手动重连
  reconnect(): void {
    this.reconnectAttempts = 0; // 重置计数
    if (this.ws) {
      this.ws.close();
    }
    this.connect();
  }

  // 检查单元格是否被其他用户编辑
  isCellBeingEdited(rowId: string, fieldId: string): { isEditing: boolean; user?: ActiveUser } {
    const otherUser = this.cachedUsers.find(
      u => u.userId !== this.currentUserId &&
      u.currentCell?.rowId === rowId &&
      u.currentCell?.fieldId === fieldId
    );
    return {
      isEditing: !!otherUser,
      user: otherUser,
    };
  }

  // 订阅活跃用户变化
  subscribe(callback: (users: ActiveUser[]) => void): () => void {
    this.listeners.push(callback);

    // 立即通知一次
    callback(this.cachedUsers);

    // 返回取消订阅函数
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  }

  // 订阅消息（单元格更新、行更新、项目更新）
  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.push(handler);
    return () => {
      this.messageHandlers = this.messageHandlers.filter(h => h !== handler);
    };
  }

  // 通知所有监听器
  private notifyListeners(): void {
    this.listeners.forEach(listener => listener(this.cachedUsers));
  }

  // 获取其他活跃用户（不包括当前用户）
  getOtherActiveUsers(): ActiveUser[] {
    return this.cachedUsers.filter(u => u.userId !== this.currentUserId);
  }

  // 获取所有活跃用户（静态方法，用于兼容旧代码）
  static getActiveUsers(): ActiveUser[] {
    return collaborationManager.cachedUsers;
  }
}

// 创建单例实例
export const collaborationManager = new CollaborationManager();
