'use client';

import { realtimeClient } from '@/lib/realtimeClient';
import type { CellLock, User } from '@/types';
import { useEffect, useRef, useState } from 'react';

export interface ProjectRealtimeSyncBindings {
  currentUser: User | null;
  currentProjectId: string | null;
  loadCellLocks: () => unknown;
  applyCellChanges: (changes: Array<{ rowId: string; fieldId: string; value: unknown }>) => void;
  applyRowDelete?: (rowId: string) => void;
  applyRowAdd?: (rowId: string) => void;
  reloadCurrentProject?: () => void;
  loadHistory?: () => void;
  applyViewConfigChange: (viewId: string, patch: { visibleFields: string[] }) => void;
  applyFieldsReorder: (fieldIds: string[]) => void;
  applyCellLockAdd: (lock: CellLock) => void;
  applyCellLockRemove: (lockId: string) => void;
  debounceReloadMs?: number;
  reloadHistoryOnRowReorder?: boolean;
}

/**
 * Manages the realtime collaboration session, project switching, and incoming
 * WebSocket mutation events for workspace pages.
 */
export function useProjectRealtimeSync(bindings: ProjectRealtimeSyncBindings): void {
  const {
    currentUser,
    currentProjectId,
    loadCellLocks,
    applyCellChanges,
    applyRowDelete,
    applyRowAdd,
    reloadCurrentProject,
    loadHistory,
    applyViewConfigChange,
    applyFieldsReorder,
    applyCellLockAdd,
    applyCellLockRemove,
    debounceReloadMs = 0,
    reloadHistoryOnRowReorder = false,
  } = bindings;

  const projectIdRef = useRef(currentProjectId);
  projectIdRef.current = currentProjectId;
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (currentUser) {
      realtimeClient.startSession(
        currentUser.id,
        currentUser.name,
        currentUser.avatar,
        projectIdRef.current || undefined,
      );
    }
    return () => {
      realtimeClient.endSession();
    };
  }, [currentUser]);

  useEffect(() => {
    if (currentUser && currentProjectId) {
      realtimeClient.switchProject(currentProjectId);
      loadCellLocks();
    }
  }, [currentUser, currentProjectId, loadCellLocks]);

  useEffect(() => {
    if (!currentUser || !currentProjectId) return;

    const scheduleReload = (withHistory: boolean) => {
      if (debounceReloadMs > 0) {
        if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = setTimeout(() => {
          reloadCurrentProject?.();
          if (withHistory) loadHistory?.();
        }, debounceReloadMs);
      } else {
        reloadCurrentProject?.();
        if (withHistory) loadHistory?.();
      }
    };

    const unsubscribe = realtimeClient.onMessage((type, payload) => {
      if (type === 'cell-update') {
        const { rowId, fieldId, value } = payload as { rowId: string; fieldId: string; value: unknown };
        if (rowId && fieldId) {
          applyCellChanges([{ rowId, fieldId, value }]);
        }
      } else if (type === 'row-update') {
        const { action, rowId } = payload as { action: string; rowId?: string };
        if (action === 'delete' && rowId) {
          applyRowDelete?.(rowId);
        } else if (action === 'add' && rowId) {
          applyRowAdd?.(rowId);
        } else {
          scheduleReload(reloadHistoryOnRowReorder);
        }
      } else if (type === 'project-update') {
        const { action, viewId, visibleFields, fieldIds } = payload as {
          action?: string;
          viewId?: string;
          visibleFields?: string[];
          fieldIds?: string[];
        };
        if (action === 'update-view' && viewId && Array.isArray(visibleFields)) {
          applyViewConfigChange(viewId, { visibleFields });
        } else if (action === 'reorder-fields' && Array.isArray(fieldIds)) {
          applyFieldsReorder(fieldIds);
        } else {
          scheduleReload(false);
        }
      } else if (type === 'lock-added') {
        const lock = payload as CellLock;
        if (lock?.id) {
          applyCellLockAdd(lock);
        }
      } else if (type === 'lock-removed') {
        const { lockId } = payload as { lockId: string };
        if (lockId) {
          applyCellLockRemove(lockId);
        }
      }
    });

    return () => {
      unsubscribe();
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, [
    currentUser,
    currentProjectId,
    applyCellChanges,
    applyRowDelete,
    applyRowAdd,
    reloadCurrentProject,
    loadHistory,
    applyViewConfigChange,
    applyFieldsReorder,
    applyCellLockAdd,
    applyCellLockRemove,
    debounceReloadMs,
    reloadHistoryOnRowReorder,
  ]);
}

/** Triggers a periodic re-render tick while `enabled` is true. */
export function useIntervalTick(enabled: boolean, intervalMs: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setTick((n) => n + 1), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);
  return tick;
}
