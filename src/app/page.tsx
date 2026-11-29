'use client';

import { EmptyProjectsGuide } from '@/components/EmptyProjectsGuide';
import { LandingPage } from '@/components/LandingPage';
import { ProjectLoadError } from '@/components/ProjectLoadError';
import { Sidebar } from '@/components/Sidebar';
import TableView from '@/components/TableView';
import { TopBar } from '@/components/TopBar';
import { PageLoading } from '@/components/ui/LoadingSpinner';
import { CanvasView, VisualizeView } from '@/components/views/LazyViews';
import { useProjectRealtimeSync } from '@/hooks/useProjectRealtimeSync';
import { useSyncFallback } from '@/hooks/useSyncFallback';
import { openProjectEventStream } from '@/lib/projectEvents';
import { useAppStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export default function Home() {
  const {
    viewMode,
    projects,
    currentProjectId,
    projectLoadError,
    switchProject,
    restoreSession,
    currentUser,
    reloadCurrentProject,
    loadHistory,
    applyCellChanges,
    applyRowDelete,
    applyRowAdd,
    restoreFilters,
    applyViewConfigChange,
    applyFieldsReorder,
    loadCellLocks,
    applyCellLockAdd,
    applyCellLockRemove,
  } = useAppStore();
  const sseRef = useRef<(() => void) | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // 实时同步最终一致性兜底：WS 丢包时按 30s 轮询自愈 cell 变更
  useSyncFallback(currentProjectId);

  // 确保客户端已挂载
  useEffect(() => {
    setIsMounted(true);
    restoreFilters();
    // 恢复侧边栏状态
    const savedCollapsed = localStorage.getItem('sidebar-collapsed');
    if (savedCollapsed === 'true') {
      setSidebarCollapsed(true);
    }
  }, [restoreFilters]);

  // 持久化侧边栏状态
  const handleSidebarCollapsedChange = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed);
    localStorage.setItem('sidebar-collapsed', String(collapsed));
  };

  // 恢复会话（登录态持久化）
  const [isSessionRestored, setIsSessionRestored] = useState(false);
  useEffect(() => {
    restoreSession().then(() => {
      setIsSessionRestored(true);
    });
  }, [restoreSession]);

  // 当用户登录后加载项目列表
  const { loadProjects } = useAppStore();
  const [isProjectsLoaded, setIsProjectsLoaded] = useState(false);
  useEffect(() => {
    if (currentUser) {
      loadProjects().then(() => {
        setIsProjectsLoaded(true);
      });
    } else {
      setIsProjectsLoaded(false);
    }
  }, [currentUser, loadProjects]);

  useProjectRealtimeSync({
    currentUser,
    currentProjectId,
    loadCellLocks,
    applyCellChanges,
    applyRowDelete,
    applyRowAdd,
    reloadCurrentProject,
    applyViewConfigChange,
    applyFieldsReorder,
    applyCellLockAdd,
    applyCellLockRemove,
    debounceReloadMs: 300,
  });

  // 订阅服务端事件（SSE）
  useEffect(() => {
    if (!isMounted || !currentUser || !currentProjectId) return;
    try {
      // EventSource 无法发送自定义 header：先换取短期项目令牌，再通过 ?token= 建立连接
      sseRef.current = openProjectEventStream(currentProjectId, (data) => {
        try {
          const type = data?.type;
          if (!type) return;

          // review 模式下跳过布局相关的同步事件
          if (viewMode === 'review' && (type === 'view-updated' || type === 'current-view-changed')) {
            return;
          }

          // 批量单元格更新：局部应用，无需整页刷新
          if (type === 'cells-batch-updated' && data?.payload?.changes) {
            applyCellChanges?.(data.payload.changes);
            return;
          }

          // 单元格 metadata 更新（高亮同步）
          if (type === 'cell-metadata-updated' && data?.payload) {
            // 广播给 MarkdownWidget 组件
            window.dispatchEvent(new CustomEvent('cell-metadata-updated', { detail: data.payload }));
            return;
          }

          // cell-updated: 单元格更新已通过 WebSocket cell-update 增量同步，无需全量重载
          // member 变更需要 reload（权限相关）
          if (type === 'member-added' || type === 'member-removed' || type === 'member-role-changed') {
            reloadCurrentProject?.();
          }

          // 视图配置变更：不触发全量重载（WebSocket project-update 已处理增量更新）
          if (type === 'view-updated' || type === 'current-view-changed') {
            return;
          }

          // 字段重排序：已通过 WebSocket project-update 增量处理，跳过避免闪回
          if (type === 'fields-reordered') {
            return;
          }

          // 行增删：已通过 WebSocket row-update 增量处理，无需全量重载
          if (type === 'rows-added' || type === 'rows-removed') {
            // 跳过，已通过 WebSocket row-update 处理
            return;
          }

          // 字段增删：需要全量重载（影响表格结构）
          // 注意：WebSocket project-update 也会触发 reload，但由于 reload 是幂等的，重复调用问题不大
          if (type === 'fields-added' || type === 'fields-removed' || type === 'field-updated') {
            reloadCurrentProject?.();
            return;
          }

          // 锁定事件：增量更新锁定列表
          if (type === 'lock-added' && data?.payload) {
            applyCellLockAdd(data.payload);
            return;
          }
          if (type === 'lock-removed' && data?.payload?.lockId) {
            applyCellLockRemove(data.payload.lockId);
            return;
          }

          // 历史记录更新：仅刷新历史列表，无需重载项目
          if (type === 'history-updated') {
            loadHistory?.();
            return;
          }

          // 项目级别更新（配置、元数据等）：需要全量重载
          if (type === 'project-updated' || type === 'data-imported' || type === 'rows-changed') {
            reloadCurrentProject?.();
            loadHistory?.();
          }
        } catch {}
      });
    } catch {}
    return () => {
      if (sseRef.current) {
        try {
          sseRef.current();
        } catch {}
        sseRef.current = null;
      }
    };
  }, [isMounted, viewMode, currentUser, currentProjectId, reloadCurrentProject, loadHistory, applyCellChanges]);

  // 自动选中首个项目并跳转
  const router = useRouter();
  useEffect(() => {
    if (projects.length > 0 && !currentProjectId) {
      const firstProject = projects[0];
      switchProject(firstProject.id);
      router.push(`/${firstProject.id}`);
    }
  }, [projects, currentProjectId, switchProject, router]);

  // 避免 hydration 错误：仅在客户端挂载后渲染完整内容
  if (!isMounted) {
    return <PageLoading text="加载中..." />;
  }

  // 未登录状态显示落地页
  if (isSessionRestored && !currentUser) {
    return <LandingPage />;
  }

  // 登录中或加载项目中
  if (!currentUser || !isProjectsLoaded) {
    return <PageLoading text="加载中..." />;
  }

  // 用户已登录但没有任何项目，显示引导页面
  if (projects.length === 0) {
    return <EmptyProjectsGuide />;
  }

  return (
    <div className="h-screen flex bg-white">
      {/* Left Sidebar */}
      <Sidebar collapsed={sidebarCollapsed} onCollapsedChange={handleSidebarCollapsedChange} />

      {/* Main Content */}
      <div className="flex-1 flex flex-col w-full max-w-full overflow-hidden">
        {/* Top Navigation */}
        <TopBar />

        {/* View Content */}
        <div className="flex-1 overflow-hidden flex w-full max-w-full">
          {projectLoadError ? (
            <ProjectLoadError />
          ) : (
            <>
              {viewMode === 'build' && <TableView />}
              {viewMode === 'review' && <CanvasView />}
              {viewMode === 'visualize' && <VisualizeView />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
