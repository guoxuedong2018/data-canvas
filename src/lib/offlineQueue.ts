/**
 * 离线编辑队列管理器
 * 
 * 当网络断开时，将编辑操作存入队列
 * 网络恢复后自动重试
 */

const STORAGE_KEY = 'data_canvas_offline_queue';
const MAX_QUEUE_SIZE = 100; // 最大队列长度

export interface OfflineEdit {
  id: string;
  projectId: string;
  rowId: string;
  fieldId: string;
  value: unknown;
  timestamp: number;
  retries: number;
}

class OfflineQueueManager {
  private queue: OfflineEdit[] = [];
  private isProcessing = false;
  private listeners: Array<(queue: OfflineEdit[]) => void> = [];
  
  constructor() {
    // 从 localStorage 恢复队列
    if (typeof window !== 'undefined') {
      this.loadFromStorage();
      
      // 监听网络状态
      window.addEventListener('online', () => this.onOnline());
      window.addEventListener('offline', () => this.onOffline());
    }
  }
  
  /**
   * 从 localStorage 加载队列
   */
  private loadFromStorage(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.queue = JSON.parse(stored);
        console.log(`[OfflineQueue] 恢复 ${this.queue.length} 个待同步编辑`);
      }
    } catch (e) {
      console.error('[OfflineQueue] 加载失败:', e);
      this.queue = [];
    }
  }
  
  /**
   * 保存队列到 localStorage
   */
  private saveToStorage(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.queue));
    } catch (e) {
      console.error('[OfflineQueue] 保存失败:', e);
    }
  }
  
  /**
   * 添加编辑到队列
   */
  enqueue(projectId: string, rowId: string, fieldId: string, value: unknown): void {
    // 检查是否已有相同单元格的编辑，如有则更新
    const existingIndex = this.queue.findIndex(
      e => e.projectId === projectId && e.rowId === rowId && e.fieldId === fieldId
    );
    
    const edit: OfflineEdit = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      projectId,
      rowId,
      fieldId,
      value,
      timestamp: Date.now(),
      retries: 0
    };
    
    if (existingIndex >= 0) {
      // 更新已有的编辑
      this.queue[existingIndex] = edit;
    } else {
      // 添加新编辑
      if (this.queue.length >= MAX_QUEUE_SIZE) {
        // 队列已满，移除最旧的
        this.queue.shift();
      }
      this.queue.push(edit);
    }
    
    this.saveToStorage();
    this.notifyListeners();
    
    console.log(`[OfflineQueue] 已加入队列: ${rowId}:${fieldId}, 队列长度: ${this.queue.length}`);
  }
  
  /**
   * 网络恢复时触发
   */
  private onOnline(): void {
    console.log('[OfflineQueue] 网络已恢复，开始同步...');
    // 延迟一小段时间再同步，确保网络完全恢复
    setTimeout(() => {
      this.processQueue();
    }, 1000);
  }
  
  /**
   * 网络断开时触发
   */
  private onOffline(): void {
    console.log('[OfflineQueue] 网络已断开，编辑将存入队列');
  }
  
  /**
   * 手动触发同步（可从外部调用）
   */
  sync(): void {
    if (navigator.onLine && this.queue.length > 0) {
      this.processQueue();
    }
  }
  
  /**
   * 处理队列中的编辑
   */
  async processQueue(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) return;
    if (!navigator.onLine) return;
    
    this.isProcessing = true;
    
    const { cellApi } = await import('./api');
    
    // 从用户会话获取 userId
    let userId: string | null = null;
    try {
      const userSession = localStorage.getItem('data-canvas-user-session');
      if (userSession) {
        const user = JSON.parse(userSession);
        userId = user?.id;
      }
    } catch {
      // ignore
    }
    
    if (!userId) {
      console.warn('[OfflineQueue] 未找到用户ID，无法同步');
      this.isProcessing = false;
      return;
    }
    
    // 按项目分组处理
    const processed: string[] = [];
    
    for (const edit of [...this.queue]) {
      try {
        await cellApi.update(
          edit.projectId,
          edit.rowId,
          edit.fieldId,
          edit.value,
          userId
        );
        
        processed.push(edit.id);
        console.log(`[OfflineQueue] 同步成功: ${edit.rowId}:${edit.fieldId}`);
      } catch (error: unknown) {
        const err = error as { message?: string };
        edit.retries++;
        
        // 版本冲突或行不存在，放弃重试
        if (err.message?.includes('conflict') || 
            err.message?.includes('not found') ||
            edit.retries > 3) {
          processed.push(edit.id);
          console.warn(`[OfflineQueue] 放弃同步: ${edit.rowId}:${edit.fieldId}`, error);
        } else {
          console.warn(`[OfflineQueue] 同步失败，将重试: ${edit.rowId}:${edit.fieldId}`, error);
        }
      }
    }
    
    // 移除已处理的编辑
    this.queue = this.queue.filter(e => !processed.includes(e.id));
    this.saveToStorage();
    this.notifyListeners();
    
    this.isProcessing = false;
    
    // 如果还有剩余，稍后重试
    if (this.queue.length > 0) {
      setTimeout(() => this.processQueue(), 5000);
    } else {
      console.log('[OfflineQueue] 所有编辑已同步');
      // 通知用户
      try {
        const { notify } = await import('./notify');
        notify.success('离线编辑已同步');
      } catch {}
    }
  }
  
  /**
   * 获取队列长度
   */
  getQueueLength(): number {
    return this.queue.length;
  }
  
  /**
   * 检查是否有待同步的编辑
   */
  hasPendingEdits(): boolean {
    return this.queue.length > 0;
  }
  
  /**
   * 订阅队列变化
   */
  subscribe(callback: (queue: OfflineEdit[]) => void): () => void {
    this.listeners.push(callback);
    callback(this.queue);
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  }
  
  private notifyListeners(): void {
    this.listeners.forEach(l => l(this.queue));
  }
  
  /**
   * 清空队列（谨慎使用）
   */
  clear(): void {
    this.queue = [];
    this.saveToStorage();
    this.notifyListeners();
  }
}

export const offlineQueue = new OfflineQueueManager();
