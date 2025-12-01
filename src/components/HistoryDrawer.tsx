'use client';

import { useState, useEffect } from 'react';
import { History, X, RotateCcw, User, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import type { HistoryEntry, HistoryActionType } from '@/types';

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

interface HistoryItemProps {
  entry: HistoryEntry;
  onRollback: (id: string) => void;
}

function HistoryItem({ entry, onRollback }: HistoryItemProps) {
  const [showConfirm, setShowConfirm] = useState(false);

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
            {/* 优先使用 snapshotSummary（列表模式），回退到 snapshot（兼容旧数据） */}
            {entry.snapshotSummary 
              ? `${entry.snapshotSummary.fieldsCount} 个字段, ${entry.snapshotSummary.rowsCount} 行数据${entry.snapshotSummary.truncated ? ' (已截断)' : ''}`
              : entry.snapshot 
                ? `${entry.snapshot?.fields?.length || 0} 个字段, ${entry.snapshot?.data?.length || 0} 行数据`
                : '无快照数据'
            }
          </div>
        </div>
        <div className="flex-shrink-0">
          {showConfirm ? (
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
                variant="destructive"
                size="sm"
                className="h-7 text-xs"
                onClick={handleRollback}
              >
                确认
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50"
              onClick={() => setShowConfirm(true)}
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              回滚
            </Button>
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
  const { getProjectHistory, rollbackToHistory, currentProject, loadHistory } = useAppStore();
  const history = getProjectHistory();

  // 打开时加载历史记录
  useEffect(() => {
    if (open && currentProject) {
      loadHistory();
    }
  }, [open, currentProject, loadHistory]);

  if (!open) return null;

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
          {history.length === 0 ? (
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

        {/* 底部提示 */}
        {history.length > 0 && (
          <div className="p-3 border-t bg-gray-50 text-xs text-gray-500 text-center">
            共 {history.length} 条记录 · 最多保留 100 条
          </div>
        )}
      </div>
    </>
  );
}

// 历史记录按钮组件
export function HistoryButton() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { getProjectHistory } = useAppStore();
  const historyCount = getProjectHistory().length;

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
