export interface CellLock {
  rowId: string;
  fieldId: string;
  userId: string;
  userName: string;
  lockedAt: number;
  expiresAt: number;
}

interface StoredLock {
  lock: CellLock;
  ownerKey: string;
}

/** Per-server ephemeral locks; project and connection ownership are tracked separately. */
export class CellLockStore {
  private readonly projects = new Map<string, Map<string, StoredLock>>();

  constructor(private readonly released: (projectId: string, lock: CellLock) => void) {}

  requestCellLock(
    projectId: string,
    rowId: string,
    fieldId: string,
    userId: string,
    userName: string,
    ownerKey = userId,
  ) {
    const cells = this.projects.get(projectId) ?? new Map<string, StoredLock>();
    this.projects.set(projectId, cells);
    const key = JSON.stringify([rowId, fieldId]);
    const existing = cells.get(key);
    const now = Date.now();
    if (existing && existing.lock.userId !== userId && existing.lock.expiresAt > now) {
      return { granted: false, lock: existing.lock, reason: 'already_locked' };
    }
    const lock = { rowId, fieldId, userId, userName, lockedAt: now, expiresAt: now + 30_000 };
    cells.set(key, { lock, ownerKey });
    return { granted: true, lock };
  }

  releaseCellLock(projectId: string, rowId: string, fieldId: string, userId: string): boolean {
    const cells = this.projects.get(projectId);
    const key = JSON.stringify([rowId, fieldId]);
    if (cells?.get(key)?.lock.userId !== userId) return false;
    cells.delete(key);
    if (!cells.size) this.projects.delete(projectId);
    return true;
  }

  releaseUserLocks(projectId: string, ownerKey: string) {
    const cells = this.projects.get(projectId);
    if (!cells) return;
    for (const [key, entry] of cells) {
      if (entry.ownerKey === ownerKey) {
        cells.delete(key);
        this.released(projectId, entry.lock);
      }
    }
    if (!cells.size) this.projects.delete(projectId);
  }

  expire(now: number) {
    for (const [projectId, cells] of this.projects) {
      for (const [key, entry] of cells) {
        if (entry.lock.expiresAt <= now) {
          cells.delete(key);
          this.released(projectId, entry.lock);
        }
      }
      if (!cells.size) this.projects.delete(projectId);
    }
  }
}
