import { type CellLockResult, collaborationManager } from '@/lib/collaborationManager';
import type { ActiveUser } from '@/types';

export type { CellLockResult };
export type ConnectionState = Parameters<Parameters<typeof collaborationManager.onConnectionStateChange>[0]>[0];

/**
 * Client-side realtime & cell-lock facade for UI components and hooks.
 * Keeps `src/components/**` and `src/app/**` decoupled from transport internals
 * (`collaborationManager`, timers, and socket lifecycle).
 */
export const realtimeClient = {
  startSession(...args: Parameters<typeof collaborationManager.startSession>): void {
    collaborationManager.startSession(...args);
  },

  endSession(): void {
    collaborationManager.endSession();
  },

  switchProject(projectId: string): void {
    collaborationManager.switchProject(projectId);
  },

  subscribeUsers(listener: (users: ActiveUser[]) => void): () => void {
    return collaborationManager.subscribe(listener);
  },

  onMessage(handler: (type: string, payload: unknown) => void): () => void {
    return collaborationManager.onMessage(handler);
  },

  onConnectionStateChange(listener: (state: ConnectionState) => void): () => void {
    return collaborationManager.onConnectionStateChange(listener);
  },

  updateCurrentCell(rowId: string | null, fieldId: string | null): void {
    collaborationManager.updateCurrentCell(rowId, fieldId);
  },

  requestCellLock(rowId: string, fieldId: string): Promise<CellLockResult> {
    return collaborationManager.requestCellLock(rowId, fieldId);
  },

  releaseCellLock(rowId: string, fieldId: string): void {
    collaborationManager.releaseCellLock(rowId, fieldId);
  },

  getCurrentUserId(): string | null {
    return collaborationManager.getCurrentUserId();
  },

  /**
   * Periodically renews a held temporary cell lock (default every 20s for 30s TTL)
   * and returns a disposer to stop renewal.
   */
  startCellLockRenewal(
    requestLock: (rowId: string, fieldId: string) => Promise<unknown>,
    rowId: string,
    fieldId: string,
    intervalMs = 20_000,
  ): () => void {
    const timer = setInterval(async () => {
      try {
        await requestLock(rowId, fieldId);
      } catch (e) {
        console.warn('[CellLock] 锁续期失败', e);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  },
};
