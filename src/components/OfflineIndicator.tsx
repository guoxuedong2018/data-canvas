/**
 * 离线状态指示器
 * 
 * 显示网络状态和待同步编辑数量
 */

'use client';

import { useEffect, useState, useRef } from 'react';
import { offlineQueue } from '@/lib/offlineQueue';
import { collaborationManager } from '@/lib/collaborationManager';
import { useAppStore } from '@/lib/store';

export function OfflineIndicator() {
  const currentUser = useAppStore((state) => state.currentUser);
  const reloadCurrentProject = useAppStore((state) => state.reloadCurrentProject);
  const currentProjectId = useAppStore((state) => state.currentProjectId);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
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

    // 监听 WebSocket 连接状态
    const unsubConnection = collaborationManager.onConnectionStateChange((state) => {
      const prevState = connectionState;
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
        if (currentProjectId) {
          console.log('[OfflineIndicator] WebSocket 重连，重新加载项目数据');
          // 延迟一点确保离线队列先同步完成
          setTimeout(() => {
            reloadCurrentProject();
          }, 1500);
        }
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubQueue();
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

  // 未登录时不显示
  if (!currentUser) {
    return null;
  }

  // 连接正常且无待同步，不显示
  if (isOnline && connectionState === 'connected' && pendingCount === 0) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50">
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
            {connectionState === 'connecting' ? '正在连接...' : '连接断开，重连中...'}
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
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-sm font-medium">{pendingCount} 个编辑待同步</span>
        </div>
      )}
    </div>
  );
}
