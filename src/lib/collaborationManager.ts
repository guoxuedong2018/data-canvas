import type { ActiveUser } from '@/types';
import { realtimeApi } from './api';

/**
 * 单元格锁定结果
 */
export interface CellLockResult {
  success: boolean;
  holder?: {
    id: string;
    name: string;
  };
}

/**
 * 单元格锁定状态（用于 UI 显示）
 */
export interface CellLockState {
  rowId: string;
  fieldId: string;
  locked: boolean;
  userId?: string;
  userName?: string;
}

/**
 * 单元格锁定信息（服务端维护）
 */
export interface CellLock {
  rowId: string;
  fieldId: string;
  userId: string;
  userName: string;
  lockedAt: number;
  expiresAt: number;
}

/**
 * 锁请求响应结果
 */
export interface LockRequestResult {
  granted: boolean;
  lock?: CellLock;
  reason?: string;
}

/**
 * 获取 WebSocket URL
 * 优先使用环境变量，否则根据当前页面协议自动推断
 * http -> ws, https -> wss
 *
 * 支持两种模式：
 * 1. 独立 WS 服务：ws://host:3001 或 wss://ws.domain.com
 * 2. 合并模式：wss://domain.com/ws (与 Next.js 同端口)
 */
function getWebSocketUrl(): string {
  // 如果环境变量已设置，直接使用
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }

  // 服务端渲染时使用默认值
  if (typeof window === 'undefined') {
    return 'ws://localhost:3001';
  }

  // 客户端根据页面协议自动选择 ws/wss
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;

  // HTTPS 环境下，默认使用合并模式 (同端口 /ws 路径)
  // 这样可以避免 WSS 证书问题
  if (window.location.protocol === 'https:') {
    // 使用当前页面的端口（通常是 443，会被省略）
    const port = window.location.port ? `:${window.location.port}` : '';
    return `${protocol}//${host}${port}/ws`;
  }

  // HTTP 环境下，使用独立端口
  const port = process.env.NEXT_PUBLIC_WS_PORT || '3001';
  return `${protocol}//${host}:${port}`;
}

/**
 * 从 localStorage 获取 Access Token
 * 注意：key 必须与 api.ts 中的 TOKEN_KEY 保持一致
 */
function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('data_canvas_token');
}

/**
 * 解析 JWT Token 获取过期时间
 * 返回过期时间戳（毫秒），解析失败返回 0
 */
function getTokenExpiry(token: string): number {
  try {
    const payload = token.split('.')[1];
    if (!payload) return 0;
    const decoded = JSON.parse(atob(payload));
    return (decoded.exp || 0) * 1000; // exp 是秒，转换为毫秒
  } catch {
    return 0;
  }
}

/**
 * 检查 Token 是否即将过期（提前 5 分钟视为过期）
 */
function isTokenExpiringSoon(token: string): boolean {
  const expiry = getTokenExpiry(token);
  if (expiry === 0) return true; // 解析失败视为过期
  const buffer = 5 * 60 * 1000; // 5 分钟缓冲
  return Date.now() + buffer > expiry;
}

const WS_URL = getWebSocketUrl();
const HEARTBEAT_INTERVAL = 10000; // 10 seconds - 心跳间隔
const HEARTBEAT_TIMEOUT = 12000; // 12 seconds - 心跳超时 (比间隔稍长)
const RECONNECT_DELAY = 1000; // 1 second - 初始重连延迟 (更快重连)
const MAX_RECONNECT_ATTEMPTS = 15; // 最大重连次数
const LOCAL_CHANNEL_KEY = 'data-canvas-collab';
const MESSAGE_TIMEOUT = 5000; // 消息确认超时时间
const TOKEN_REFRESH_INTERVAL = 60 * 60 * 1000; // 1小时 - Token 有效期24小时，每小时刷新一次确保活跃
const DEBUG = process.env.NODE_ENV === 'development'; // 开发环境打印调试日志
// 依赖项目房间的消息：服务端在 join 成功前会直接丢弃它们
const ROOM_MESSAGE_TYPES = [
  'cell-focus',
  'cell-blur',
  'cell-update',
  'row-update',
  'project-update',
  'cell-lock-request',
  'cell-lock-release',
  'cell-typing',
];

