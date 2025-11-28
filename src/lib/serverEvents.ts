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
      } catch (e) {
        // ignore
      }
    }
  }
}

export const projectEventBus = new ProjectEventBus();
