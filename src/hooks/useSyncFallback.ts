import { projectApi } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { useEffect, useRef } from 'react';

/**
 * 实时同步最终一致性兜底 hook
 *
 * 详见 docs/features/REALTIME_SYNC_FALLBACK_DESIGN.md
 *
 * 周期性轮询 /api/projects/[id]/sync-check，将 since 之后的 cellData 变更
 * 合入本地 store。用于自愈 WS at-most-once delivery 丢包导致的中间态卡住问题。
 *
 * 触发条件：
 * - 30s 间隔（仅当标签页 visible）
 * - visibilitychange → visible 时立即触发一次
 * - truncated=true 时立即继续推进 since
 * - stalled=true（同 µs 写入超出单批容量）时降级为 reloadCurrentProject 全量兜底
 *
 * 注意：仅覆盖 hook 挂载之后的丢包；挂载前已发生的卡住状态需要刷新页面。
 * 设计取舍：避免拉取项目历史全量变更带来的首屏压力。
 */

const POLL_INTERVAL_MS = 30_000;
const MAX_CONSECUTIVE_FAILURES = 5;
const RESUME_AFTER_PAUSE_MS = 5 * 60_000;

export function useSyncFallback(projectId: string | null) {
  const lastSinceRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const failuresRef = useRef(0);
  const pausedUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!projectId) return;
    const userId = useAppStore.getState().currentUser?.id;
    if (!userId) return;

    // 起始 since = hook 挂载时刻。文档明示：仅覆盖挂载后的丢包。
    lastSinceRef.current = new Date().toISOString();
    failuresRef.current = 0;
    pausedUntilRef.current = 0;

    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      if (Date.now() < pausedUntilRef.current) return;
      if (inFlightRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (!lastSinceRef.current) return;

      inFlightRef.current = true;
      try {
        const res = await projectApi.syncCheck(projectId, lastSinceRef.current, userId);
        if (cancelled) return;

        if (res.cellChanges.length > 0) {
          useAppStore.getState().applyCellChanges(res.cellChanges);
        }
        lastSinceRef.current = res.serverTime;
        failuresRef.current = 0;

        // 单 µs 内写入超过单批容量 → 降级到全量 reload
        if (res.stalled) {
          await useAppStore.getState().reloadCurrentProject?.();
          return;
        }
        // 还有未追平的批次，立即继续
        if (res.truncated) {
          inFlightRef.current = false;
          await tick();
          return;
        }
      } catch (err) {
        failuresRef.current += 1;
        if (failuresRef.current >= MAX_CONSECUTIVE_FAILURES) {
          // 暂停 5 分钟后自动解除（避免标签页常驻时永久失效）
          pausedUntilRef.current = Date.now() + RESUME_AFTER_PAUSE_MS;
          console.warn('[useSyncFallback] paused for 5min after consecutive failures', err);
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    const interval = setInterval(tick, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pausedUntilRef.current = 0;
        failuresRef.current = 0;
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [projectId]);
}
