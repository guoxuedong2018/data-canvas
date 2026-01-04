"use client";

import { useEffect } from "react";
import { useAppStore } from "@/lib/store";
import { OfflineIndicator } from "@/components/OfflineIndicator";

export default function ClientBody({
  children,
}: {
  children: React.ReactNode;
}) {
  const restoreSession = useAppStore((state) => state.restoreSession);
  const currentProject = useAppStore((state) => state.currentProject);

  useEffect(() => {
    // This runs only on the client after hydration
    document.body.className = "antialiased";
    
    // Restore user session from localStorage
    restoreSession();
  }, [restoreSession]);

  // 离开页面确认（刷新、关闭标签页、导航离开）
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // 只有当用户已登录并且有项目数据时才提示
      if (currentProject) {
        // 标准方式设置确认消息
        e.preventDefault();
        // Chrome 需要设置 returnValue（虽然自定义消息已被大多数浏览器忽略）
        e.returnValue = '您有未保存的更改，确定要离开吗？';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentProject]);

  // 禁用触控板左右滑动导致的浏览器前进/后退
  useEffect(() => {
    // 阻止触控板水平滑动触发浏览器历史导航
    const handleWheel = (e: WheelEvent) => {
      // 检测是否是触控板的水平滚动（通常 deltaX 较大且 deltaY 较小）
      // 且没有按住 shift 键（shift+滚轮是正常的水平滚动）
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.shiftKey) {
        // 检查是否在可滚动元素内
        const target = e.target as HTMLElement;
        const scrollableParent = findScrollableParent(target, 'horizontal');
        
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
    const findScrollableParent = (element: HTMLElement | null, direction: 'horizontal' | 'vertical'): HTMLElement | null => {
      while (element && element !== document.body) {
        const style = window.getComputedStyle(element);
        const overflowX = style.overflowX;
        const overflowY = style.overflowY;
        
        if (direction === 'horizontal') {
          if ((overflowX === 'auto' || overflowX === 'scroll') && element.scrollWidth > element.clientWidth) {
            return element;
          }
        } else {
          if ((overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight) {
            return element;
          }
        }
        element = element.parentElement;
      }
      return null;
    };

    // 阻止 popstate 事件（浏览器前进/后退按钮）
    const handlePopState = (e: PopStateEvent) => {
      if (currentProject) {
        // 将用户推回当前页面
        const confirmLeave = window.confirm('您确定要离开当前页面吗？未保存的更改可能会丢失。');
        if (!confirmLeave) {
          // 阻止导航，重新推入当前状态
          window.history.pushState(null, '', window.location.href);
        }
      }
    };

    // 初始化：推入一个状态，以便能够拦截后退
    if (currentProject) {
      window.history.pushState(null, '', window.location.href);
    }

    // 使用 passive: false 以便能够 preventDefault
    document.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('popstate', handlePopState);

    return () => {
      document.removeEventListener('wheel', handleWheel);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [currentProject]);

  return (
    <div className="antialiased">
      {children}
      <OfflineIndicator />
    </div>
  );
}
