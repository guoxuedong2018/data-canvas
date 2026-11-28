type Listener = (event: { type: string; payload?: any }) => void;

class ProjectEventBus {
  private listeners: Map<string, Set<Listener>> = new Map();

  subscribe(projectId: string, listener: Listener): () => void {
    if (!this.listeners.has(projectId)) {
      this.listeners.set(projectId, new Set());
    }
    const set = this.listeners.get(projectId)!;
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(projectId);
    };
  }

  emit(projectId: string, type: string, payload?: any) {
    const set = this.listeners.get(projectId);
    if (!set) return;
    for (const l of set) {
      try {
        l({ type, payload });
      } catch (_e) {
        // ignore
      }
    }
  }
}

// 挂在 globalThis：Next.js 会把 instrumentation 与路由编译进不同的模块图，
// 普通模块级单例会被复制成多份 —— 这会导致 worker（instrumentation 上下文）
// 发出的事件进不到 SSE 路由订阅的那份总线。globalThis 是真全局，确保唯一实例。
const g = globalThis as unknown as { __projectEventBus?: ProjectEventBus };
export const projectEventBus = g.__projectEventBus ?? (g.__projectEventBus = new ProjectEventBus());

/**
 * 向项目订阅者广播一条实时事件。
 *
 * 开源版直接走进程内事件总线（projectEventBus），由 SSE 端点
 * (/api/projects/[id]/events) 推送给前端。单实例部署足够；如需多实例
 * 水平扩展，可在此替换为 Redis pub/sub 或 WS 内部广播。
 */
export function broadcastViaWS(projectId: string, type: string, payload?: Record<string, unknown>) {
  projectEventBus.emit(projectId, type, payload);
}

/**
 * 构造 'cells-batch-updated' 事件载荷（前端 SSE 消费端按 { count, changes } 解析）。
 */
export function createCellBatchUpdatePayload(changes: Array<{ rowId: string; fieldId: string; value: string }>): {
  count: number;
  changes: Array<{ rowId: string; fieldId: string; value: string }>;
} {
  return { count: changes.length, changes };
}
