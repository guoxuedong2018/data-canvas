'use client';

import { OfflineIndicator } from '@/components/OfflineIndicator';
import { hasPendingWrites } from '@/lib/api';
import { offlineQueue } from '@/lib/offlineQueue';
import { useAppStore } from '@/lib/store';
import { flushUnsavedDrafts, hasUnsavedDrafts } from '@/lib/unsavedDrafts';
import { useEffect } from 'react';

export default function ClientBody({
  children,
}: {
  children: React.ReactNode;
}) {
  const restoreSession = useAppStore((state) => state.restoreSession);

  useEffect(() => {
    // This runs only on the client after hydration
    document.body.className = 'antialiased';

    // Restore user session from localStorage
    restoreSession();
  }, [restoreSession]);

  // 离开页面确认（刷新、关闭标签页、导航离开）
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasPendingWrites() || offlineQueue.hasPendingEdits() || hasUnsavedDrafts()) {
        // 标准方式设置确认消息
        e.preventDefault();
        // Chrome 需要设置 returnValue（虽然自定义消息已被大多数浏览器忽略）
        e.returnValue = '您有未保存的更改，确定要离开吗？';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    // Commit local editors before Next handles same-document back/forward navigation.
    window.addEventListener('popstate', flushUnsavedDrafts, { capture: true });

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', flushUnsavedDrafts, { capture: true });
    };
  }, []);

  // 禁用触控板左右滑动导致的浏览器前进/后退
  useEffect(() => {
    // 阻止触控板水平滑动触发浏览器历史导航
    const handleWheel = (e: WheelEvent) => {
      // 检测是否是触控板的水平滚动（通常 deltaX 较大且 deltaY 较小）
      // 且没有按住 shift 键（shift+滚轮是正常的水平滚动）
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.shiftKey) {
        // 检查是否在可滚动元素内
        const target = e.target as HTMLElement;
        const scrollableParent = findScrollableParent(target);

        if (scrollableParent) {
          const { scrollLeft, scrollWidth, clientWidth } = scrollableParent;
          const atLeftEdge = scrollLeft <= 0;
          const atRightEdge = scrollLeft + clientWidth >= scrollWidth - 1;

          // 如果在边缘且尝试继续滑动，阻止默认行为（浏览器前进/后退）
          if ((atLeftEdge && e.deltaX < 0) || (atRightEdge && e.deltaX > 0)) {
            e.preventDefault();
          }
        } else {
          // 如果不在可滚动元素内，阻止所有水平滑动
          e.preventDefault();
        }
      }
    };

    // 查找最近的可滚动父元素
    const findScrollableParent = (element: HTMLElement | null): HTMLElement | null => {
      let parent = element;
      while (parent && parent !== document.body) {
        const { overflowX } = window.getComputedStyle(parent);
        if ((overflowX === 'auto' || overflowX === 'scroll') && parent.scrollWidth > parent.clientWidth) {
          return parent;
        }
        parent = parent.parentElement;
      }
      return null;
    };

    // 使用 passive: false 以便能够 preventDefault
    document.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      document.removeEventListener('wheel', handleWheel);
    };
  }, []);

  return (
    <div className="antialiased">
      {children}
      <OfflineIndicator />
    </div>
  );
}
