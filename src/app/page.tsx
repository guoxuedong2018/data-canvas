'use client';

import { useEffect, useRef, useState } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import TableView from '@/components/TableView';
import { CanvasView } from '@/components/CanvasView';
import { VisualizeView } from '@/components/VisualizeView';
import { useAppStore } from '@/lib/store';
import { collaborationManager } from '@/lib/collaborationManager';

export default function Home() {
  const { viewMode, currentProject, projects, currentProjectId, switchProject, restoreSession, currentUser, reloadCurrentProject, loadHistory, applyCellChanges, applyRowDelete, applyRowAdd, restoreFilters } = useAppStore();
  const sseRef = useRef<EventSource | null>(null)
  const [isMounted, setIsMounted] = useState(false)

  // 确保客户端已挂载
  useEffect(() => {
    setIsMounted(true)
    restoreFilters()
  }, [restoreFilters])

  // 恢复会话（登录态持久化）
  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  // 当用户登录后加载项目列表
  const { loadProjects } = useAppStore();
  useEffect(() => {
    if (currentUser) {
      loadProjects();
    }
  }, [currentUser, loadProjects]);

  // 如果用户已登录，恢复协作会话
  useEffect(() => {
    if (currentUser) {
      collaborationManager.startSession(
        currentUser.id,
        currentUser.name,
        currentUser.avatar,
        currentProjectId || undefined
      );
    }
    return () => {
      // 页面卸载时结束会话，清理心跳与监听
      collaborationManager.endSession();
    }
  }, [currentUser]);

  // 切换项目时更新协作会话
  useEffect(() => {
    if (currentUser && currentProjectId) {
      collaborationManager.switchProject(currentProjectId);
    }
  }, [currentUser, currentProjectId]);

  // 订阅 WebSocket 消息以同步数据
  useEffect(() => {
    if (!currentUser || !currentProjectId) return;

    const unsubscribe = collaborationManager.onMessage((type, payload) => {
      console.log('WebSocket message received:', type, payload);
      
      if (type === 'cell-update') {
        // 直接应用单元格更新，不重新加载整个项目
        const { rowId, fieldId, value } = payload as { rowId: string; fieldId: string; value: unknown };
        if (rowId && fieldId) {
          applyCellChanges([{ rowId, fieldId, value }]);
        }
      } else if (type === 'row-update') {
        // 行变更，根据操作类型处理
        const { action, rowId } = payload as { action: string; rowId?: string };
        if (action === 'delete' && rowId) {
          // 直接从本地状态删除行，不重新加载
          applyRowDelete?.(rowId);
        } else if (action === 'add' && rowId) {
          // 直接添加行到本地状态，不重新加载
          applyRowAdd?.(rowId);
        } else {
          // 重排序，需要重新加载
          reloadCurrentProject?.();
          loadHistory?.();
        }
      } else if (type === 'project-update') {
        // 项目结构变更，需要重新加载
        reloadCurrentProject?.();
        loadHistory?.();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser, currentProjectId, applyCellChanges, applyRowDelete, applyRowAdd, reloadCurrentProject, loadHistory]);

  // 订阅跨标签页广播以同步项目与历史记录
  useEffect(() => {
    if (!isMounted) return
    let channel: BroadcastChannel | null = null
    try {
      channel = new BroadcastChannel('data-canvas-sync')
      channel.onmessage = (event) => {
        const type = event?.data?.type
        if (!type) return
        // review 模式下跳过布局相关的同步
        if (viewMode === 'review' && (type === 'view-updated' || type === 'current-view-changed')) {
          return
        }
        // 注意：cell-updated 不触发重载，因为 WebSocket 已经实时同步
        // 只有结构性变更才需要重载
        if (type === 'history-updated' || type === 'project-updated' || 
            type === 'row-added' || type === 'row-deleted' || type === 'field-updated') {
          reloadCurrentProject?.()
          loadHistory?.()
        }
      }
    } catch {
      channel = null
    }
    return () => {
      if (channel) {
        try { channel.close() } catch {}
        channel = null
      }
    }
  }, [isMounted, viewMode, reloadCurrentProject, loadHistory])

  // 订阅服务端事件（SSE）
  useEffect(() => {
    if (!isMounted || !currentUser || !currentProjectId) return
    try {
      // 通过请求头携带userId不可用，改为query或cookies，但这里使用query仅用于鉴权示例
      const url = `/api/projects/${currentProjectId}/events`
      const es = new EventSource(url)
      sseRef.current = es
      es.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data)
          const type = data?.type
          if (!type) return
          
          // review 模式下跳过布局相关的同步事件
          if (viewMode === 'review' && (type === 'view-updated' || type === 'current-view-changed')) {
            return
          }
          
          // 批量单元格更新：局部应用，无需整页刷新
          if (type === 'cells-batch-updated' && data?.payload?.changes) {
            applyCellChanges?.(data.payload.changes)
            return
          }
          if (type === 'cell-updated' || type === 'member-added' || type === 'member-removed') {
            reloadCurrentProject?.()
          }
          if (type === 'history-updated' || type === 'project-updated' || type === 'fields-added' || type === 'fields-removed' || type === 'rows-added' || type === 'rows-removed' || type === 'view-updated' || type === 'current-view-changed') {
            reloadCurrentProject?.()
            loadHistory?.()
          }
        } catch {}
      }
      es.onerror = () => {
        // 浏览器会自动重连，忽略错误
      }
    } catch {}
    return () => {
      if (sseRef.current) { try { sseRef.current.close() } catch {} ; sseRef.current = null }
    }
  }, [isMounted, viewMode, currentUser, currentProjectId, reloadCurrentProject, loadHistory, applyCellChanges])

  // 自动选中首个项目
  useEffect(() => {
    if (projects.length > 0 && !currentProjectId) {
      switchProject(projects[0].id);
    }
  }, [projects, currentProjectId, switchProject]);

  // 避免 hydration 错误：仅在客户端挂载后渲染完整内容
  if (!isMounted) {
    return (
      <div className="h-screen flex bg-white">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-gray-400">Loading...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex bg-white">
      {/* Left Sidebar */}
      <Sidebar />

      {/* Main Content */}
      <div className="flex-1 flex flex-col w-full max-w-full overflow-hidden">
        {/* Top Navigation */}
        <TopBar />

        {/* View Content */}
        <div className="flex-1 overflow-hidden flex w-full max-w-full">
          {viewMode === 'build' && <TableView />}
          {viewMode === 'review' && <CanvasView />}
          {viewMode === 'visualize' && <VisualizeView />}
        </div>
      </div>
    </div>
  );
}
