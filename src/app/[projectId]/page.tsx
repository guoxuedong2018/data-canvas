'use client';

import { EmptyProjectsGuide } from '@/components/EmptyProjectsGuide';
import { ProjectLoadError } from '@/components/ProjectLoadError';
import { Sidebar } from '@/components/Sidebar';
import { TableView } from '@/components/TableView';
import { TopBar } from '@/components/TopBar';
import { PageLoading } from '@/components/ui/LoadingSpinner';
import { CanvasView, VisualizeView } from '@/components/views/LazyViews';
import { collaborationManager } from '@/lib/collaborationManager';
import { useUrlParams } from '@/lib/hooks/useUrlParams';
import { openProjectEventStream } from '@/lib/projectEvents';
import { useAppStore } from '@/lib/store';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

export default function ProjectPage() {
  const params = useParams();
  const router = useRouter();
  const projectIdFromUrl = params.projectId as string;

  const {
    viewMode,
    currentProject,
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
    loadProjects,
    applyViewConfigChange,
    applyFieldsReorder,
    loadCellLocks,
    applyCellLockAdd,
    applyCellLockRemove,
    isLoading,
    hasLoadedProject,
  } = useAppStore();
  const sseRef = useRef<(() => void) | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [isProjectLoaded, setIsProjectLoaded] = useState(false);
  const [isSessionRestored, setIsSessionRestored] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // URL 参数同步（项目加载完成后启用）
  const urlParamsEnabled = isProjectLoaded && !!currentProject;
  useUrlParams(projectIdFromUrl, urlParamsEnabled);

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
  useEffect(() => {
    restoreSession().then(() => {
      setIsSessionRestored(true);
    });
  }, [restoreSession]);

  // 当用户登录后加载项目列表
  useEffect(() => {
    if (currentUser) {
      loadProjects().then(() => {
        setIsProjectLoaded(true);
      });
    }
  }, [currentUser, loadProjects]);

  // 未登录状态检测：会话已恢复但用户未登录，跳转到首页
  useEffect(() => {
    if (isSessionRestored && !currentUser) {
      router.push('/');
    }
  }, [isSessionRestored, currentUser, router]);

  // 根据 URL 中的 projectId 切换项目
  useEffect(() => {
    if (isProjectLoaded && projectIdFromUrl && projects.length > 0) {
      // 检查项目是否存在
      const projectExists = projects.some((p) => p.id === projectIdFromUrl);
      if (projectExists) {
        if (currentProjectId !== projectIdFromUrl) {
          switchProject(projectIdFromUrl);
        }
      } else {
        // 项目不存在，跳转到首页
        console.warn(`Project ${projectIdFromUrl} not found, redirecting to home`);
        router.push('/');
      }
    }
  }, [isProjectLoaded, projectIdFromUrl, projects, currentProjectId, switchProject, router]);

  // 如果用户已登录，恢复协作会话
  useEffect(() => {
    if (currentUser) {
      collaborationManager.startSession(
        currentUser.id,
        currentUser.name,
        currentUser.avatar,
        currentProjectId || undefined,
      );
    }
    return () => {
      collaborationManager.endSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]); // 仅在用户变化时重新启动会话

  // 切换项目时更新协作会话
  useEffect(() => {
    if (currentUser && currentProjectId) {
      collaborationManager.switchProject(currentProjectId);
      // 加载项目的单元格锁定列表
      loadCellLocks();
    }
  }, [currentUser, currentProjectId, loadCellLocks]);

  // 订阅 WebSocket 消息以同步数据
  useEffect(() => {
    if (!currentUser || !currentProjectId) return;

    const unsubscribe = collaborationManager.onMessage((type, payload) => {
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
          reloadCurrentProject?.();
          loadHistory?.();
        }
      } else if (type === 'project-update') {
        // 检查是否为视图配置变更（增量更新，避免全量重载）
        const { action, viewId, visibleFields, fieldIds } = payload as {
          action?: string;
          viewId?: string;
          visibleFields?: string[];
          fieldIds?: string[];
        };
        if (action === 'update-view' && viewId && Array.isArray(visibleFields)) {
          applyViewConfigChange(viewId, { visibleFields });
        } else if (action === 'reorder-fields' && Array.isArray(fieldIds)) {
          // 字段重排序：增量更新，避免全量重载导致闪回
          applyFieldsReorder(fieldIds);
        } else {
          // 其他项目更新（字段增删等）仍需全量重载
          reloadCurrentProject?.();
        }
      } else if (type === 'lock-added') {
        // 单元格锁定事件 - 增量添加锁
        const lock = payload as unknown as import('@/types').CellLock;
        if (lock?.id) {
          applyCellLockAdd(lock);
        }
      } else if (type === 'lock-removed') {
        // 单元格解锁事件 - 增量删除锁
        const { lockId } = payload as { lockId: string };
        if (lockId) {
          applyCellLockRemove(lockId);
        }
      }
    });

    return () => {
      unsubscribe();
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
    applyCellLockAdd,
    applyCellLockRemove,
  ]);

  // 订阅服务端事件（SSE）
  useEffect(() => {
    if (!isMounted || !currentUser || !currentProjectId) return;
    try {
      // EventSource 无法发送自定义 header：先换取短期项目令牌，再通过 ?token= 建立连接
      sseRef.current = openProjectEventStream(currentProjectId, (data) => {
        try {
          const type = data?.type;
          if (!type) return;

          if (viewMode === 'review' && (type === 'view-updated' || type === 'current-view-changed')) {
            return;
          }

          if (type === 'cells-batch-updated' && data?.payload?.changes) {
            applyCellChanges?.(data.payload.changes);
            return;
          }

          if (type === 'cell-metadata-updated' && data?.payload) {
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

  // 避免 hydration 错误
  if (!isMounted) {
    return <PageLoading text="加载中..." />;
  }

  // 首次加载：会话恢复中、项目列表加载中、首次项目数据加载中 → 页面级 Loading
  // hasLoadedProject 存在 store 中，切换路由不会重置
  const showPageLoading = !isSessionRestored || !isProjectLoaded || (!hasLoadedProject && isLoading);

  if (showPageLoading) {
    return <PageLoading text="加载中..." />;
  }

  // 用户已登录但没有任何项目，显示引导页面
  if (currentUser && projects.length === 0) {
    return <EmptyProjectsGuide />;
  }

  // 用户未登录，等待重定向
  if (!currentUser) {
    return (
      <div className="h-screen flex bg-white">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-gray-400">Redirecting...</div>
        </div>
      </div>
    );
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
