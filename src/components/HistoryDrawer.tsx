'use client';

import { useState, useEffect } from 'react';
import { History, X, RotateCcw, Undo2, User, Clock, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import type { HistoryEntry, HistoryActionType, SnapshotType } from '@/types';

// 操作类型的中文标签
const ACTION_LABELS: Record<HistoryActionType, string> = {
  import_data: '导入数据',
  add_field: '添加字段',
  delete_field: '删除字段',
  update_field: '更新字段',
  add_row: '添加行',
  delete_row: '删除行',
  update_cell: '更新单元格',
  reorder_fields: '调整字段顺序',
  reorder_rows: '调整行顺序',
  batch_update: '批量更新',
  lock_added: '添加锁定',
  lock_removed: '解除锁定',
};

// 操作类型的颜色
const ACTION_COLORS: Record<HistoryActionType, string> = {
  import_data: 'bg-blue-100 text-blue-700',
  add_field: 'bg-green-100 text-green-700',
  delete_field: 'bg-red-100 text-red-700',
  update_field: 'bg-yellow-100 text-yellow-700',
  add_row: 'bg-green-100 text-green-700',
  delete_row: 'bg-red-100 text-red-700',
  update_cell: 'bg-gray-100 text-gray-700',
  reorder_fields: 'bg-purple-100 text-purple-700',
  reorder_rows: 'bg-purple-100 text-purple-700',
  batch_update: 'bg-indigo-100 text-indigo-700',
  lock_added: 'bg-orange-100 text-orange-700',
  lock_removed: 'bg-orange-100 text-orange-700',
};

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return '刚刚';
  if (diffMins < 60) return `${diffMins}分钟前`;
  if (diffHours < 24) return `${diffHours}小时前`;
  if (diffDays < 7) return `${diffDays}天前`;

  return date.toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 判断快照类型和操作能力
function getSnapshotInfo(entry: HistoryEntry): { 
  type: SnapshotType; 
  canRecover: boolean; 
  buttonText: string;
  buttonIcon: 'rollback' | 'recover';
  description: string;
} {
  const snapshotType = entry.snapshotSummary?.type || entry.snapshot?.type || 'full_snapshot';
  
  if (snapshotType === 'full_snapshot') {
    // 检查是否有有效的统计数据
    const fieldsCount = entry.snapshotSummary?.fieldsCount || entry.snapshot?.fields?.length || 0;
    const rowsCount = entry.snapshotSummary?.rowsCount || entry.snapshot?.data?.length || 0;
    const truncated = entry.snapshotSummary?.truncated;
    
    // 如果统计数据都为 0，显示"包含完整快照"而不是无意义的"0 个字段, 0 行数据"
    let description = '包含完整快照，可回滚到此状态';
    if (fieldsCount > 0 || rowsCount > 0) {
      description = `${fieldsCount} 个字段, ${rowsCount} 行数据${truncated ? ' (已截断)' : ''}`;
    }
    
    return {
      type: 'full_snapshot',
      canRecover: true,
      buttonText: '回滚',
      buttonIcon: 'rollback',
      description
    };
  }
  
  if (snapshotType === 'affected_data') {
    const isDeleteRow = entry.actionType === 'delete_row';
    const isDeleteField = entry.actionType === 'delete_field';
    if (isDeleteRow || isDeleteField) {
      return {
        type: 'affected_data',
        canRecover: true,
        buttonText: '找回',
        buttonIcon: 'recover',
        description: isDeleteRow ? '可找回被删除的行' : '可找回被删除的字段和数据'
      };
    }
  }
  
  return {
    type: snapshotType as SnapshotType,
    canRecover: false,
    buttonText: '',
    buttonIcon: 'rollback',
    description: '无可恢复数据'
  };
}

interface HistoryItemProps {
  entry: HistoryEntry;
  onRollback: (id: string) => void;
}

function HistoryItem({ entry, onRollback }: HistoryItemProps) {
  const [showConfirm, setShowConfirm] = useState(false);
  const snapshotInfo = getSnapshotInfo(entry);

  const handleRollback = () => {
    onRollback(entry.id);
    setShowConfirm(false);
  };

  return (
    <div className="border-b border-gray-100 py-3 px-4 hover:bg-gray-50 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-xs px-2 py-0.5 rounded-full ${ACTION_COLORS[entry.actionType]}`}>
              {ACTION_LABELS[entry.actionType]}
            </span>
          </div>
          <p className="text-sm text-gray-800 truncate">{entry.actionLabel}</p>
          <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <User className="w-3 h-3" />
              {entry.userName}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formatTime(entry.timestamp)}
            </span>
          </div>
          <div className="text-xs text-gray-400 mt-1">
            {snapshotInfo.description}
          </div>
        </div>
        <div className="flex-shrink-0">
          {snapshotInfo.canRecover ? (
            showConfirm ? (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-gray-500"
                  onClick={() => setShowConfirm(false)}
                >
                  取消
                </Button>
                <Button
                  variant={snapshotInfo.buttonIcon === 'recover' ? 'default' : 'destructive'}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleRollback}
                >
                  确认{snapshotInfo.buttonText}
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className={`h-7 text-xs ${snapshotInfo.buttonIcon === 'recover' ? 'text-green-600 hover:text-green-700 hover:bg-green-50' : 'text-blue-600 hover:text-blue-700 hover:bg-blue-50'}`}
                onClick={() => setShowConfirm(true)}
              >
                {snapshotInfo.buttonIcon === 'recover' ? (
                  <Undo2 className="w-3 h-3 mr-1" />
                ) : (
                  <RotateCcw className="w-3 h-3 mr-1" />
                )}
                {snapshotInfo.buttonText}
              </Button>
            )
          ) : (
            <span className="text-xs text-gray-400">仅记录</span>
          )}
        </div>
      </div>
    </div>
  );
}

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function HistoryDrawer({ open, onClose }: HistoryDrawerProps) {
  const { getProjectHistory, rollbackToHistory, currentProject, loadHistory, loadPrevHistory, loadNextHistory, historyPagination } = useAppStore();
  const history = getProjectHistory();
  const projectId = currentProject?.id;

  // 打开时加载历史记录（只依赖 projectId，避免 currentProject 对象变化导致无限循环）
  useEffect(() => {
    if (open && projectId) {
      loadHistory();
    }
  }, [open, projectId, loadHistory]);

  if (!open) return null;

  const { currentPage, hasMore, isLoading } = historyPagination;
  const hasPrev = currentPage > 1;

  return (
    <>
      {/* 遮罩层 */}
      <div
        className="fixed inset-0 bg-black/20 z-[100]"
        onClick={onClose}
      />
      
      {/* 抽屉 */}
      <div className="fixed right-0 top-0 h-full w-96 bg-white shadow-xl z-[101] flex flex-col">
        {/* 头部 */}
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-gray-600" />
            <h2 className="font-semibold text-gray-800">历史记录</h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} className="h-8 w-8 p-0">
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* 项目信息 */}
        {currentProject && (
          <div className="px-4 py-2 bg-gray-50 border-b text-sm text-gray-600">
            项目: <span className="font-medium text-gray-800">{currentProject.name}</span>
          </div>
        )}

        {/* 历史记录列表 */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center h-full text-gray-400">
              <Loader2 className="w-6 h-6 animate-spin mr-2" />
              <span>加载中...</span>
            </div>
          ) : history.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400">
              <History className="w-12 h-12 mb-2 opacity-50" />
              <p className="text-sm">暂无历史记录</p>
              <p className="text-xs mt-1">操作后会自动记录</p>
            </div>
          ) : (
            <div>
              {history.map((entry) => (
                <HistoryItem
                  key={entry.id}
                  entry={entry}
                  onRollback={rollbackToHistory}
                />
              ))}
            </div>
          )}
        </div>

        {/* 底部分页控制 */}
        {history.length > 0 && (
          <div className="p-3 border-t bg-gray-50 flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={loadPrevHistory}
              disabled={!hasPrev || isLoading}
              className="gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              上一页
            </Button>
            
            <span className="text-xs text-gray-500">
              第 {currentPage} 页
            </span>
            
            <Button
              variant="outline"
              size="sm"
              onClick={loadNextHistory}
              disabled={!hasMore || isLoading}
              className="gap-1"
            >
              下一页
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

// 历史记录按钮组件
export function HistoryButton() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { getProjectHistory, historyPagination } = useAppStore();
  // 优先使用 API 返回的总数，否则使用已加载的记录数
  const historyCount = historyPagination.total || getProjectHistory().length;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setDrawerOpen(true)}
        className="gap-1"
      >
        <History className="h-4 w-4" />
        历史
        {historyCount > 0 && (
          <span className="ml-1 bg-gray-200 text-gray-600 text-xs px-1.5 py-0.5 rounded-full">
            {historyCount}
          </span>
        )}
      </Button>
      <HistoryDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}
