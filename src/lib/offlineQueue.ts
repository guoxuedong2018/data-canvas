/**
 * 离线编辑队列管理器
 * 
 * 当网络断开时，将编辑操作存入队列
 * 网络恢复后自动重试
 */

const STORAGE_KEY = 'data_canvas_offline_queue';
const FAILED_STORAGE_KEY = 'data_canvas_failed_edits';
const MAX_QUEUE_SIZE = 100; // 最大队列长度
const MAX_FAILED_SIZE = 50; // 最大失败记录数

export interface OfflineEdit {
  id: string;
  projectId: string;
  rowId: string;
  fieldId: string;
  value: unknown;
  timestamp: number;
  retries: number;
}

export interface FailedEdit {
  id: string;
  projectId: string;
  rowId: string;
  fieldId: string;
  value: unknown;
  timestamp: number;
  failedAt: number;
  reason: string;
}

class OfflineQueueManager {
  private queue: OfflineEdit[] = [];
  private failedEdits: FailedEdit[] = [];
  private isProcessing = false;
  private listeners: Array<(queue: OfflineEdit[]) => void> = [];
  private failedListeners: Array<(failed: FailedEdit[]) => void> = [];
  
  constructor() {
    // 从 localStorage 恢复队列
    if (typeof window !== 'undefined') {
      this.loadFromStorage();
      this.loadFailedFromStorage();
      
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
   * 从 localStorage 加载失败记录
   */
  private loadFailedFromStorage(): void {
    try {
      const stored = localStorage.getItem(FAILED_STORAGE_KEY);
      if (stored) {
        this.failedEdits = JSON.parse(stored);
        if (this.failedEdits.length > 0) {
          console.log(`[OfflineQueue] 恢复 ${this.failedEdits.length} 个失败记录`);
        }
      }
    } catch (e) {
      console.error('[OfflineQueue] 加载失败记录失败:', e);
      this.failedEdits = [];
    }
  }
  
  /**
   * 保存失败记录到 localStorage
   */
  private saveFailedToStorage(): void {
    try {
      localStorage.setItem(FAILED_STORAGE_KEY, JSON.stringify(this.failedEdits));
    } catch (e) {
      console.error('[OfflineQueue] 保存失败记录失败:', e);
    }
  }
  
  /**
   * 添加失败记录
   */
  private addFailedEdit(edit: OfflineEdit, reason: string): void {
    const failedEdit: FailedEdit = {
      id: edit.id,
      projectId: edit.projectId,
      rowId: edit.rowId,
      fieldId: edit.fieldId,
      value: edit.value,
      timestamp: edit.timestamp,
      failedAt: Date.now(),
      reason,
    };
    
    // 限制失败记录数量
    if (this.failedEdits.length >= MAX_FAILED_SIZE) {
      this.failedEdits.shift();
    }
    this.failedEdits.push(failedEdit);
    this.saveFailedToStorage();
    this.notifyFailedListeners();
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
        
        // 版本冲突或行不存在，放弃重试并记录失败
        if (err.message?.includes('conflict') || 
            err.message?.includes('not found') ||
            edit.retries > 3) {
          processed.push(edit.id);
          // 记录失败原因
          let reason = '未知错误';
          if (err.message?.includes('conflict')) {
            reason = '版本冲突，数据已被其他用户修改';
          } else if (err.message?.includes('not found')) {
            reason = '数据行已被删除';
          } else if (edit.retries > 3) {
            reason = `重试 ${edit.retries} 次后失败: ${err.message || '网络错误'}`;
          }
          this.addFailedEdit(edit, reason);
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
      // 通知用户，区分是否有失败
      try {
        const { notify } = await import('./notify');
        const failedCount = this.failedEdits.length;
        if (failedCount > 0) {
          notify.warning(`离线编辑同步完成，${failedCount} 条同步失败`);
        } else {
          notify.success('离线编辑已全部同步');
        }
      } catch { /* 通知失败不阻塞主流程 */ }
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
  
  // ============== 失败记录相关方法 ==============
  
  /**
   * 获取失败记录数量
   */
  getFailedCount(): number {
    return this.failedEdits.length;
  }
  
  /**
   * 获取失败记录列表
   */
  getFailedEdits(): FailedEdit[] {
    return [...this.failedEdits];
  }
  
  /**
   * 订阅失败记录变化
   */
  subscribeToFailed(callback: (failed: FailedEdit[]) => void): () => void {
    this.failedListeners.push(callback);
    callback(this.failedEdits);
    return () => {
      this.failedListeners = this.failedListeners.filter(l => l !== callback);
    };
  }
  
  private notifyFailedListeners(): void {
    this.failedListeners.forEach(l => l(this.failedEdits));
  }
  
  /**
   * 清空失败记录
   */
  clearFailed(): void {
    this.failedEdits = [];
    this.saveFailedToStorage();
    this.notifyFailedListeners();
  }
  
  /**
   * 导出失败记录为 CSV
   */
  exportFailedAsCSV(): string {
    if (this.failedEdits.length === 0) {
      return '';
    }
    
    const headers = ['时间', '行ID', '字段ID', '值', '失败原因', '原始编辑时间'];
    const rows = this.failedEdits.map(edit => [
      new Date(edit.failedAt).toLocaleString('zh-CN'),
      edit.rowId,
      edit.fieldId,
      JSON.stringify(edit.value),
      edit.reason,
      new Date(edit.timestamp).toLocaleString('zh-CN'),
    ]);
    
    // CSV 转义处理
    const escapeCSV = (value: string) => {
      if (value.includes(',') || value.includes('"') || value.includes('\n')) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value;
    };
    
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => escapeCSV(String(cell))).join(','))
    ].join('\n');
    
    return csvContent;
  }
  
  /**
   * 下载失败记录 CSV 文件
   */
  downloadFailedAsCSV(): void {
    const csv = this.exportFailedAsCSV();
    if (!csv) {
      return;
    }
    
    // 添加 BOM 以支持中文在 Excel 中正确显示
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `failed-edits-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export const offlineQueue = new OfflineQueueManager();
