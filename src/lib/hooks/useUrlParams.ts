/**
 * URL 参数同步 Hook（简化版）
 * 
 * 仅处理 URL → Store 的单向同步：
 * - 页面加载时从 URL 读取 mode 和 row 参数
 * - 提供生成分享链接的方法
 */

import { useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAppStore } from '@/lib/store';
import type { ViewMode } from '@/types';

const VALID_MODES: ViewMode[] = ['build', 'review', 'visualize'];

/**
 * URL 参数同步 Hook
 * @param projectId 当前项目 ID
 * @param enabled 是否启用同步（项目加载完成后启用）
 */
export function useUrlParams(projectId: string, enabled: boolean) {
  const searchParams = useSearchParams();
  
  const { 
    setViewMode, 
    setSelectedRow,
    currentProject 
  } = useAppStore();
  
  // 标记是否已处理过初始 URL 参数
  const hasInitialized = useRef(false);
  // 记录上一个 projectId，用于检测项目切换
  const lastProjectId = useRef<string | null>(null);
  
  // 当项目切换时重置初始化状态
  useEffect(() => {
    if (lastProjectId.current !== null && lastProjectId.current !== projectId) {
      hasInitialized.current = false;
    }
    lastProjectId.current = projectId;
  }, [projectId]);
  
  // 从 URL 读取参数
  const urlMode = searchParams?.get('mode') as ViewMode | null;
  const urlRowId = searchParams?.get('row');
  
  // 验证 mode 参数
  const validMode = urlMode && VALID_MODES.includes(urlMode) ? urlMode : null;
  
  // URL → Store 同步（仅在首次启用时执行一次）
  useEffect(() => {
    if (!enabled || hasInitialized.current) return;
    
    // 确保数据已加载
    if (!currentProject?.data || currentProject.data.length === 0) return;
    
    // 确保 searchParams 已初始化
    if (!searchParams) return;
    
    hasInitialized.current = true;
    
    // 如果 URL 有 mode 参数，同步到 store
    if (validMode) {
      setViewMode(validMode);
    }
    
    // 同步 row
    if (urlRowId) {
      const rowExists = currentProject.data.some(row => row.id === urlRowId);
      if (rowExists) {
        setSelectedRow(urlRowId);
        // 如果 URL 指定了 row 但 mode 不是 review，自动切换到 review
        if (!validMode || validMode !== 'review') {
          setViewMode('review');
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, validMode, urlRowId, currentProject?.data, searchParams]);
  
  // 生成分享链接
  const generateShareLink = useCallback((rowId?: string) => {
    const baseUrl = window.location.origin;
    const { viewMode, selectedRowId } = useAppStore.getState();
    
    const params = new URLSearchParams();
    params.set('mode', viewMode);
    
    const targetRowId = rowId || selectedRowId;
    if (viewMode === 'review' && targetRowId) {
      params.set('row', targetRowId);
    }
    
    return `${baseUrl}/${projectId}?${params.toString()}`;
  }, [projectId]);
  
  // 复制分享链接到剪贴板
  const copyShareLink = useCallback(async (rowId?: string) => {
    const link = generateShareLink(rowId);
    try {
      await navigator.clipboard.writeText(link);
      return { success: true, link };
    } catch {
      return { success: false, link };
    }
  }, [generateShareLink]);
  
  return {
    generateShareLink,
    copyShareLink,
  };
}