type MessageHandler = (type: string, payload: Record<string, unknown>) => void;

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
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private heartbeatTimeoutTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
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
  private pendingQueue: Array<{ type: string; payload: Record<string, unknown>; projectId: string | null }> = []; // 等待发送的消息队列（记下入队时所属的项目）
  private joinedProjectId: string | null = null; // 已在当前连接上发出 join 的项目
  private joinSeq = 0; // 每次 join 递增，用于丢弃过期的令牌请求结果
  private joinRetried = false; // 令牌被拒后只重试一次
  private joinRetryTimer: NodeJS.Timeout | null = null; // 项目令牌获取失败后的退避重试
  private joinFetchFailures = 0;

  // 单元格锁定相关
  private pendingLockCallbacks: Map<string, (result: CellLockResult) => void> = new Map();
  private cellLockListeners: Array<(state: CellLockState) => void> = []; // 锁定状态变化监听器
  private cellLocks: Map<string, CellLock> = new Map(); // 本地锁缓存
  private pendingLockRequests: Map<string, { resolve: (result: LockRequestResult) => void }> = new Map();
  private lockListeners: Array<(action: 'acquired' | 'released', lock: CellLock) => void> = [];

  // Token 刷新相关
  private tokenRefreshTimer: NodeJS.Timeout | null = null;
  private lastTokenRefreshTime = 0;
  private storageListener: ((event: StorageEvent) => void) | null = null;
  private visibilityListener: (() => void) | null = null;
  private lastVisibleTime = Date.now(); // 上次页面可见时间

  // Typing 状态相关
  private typingStates: Map<string, { userId: string; userName: string; timestamp: number }> = new Map();
  private typingListeners: Array<
    (states: Map<string, { userId: string; userName: string; timestamp: number }>) => void
  > = [];
  private typingCleanupTimer: NodeJS.Timeout | null = null;

  // 连接 WebSocket
  private connect(): void {
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) {
      return;
    }

    this.isConnecting = true;
    this.setConnectionState('connecting');

    // ============== WebSocket 认证 ==============
    // 从 localStorage 获取 Access Token
    const token = getAccessToken();
    if (!token) {
      console.warn('[WS] ❌ No access token available, cannot connect');
      this.isConnecting = false;
      this.setConnectionState('disconnected');
      // 稍后重试（可能用户正在登录）
      this.scheduleReconnect();
      return;
    }

    // 检查 Token 是否即将过期，如果是则先刷新
    if (isTokenExpiringSoon(token)) {
      console.log('[WS] ⚠️ Token 即将过期，先刷新再连接...');
      this.isConnecting = false;
      this.checkAndRefreshToken().then(() => {
        // 刷新后重新连接
        this.connect();
      });
      return;
    }

    try {
      // 通过 Sec-WebSocket-Protocol 传递 token（避免代理丢弃 query string）
      // 格式: ["auth", token] - 第一个是固定前缀，第二个是 JWT token
      this.ws = new WebSocket(WS_URL, ['auth', token]);

      this.ws.onopen = () => {
        console.log('[WS] ✅ Connected to', WS_URL);
        this.isConnecting = false;
        this.reconnectAttempts = 0; // 重置重连计数
        this.setConnectionState('connected');

        // 如果有用户信息，发送加入消息
        if (this.currentUserId && this.currentProjectId) {
          // join 需要先换取项目令牌；队列消息在 join 发出后由 sendJoin 发送，确保 join 先被处理
          this.joinRetried = false;
          void this.sendJoin();
        } else {
          // 没有项目信息时直接发送队列
          this.flushPendingQueue();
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

      this.ws.onclose = (event) => {
        // 打印断开原因
        console.log(
          `[WS] ❌ Disconnected, code: ${event.code}, reason: ${event.reason || 'none'}, wasClean: ${event.wasClean}`,
        );
        this.isConnecting = false;
        this.joinedProjectId = null;
        this.setConnectionState('disconnected');
        this.stopHeartbeat();

        // 如果是认证失败（1008），等待 Token 刷新后重连
        if (event.code === 1008) {
          console.warn('[WS] Authentication failed (1008), waiting for token refresh');
          // 等待 2 秒，期望 HTTP API 已经刷新了 Token
          setTimeout(() => {
            if (!this.isConnecting && this.ws?.readyState === WebSocket.CLOSED) {
              console.log('[WS] 🔄 Retrying with refreshed token');
              this.connect();
            }
          }, 2000);
          return;
        }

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
    // join 尚未发出时（正在换取项目令牌），房间消息按"连接未就绪"处理
    const awaitingJoin = ROOM_MESSAGE_TYPES.includes(type) && this.joinedProjectId !== this.currentProjectId;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && !awaitingJoin) {
      this.ws.send(JSON.stringify({ type, payload }));
      if (DEBUG) console.log(`[WS] 📤 ${type}`, payload);
    } else {
      // WebSocket 未就绪时，关键消息加入队列避免丢失
      // join 不入队：它携带的项目令牌有效期很短，连接建立后 onopen 会重新 join
      // 锁请求与释放也要入队：丢掉的锁请求 5 秒后超时，会被编辑器当作"他人正在编辑"而关闭，输入的内容随之丢失
      const queueableTypes = [
        'cell-focus',
        'cell-blur',
        'cell-update',
        'row-update',
        'project-update',
        'cell-lock-request',
        'cell-lock-release',
      ];
      if (queueableTypes.includes(type)) {
        this.pendingQueue.push({ type, payload, projectId: this.currentProjectId });
        if (DEBUG) console.log(`[WS] ⏳ 消息入队 (${type})，队列长度: ${this.pendingQueue.length}`);
      }
    }
  }

  // 发送队列中的待发消息：只发属于刚加入项目的消息
  // 服务端把房间消息广播到连接当前所在的项目，旧项目的消息发出去会泄露给另一个项目的成员；
  // 它们只是实时通知（数据已经通过 HTTP 保存），直接丢弃
  private flushPendingQueue(): void {
    if (this.pendingQueue.length === 0) return;
    const queue = this.pendingQueue.filter((m) => m.projectId !== null && m.projectId === this.joinedProjectId);
    if (DEBUG)
      console.log(
        `[WS] 📤 发送队列中的 ${queue.length} 条消息，丢弃其他项目的 ${this.pendingQueue.length - queue.length} 条`,
      );
    this.pendingQueue = [];
    queue.forEach(({ type, payload }) => {
      this.send(type, payload);
    });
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
        reject,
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
  // 服务端无法查库，join 必须携带项目令牌（由 /api/projects/[id]/realtime-token 校验成员关系后签发）
  private async sendJoin(): Promise<void> {
    const userId = this.currentUserId;
    const projectId = this.currentProjectId;
    if (!userId || !projectId) return;
    // 连接未就绪时不处理：onopen 会重新 join
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.clearJoinRetry();
    const seq = ++this.joinSeq;
    let projectToken: string;
    try {
      projectToken = (await realtimeApi.getToken(projectId)).token;
      this.joinFetchFailures = 0;
    } catch (error) {
      console.warn(`[WS] ⚠️ 无法获取项目令牌，未加入项目 ${projectId}:`, (error as Error)?.message);
      // 无权限（401/403）不重试；应用服务暂时不可用（如发布中）时退避重试
      const status = (error as { status?: number })?.status;
      if (status !== 401 && status !== 403 && seq === this.joinSeq) {
        const delay = Math.min(2000 * Math.pow(2, this.joinFetchFailures++), 30000);
        this.joinRetryTimer = setTimeout(() => {
          this.joinRetryTimer = null;
          void this.sendJoin();
        }, delay);
      }
      return;
    }

    // 等待令牌期间可能已切换项目、退出登录、断线，或已有更新的 join
    if (seq !== this.joinSeq || this.currentUserId !== userId || this.currentProjectId !== projectId) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.send('join', {
      userId,
      userName: this.currentUserName || 'Unknown',
      userAvatar: this.currentUserAvatar,
      projectId,
      projectToken,
    });
    this.joinedProjectId = projectId;
    this.flushPendingQueue();
  }

  private clearJoinRetry(): void {
    if (this.joinRetryTimer) {
      clearTimeout(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
  }

  // 设置连接状态
  private setConnectionState(state: 'disconnected' | 'connecting' | 'connected'): void {
    this.connectionState = state;
    this.connectionStateListeners.forEach((listener) => listener(state));
  }

  // 处理收到的消息
  private handleMessage(message: { type: string; payload?: Record<string, unknown> }): void {
    const { type, payload } = message;

    // 调试日志
    if (DEBUG && type !== 'heartbeat-ack') {
      console.log(`[WS] 📥 ${type}`, payload);
    }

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
        if (DEBUG)
          console.log(
            `[WS] 👥 users-update: ${users.length} 用户在线`,
            users.map((u) => u.userName),
          );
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

      case 'join-error': {
        // 服务端拒绝 join（项目令牌缺失/无效）
        const { projectId, code, message } = payload as { projectId?: string; code?: string; message?: string };
        console.warn(`[WS] ❌ join 被拒绝: ${code} - ${message}`);
        if (projectId !== this.currentProjectId) break;
        this.joinedProjectId = null;
        // 令牌可能在发送前过期（如设备休眠），换新令牌重试一次
        if (code === 'PROJECT_TOKEN_INVALID' && !this.joinRetried) {
          this.joinRetried = true;
          void this.sendJoin();
        }
        break;
      }

      case 'cell-lock-response': {
        // 锁请求响应
        const { rowId, fieldId, granted, lock, reason } = payload as {
          rowId: string;
          fieldId: string;
          granted: boolean;
          lock?: CellLock;
          reason?: string;
        };
        const key = `${rowId}:${fieldId}`;

        // 先检查 pendingLockCallbacks（requestCellLock 使用）
        const callback = this.pendingLockCallbacks.get(key);
        if (callback) {
          this.pendingLockCallbacks.delete(key);
          callback({
            success: granted,
            holder: lock ? { id: lock.userId, name: lock.userName } : undefined,
          });
        }

        // 再检查 pendingLockRequests（兼容旧逻辑）
        const pending = this.pendingLockRequests.get(key);
        if (pending) {
          this.pendingLockRequests.delete(key);
          pending.resolve({ granted, lock, reason });
        }

        // 更新本地锁缓存
        if (granted && lock) {
          this.cellLocks.set(key, lock);
        }
        break;
      }

      case 'cell-lock-acquired': {
        // 其他用户获取了锁
        const { lock } = payload as { lock: CellLock };
        if (lock) {
          const key = `${lock.rowId}:${lock.fieldId}`;
          this.cellLocks.set(key, lock);
          // 通知锁状态监听器
          this.lockListeners.forEach((listener) => listener('acquired', lock));
        }
        break;
      }

      case 'cell-lock-released': {
        // 锁被释放
        const { rowId, fieldId } = payload as { rowId: string; fieldId: string };
        const key = `${rowId}:${fieldId}`;
        const lock = this.cellLocks.get(key);
        this.cellLocks.delete(key);
        // 通知锁状态监听器
        this.lockListeners.forEach((listener) =>
          listener('released', {
            rowId,
            fieldId,
            userId: lock?.userId || '',
            userName: lock?.userName || '',
            lockedAt: 0,
            expiresAt: 0,
          }),
        );
        break;
      }

      case 'cell-typing': {
        // 其他用户正在输入
        const { rowId, fieldId, isTyping, userId, userName } = payload as {
          rowId: string;
          fieldId: string;
          isTyping: boolean;
          userId: string;
          userName: string;
        };
        const key = `${rowId}:${fieldId}`;
        if (isTyping) {
          this.typingStates.set(key, { userId, userName, timestamp: Date.now() });
        } else {
          this.typingStates.delete(key);
        }
        // 通知监听器
        this.notifyTypingListeners();
        break;
      }

      case 'cell-update':
      case 'row-update':
      case 'project-update': {
        // 通知消息处理器
        this.messageHandlers.forEach((handler) => handler(type, payload));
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
          messages.forEach((msg) => {
            // 递归处理每条消息
            this.handleMessage({ type: msg.type, payload: msg.payload });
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
      this.connectionStateListeners.forEach((listener) => listener('failed'));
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
      console.log(
        `WebSocket: Reconnecting (${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}) in ${delay / 1000}s...`,
      );
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  // 开始会话（用户上线）
  startSession(userId: string, userName: string, userAvatar?: string, projectId?: string): void {
    if (DEBUG) console.log(`[WS] 🚀 startSession: user=${userName}, project=${projectId || 'none'}`);

    const hadProject = !!this.currentProjectId;
    const projectChanged = projectId && this.currentProjectId !== projectId;

    this.currentUserId = userId;
    this.currentUserName = userName;
    this.currentUserAvatar = userAvatar;
    this.currentProjectId = projectId || null;

    // 连接 WebSocket
    this.connect();

    // 如果连接已就绪且项目变化了，立即发送 join
    if (this.ws && this.ws.readyState === WebSocket.OPEN && projectId) {
      if (projectChanged || !hadProject) {
        if (DEBUG) console.log(`[WS] 📤 立即发送 join (连接已就绪)`);
        this.joinedProjectId = null;
        this.joinRetried = false;
        void this.sendJoin();
      }
    }

    // 本地 BroadcastChannel（同一浏览器的标签页同步）
    try {
      this.localChannel = new BroadcastChannel(LOCAL_CHANNEL_KEY);
      this.localChannel.onmessage = (event) => {
        if (event?.data?.type && event.data.payload) {
          this.messageHandlers.forEach((handler) => handler(event.data.type, event.data.payload));
        }
      };
    } catch {
      this.localChannel = null;
    }

    // 启动 Token 自动刷新机制
    this.startTokenRefresh();

    // 监听 localStorage Token 变化（HTTP API 刷新时自动重连）
    this.startStorageListener();

    // 监听页面可见性变化（处理长时间休眠后重连）
    this.startVisibilityListener();

    // 页面关闭时清理
    window.addEventListener('beforeunload', this.handleBeforeUnload);
  }

  // 切换项目
  switchProject(projectId: string): void {
    if (DEBUG) console.log(`[WS] 🔄 switchProject: ${this.currentProjectId} -> ${projectId}`);

    // 如果是同一个项目，检查是否已经有用户列表
    if (this.currentProjectId === projectId) {
      // 如果用户列表为空，可能之前 join 失败了，重新发送
      if (this.cachedUsers.length === 0 && this.ws?.readyState === WebSocket.OPEN) {
        if (DEBUG) console.log(`[WS] ⚠️ 同项目但无用户列表，重新发送 join`);
        void this.sendJoin();
      } else {
        if (DEBUG) console.log(`[WS] ℹ️ 已在该项目，跳过`);
      }
      return;
    }

    // 离开旧项目
    if (this.currentProjectId) {
      this.send('leave', { projectId: this.currentProjectId });
    }

    this.currentProjectId = projectId;
    this.cachedUsers = [];
    this.joinedProjectId = null;
    this.joinRetried = false;

    // 加入新项目
    if (this.ws?.readyState === WebSocket.OPEN) {
      void this.sendJoin();
    } else {
      // WebSocket 还未连接：连接建立后 onopen 会为当前项目发送 join，这里只需触发重连
      if (DEBUG) console.log(`[WS] ⏳ WebSocket 未就绪，连接后再 join，尝试重连`);
      // 如果没在连接中，触发连接
      if (!this.isConnecting && (!this.ws || this.ws.readyState === WebSocket.CLOSED)) {
        this.connect();
      }
    }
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
    this.joinedProjectId = null;
    this.pendingQueue = []; // 退出登录后不能由下一个登录的用户发出
    this.clearJoinRetry();

    this.stopHeartbeat();
    this.stopTokenRefresh();
    this.stopStorageListener();
    this.stopVisibilityListener();

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    if (this.localChannel) {
      try {
        this.localChannel.close();
      } catch {}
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

  // 广播输入状态
  broadcastTyping(rowId: string, fieldId: string, isTyping: boolean): void {
    this.send('cell-typing', { rowId, fieldId, isTyping });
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
      this.connectionStateListeners = this.connectionStateListeners.filter((l) => l !== callback);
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

  // ============== Token 自动刷新机制 ==============
  // 启动 Token 自动刷新（主动定时刷新）
  private startTokenRefresh(): void {
    this.stopTokenRefresh();

    // 每 1 小时检查一次（Token 有效期 24 小时）
    this.tokenRefreshTimer = setInterval(() => {
      this.checkAndRefreshToken();
    }, TOKEN_REFRESH_INTERVAL);

    console.log('[WS] 🔄 Token auto-refresh started (interval: 60min)');
  }

  // 停止 Token 自动刷新
  private stopTokenRefresh(): void {
    if (this.tokenRefreshTimer) {
      clearInterval(this.tokenRefreshTimer);
      this.tokenRefreshTimer = null;
    }
  }

  // 检查并刷新 Token（主动刷新）
  private async checkAndRefreshToken(): Promise<void> {
    const now = Date.now();
    // 防止频繁刷新（最少间隔 1 分钟）
    if (now - this.lastTokenRefreshTime < 60000) {
      return;
    }

    console.log('[WS] 🔄 主动检查 Token 刷新...');
    this.lastTokenRefreshTime = now;

    // 检查 Refresh Token 是否存在
    const refreshToken = localStorage.getItem('data_canvas_refresh_token');
    if (!refreshToken) {
      console.warn('[WS] ⚠️ 没有 Refresh Token，跳过刷新');
      return;
    }

    // 通过调用 API 刷新 Token
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.accessToken) {
          // ⭐ 关键：将新 Token 存入 localStorage
          localStorage.setItem('data_canvas_token', data.accessToken);
          console.log('[WS] ✅ Token 已刷新并保存');

          // 如果当前连接正常，重连以使用新 Token
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.reconnect();
          } else if (this.connectionState !== 'connected') {
            // 如果断开了，尝试重新连接
            this.connect();
          }
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        console.warn('[WS] ⚠️ Token 刷新失败:', response.status, errorData.error || '');

        // 如果是 401，说明 Refresh Token 也过期了，需要重新登录
        if (response.status === 401) {
          console.error('[WS] ❌ Refresh Token 已过期，需要重新登录');
          // 清除本地 Token
          localStorage.removeItem('data_canvas_token');
          localStorage.removeItem('data_canvas_refresh_token');
          // 触发重新登录（可以通过事件通知 UI）
          window.dispatchEvent(new CustomEvent('auth:expired'));
        }
      }
    } catch (error) {
      console.warn('[WS] ⚠️ Token 刷新请求失败:', error);
    }
  }

  // 监听 localStorage Token 变化（被动刷新，由 HTTP API 触发）
  private startStorageListener(): void {
    this.stopStorageListener();

    this.storageListener = (event: StorageEvent) => {
      // 监听 Token 变化
      if (event.key === 'data_canvas_token' && event.newValue && event.newValue !== event.oldValue) {
        console.log('[WS] 📢 Token 已更新（HTTP API 刷新），准备重连...');
        // 短暂延迟确保 localStorage 已完全更新
        setTimeout(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.reconnect();
          }
        }, 100);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.storageListener);
    }
  }

  // 停止监听 localStorage
  private stopStorageListener(): void {
    if (this.storageListener && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
      this.storageListener = null;
    }
  }

  // ============== 页面可见性监听 ==============
  // 当页面重新激活时检查连接状态，处理长时间休眠后 Token 过期的情况
  private startVisibilityListener(): void {
    this.stopVisibilityListener();

    this.visibilityListener = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        const hiddenDuration = now - this.lastVisibleTime;

        console.log(`[WS] 📢 页面重新激活，隐藏时长: ${Math.round(hiddenDuration / 1000)}s`);

        // 如果隐藏超过 1 分钟，检查连接状态
        if (hiddenDuration > 60 * 1000) {
          // 无论连接状态如何，都先刷新 Token
          console.log('[WS] 🔄 页面恢复活跃，检查 Token 状态...');
          this.checkAndRefreshToken().then(() => {
            // 刷新后检查连接
            if (this.connectionState !== 'connected') {
              console.log('[WS] 🔄 尝试重新连接...');
              this.connect();
            }
          });
        } else if (this.connectionState !== 'connected') {
          // 短时间隐藏但断开了，直接重连
          console.log('[WS] 🔄 短时间隐藏后断开，尝试重连...');
          this.connect();
        }

        this.lastVisibleTime = now;
      } else {
        // 页面隐藏时记录时间
        this.lastVisibleTime = Date.now();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityListener);
    }
  }

  // 停止页面可见性监听
  private stopVisibilityListener(): void {
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  // 检查单元格是否被其他用户编辑
  isCellBeingEdited(rowId: string, fieldId: string): { isEditing: boolean; user?: ActiveUser } {
    const otherUser = this.cachedUsers.find(
      (u) => u.userId !== this.currentUserId && u.currentCell?.rowId === rowId && u.currentCell?.fieldId === fieldId,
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
    if (DEBUG) console.log(`[WS] 👥 subscribe: 当前 cachedUsers=${this.cachedUsers.length}`);
    callback(this.cachedUsers);

    // 返回取消订阅函数
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  // 订阅消息（单元格更新、行更新、项目更新）
  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.push(handler);
    return () => {
      this.messageHandlers = this.messageHandlers.filter((h) => h !== handler);
    };
  }

  // 通知所有监听器
  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener(this.cachedUsers));
  }

  // 获取其他活跃用户（不包括当前用户）
  getOtherActiveUsers(): ActiveUser[] {
    return this.cachedUsers.filter((u) => u.userId !== this.currentUserId);
  }

  // 获取所有活跃用户（静态方法，用于兼容旧代码）
  static getActiveUsers(): ActiveUser[] {
    return collaborationManager.cachedUsers;
  }

  // ============== 单元格锁定相关方法 ==============

  /**
   * 请求单元格锁定
   * @returns Promise<CellLockResult> 锁定结果
   */
  requestCellLock(rowId: string, fieldId: string): Promise<CellLockResult> {
    return new Promise((resolve) => {
      if (!this.currentProjectId || !this.currentUserId) {
        console.warn('[Lock] 无法请求锁：缺少 projectId 或 userId');
        resolve({ success: false });
        return;
      }

      // 检查 WebSocket 状态
      const wsState = this.ws?.readyState;
      const wsStateStr =
        wsState === WebSocket.OPEN
          ? 'OPEN'
          : wsState === WebSocket.CONNECTING
            ? 'CONNECTING'
            : wsState === WebSocket.CLOSING
              ? 'CLOSING'
              : wsState === WebSocket.CLOSED
                ? 'CLOSED'
                : 'NONE';
      console.log(`[Lock] 请求锁: ${rowId}:${fieldId}, WS状态: ${wsStateStr}`);

      const lockKey = `${rowId}:${fieldId}`;

      // 设置回调
      this.pendingLockCallbacks.set(lockKey, resolve);

      // 发送锁定请求
      this.send('cell-lock-request', {
        projectId: this.currentProjectId,
        rowId,
        fieldId,
        userId: this.currentUserId,
        userName: this.currentUserName || 'Unknown',
      });

      // 超时处理（5秒）
      setTimeout(() => {
        if (this.pendingLockCallbacks.has(lockKey)) {
          console.warn(`[Lock] 锁请求超时: ${lockKey}`);
          this.pendingLockCallbacks.delete(lockKey);
          resolve({ success: false });
        }
      }, 5000);
    });
  }

  /**
   * 释放单元格锁定
   */
  releaseCellLock(rowId: string, fieldId: string): void {
    if (!this.currentProjectId || !this.currentUserId) {
      return;
    }

    this.send('cell-lock-release', {
      projectId: this.currentProjectId,
      rowId,
      fieldId,
      userId: this.currentUserId,
    });
  }

  /**
   * 订阅单元格锁定状态变化
   */
  onCellLockChange(callback: (state: CellLockState) => void): () => void {
    this.cellLockListeners.push(callback);
    return () => {
      this.cellLockListeners = this.cellLockListeners.filter((l) => l !== callback);
    };
  }

  /**
   * 通知单元格锁定状态变化
   */
  private notifyCellLockListeners(state: CellLockState): void {
    this.cellLockListeners.forEach((listener) => listener(state));
  }

  /**
   * 订阅 typing 状态变化
   */
  onTypingChange(
    callback: (states: Map<string, { userId: string; userName: string; timestamp: number }>) => void,
  ): () => void {
    this.typingListeners.push(callback);
    // 立即通知当前状态
    callback(this.typingStates);
    // 启动清理定时器
    this.startTypingCleanup();
    return () => {
      this.typingListeners = this.typingListeners.filter((l) => l !== callback);
    };
  }

  /**
   * 获取某个单元格的输入状态
   */
  getCellTypingState(rowId: string, fieldId: string): { userId: string; userName: string } | null {
    const key = `${rowId}:${fieldId}`;
    const state = this.typingStates.get(key);
    if (state && state.userId !== this.currentUserId) {
      return { userId: state.userId, userName: state.userName };
    }
    return null;
  }

  /**
   * 通知 typing 监听器
   */
  private notifyTypingListeners(): void {
    this.typingListeners.forEach((listener) => listener(this.typingStates));
  }

  /**
   * 启动 typing 状态清理定时器（5秒无更新自动清除）
   */
  private startTypingCleanup(): void {
    if (this.typingCleanupTimer) return;
    this.typingCleanupTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [key, state] of this.typingStates.entries()) {
        // 5秒无更新则自动清除
        if (now - state.timestamp > 5000) {
          this.typingStates.delete(key);
          changed = true;
        }
      }
      if (changed) {
        this.notifyTypingListeners();
      }
    }, 1000);
  }
}

// 创建单例实例
export const collaborationManager = new CollaborationManager();
