/**
 * 离线状态指示器
 *
 * 显示网络状态和待同步编辑数量
 */

'use client';

import { type FailedEdit, offlineQueue } from '@/lib/offlineQueue';
import { realtimeClient } from '@/lib/realtimeClient';
import { useAppStore } from '@/lib/store';
import { AlertTriangle, Download, Trash2, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export function OfflineIndicator() {
  const pathname = usePathname();
  const currentUser = useAppStore((state) => state.currentUser);
  const reloadCurrentProject = useAppStore((state) => state.reloadCurrentProject);
  const currentProjectId = useAppStore((state) => state.currentProjectId);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [failedEdits, setFailedEdits] = useState<FailedEdit[]>([]);
  const [showFailedPanel, setShowFailedPanel] = useState(false);
  const [connectionState, setConnectionState] = useState<string>('connected');
  const [isSyncing, setIsSyncing] = useState(false);
  const wasDisconnectedRef = useRef(false);

  useEffect(() => {
    // 监听网络状态
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);

    // 监听离线队列
    const unsubQueue = offlineQueue.subscribe((queue) => {
      setPendingCount(queue.length);
      // 队列清空时停止同步状态
      if (queue.length === 0) {
        setIsSyncing(false);
      }
    });

    // 监听失败记录
    const unsubFailed = offlineQueue.subscribeToFailed((failed) => {
      setFailedCount(failed.length);
      setFailedEdits(failed);
    });

    // 监听 WebSocket 连接状态
    const unsubConnection = realtimeClient.onConnectionStateChange((state) => {
      const _prevState = connectionState;
      setConnectionState(state);

      // 记录断连状态
      if (state === 'disconnected') {
        wasDisconnectedRef.current = true;
      }

      // WebSocket 重连成功时
      if (state === 'connected' && wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;

        // 1. 触发离线队列同步
        if (navigator.onLine) {
          offlineQueue.sync();
        }

        // 2. 重新加载项目数据，获取其他用户的修改
        // 但如果刚刚切换项目（isLoading=true），则跳过，避免重复加载
        if (currentProjectId && !useAppStore.getState().isLoading) {
          console.log('[OfflineIndicator] WebSocket 重连，重新加载项目数据');
          // 延迟一点确保离线队列先同步完成
          setTimeout(() => {
            // 再次检查，避免和 switchProject 冲突，以及确保网络真的在线
            if (!useAppStore.getState().isLoading && navigator.onLine) {
              reloadCurrentProject();
            }
          }, 1500);
        }
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubQueue();
      unsubFailed();
      unsubConnection();
    };
  }, [connectionState, currentProjectId, reloadCurrentProject]);

  // 手动触发同步
  const handleRetrySync = () => {
    if (!isSyncing && pendingCount > 0) {
      setIsSyncing(true);
      offlineQueue.sync();
    }
  };

  // 导出失败记录
  const handleExportFailed = () => {
    offlineQueue.downloadFailedAsCSV();
  };

  // 清除失败记录
  const handleClearFailed = () => {
    offlineQueue.clearFailed();
    setShowFailedPanel(false);
  };

  // 未登录时不显示
  if (!currentUser) {
    return null;
  }

  // 管理后台页面不显示连接状态
  if (pathname?.startsWith('/admin')) {
    return null;
  }

  // 邀请页面不显示连接状态
  if (pathname?.startsWith('/invite')) {
    return null;
  }

  // 公开分享页面不显示连接状态
  if (pathname?.startsWith('/share')) {
    return null;
  }

  // 连接正常且无待同步且无失败，不显示
  if (isOnline && connectionState === 'connected' && pendingCount === 0 && failedCount === 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {/* 失败记录详情面板 */}
      {showFailedPanel && failedCount > 0 && (
        <div className="absolute bottom-full right-0 mb-2 w-80 bg-white rounded-lg shadow-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-red-50 border-b border-red-100">
            <span className="text-sm font-medium text-red-700">同步失败记录 ({failedCount})</span>
            <button
              type="button"
              aria-label="关闭同步失败面板"
              onClick={() => setShowFailedPanel(false)}
              className="p-1 hover:bg-red-100 rounded"
            >
              <X className="w-4 h-4 text-red-600" />
            </button>
          </div>
          <div className="max-h-60 overflow-y-auto">
            {failedEdits.map((edit) => (
              <div key={edit.id} className="px-3 py-2 border-b border-gray-100 last:border-0">
                <div className="flex items-center gap-1 text-xs text-gray-500 mb-1">
                  <span>{new Date(edit.failedAt).toLocaleString('zh-CN')}</span>
                </div>
                <div className="text-sm text-gray-700 truncate" title={`行: ${edit.rowId}, 字段: ${edit.fieldId}`}>
                  {edit.fieldId}
                </div>
                <div className="text-xs text-red-600 mt-1">{edit.reason}</div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-t border-gray-200">
            <button
              onClick={handleExportFailed}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
            >
              <Download className="w-3 h-3" />
              导出 CSV
            </button>
            <button
              onClick={handleClearFailed}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs bg-gray-500 text-white rounded hover:bg-gray-600 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              清除记录
            </button>
          </div>
        </div>
      )}

      {/* 离线状态 */}
      {!isOnline && (
        <div className="flex items-center gap-2 bg-orange-500 text-white px-3 py-2 rounded-lg shadow-lg mb-2">
          <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
          <span className="text-sm font-medium">离线模式</span>
        </div>
      )}

      {/* WebSocket 断连 */}
      {isOnline && connectionState !== 'connected' && (
        <div className="flex items-center gap-2 bg-yellow-500 text-white px-3 py-2 rounded-lg shadow-lg mb-2">
          <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
          <span className="text-sm font-medium">
            {connectionState === 'connecting' ? '协作服务正在连接...' : '多人协作断开，重连中...'}
          </span>
        </div>
      )}

      {/* 待同步编辑 */}
      {pendingCount > 0 && (
        <div
          className="flex items-center gap-2 bg-blue-500 text-white px-3 py-2 rounded-lg shadow-lg cursor-pointer hover:bg-blue-600 transition-colors"
          onClick={handleRetrySync}
          title="点击重试同步"
        >
          <svg className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
          <span className="text-sm font-medium">{pendingCount} 个编辑待同步</span>
        </div>
      )}

      {/* 同步失败提示 */}
      {failedCount > 0 && (
        <div
          className="flex items-center gap-2 bg-red-500 text-white px-3 py-2 rounded-lg shadow-lg cursor-pointer hover:bg-red-600 transition-colors mt-2"
          onClick={() => setShowFailedPanel(!showFailedPanel)}
          title="点击查看失败详情"
        >
          <AlertTriangle className="w-4 h-4" />
          <span className="text-sm font-medium">{failedCount} 条同步失败</span>
        </div>
      )}
    </div>
  );
}
