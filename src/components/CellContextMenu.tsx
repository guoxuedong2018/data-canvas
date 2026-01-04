/**
 * 单元格右键菜单组件
 * 
 * 支持快速锁定/解锁行或列
 */

'use client';

import { useCallback } from 'react';
import { Lock, Unlock, Rows3, Columns3 } from 'lucide-react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { useAppStore } from '@/lib/store';
import { notify } from '@/lib/notify';

interface CellContextMenuProps {
  /** 当前选中的行 ID */
  rowId: string | null;
  /** 当前选中的字段 ID */
  fieldId: string | null;
  /** 字段名称（用于显示） */
  fieldName?: string;
  /** 行索引（用于显示） */
  rowIndex?: number;
  /** 子元素 */
  children: React.ReactNode;
}

export function CellContextMenu({
  rowId,
  fieldId,
  fieldName,
  rowIndex,
  children,
}: CellContextMenuProps) {
  const isOwner = useAppStore(state => state.isOwner);
  const isCellLocked = useAppStore(state => state.isCellLocked);
  const addCellLock = useAppStore(state => state.addCellLock);
  const removeCellLock = useAppStore(state => state.removeCellLock);
  const cellLocks = useAppStore(state => state.cellLocks);
  
  const canManage = isOwner();
  
  // 检查行/列是否已锁定
  const isRowLocked = rowId ? cellLocks.some(l => l.lockType === 'row' && l.targetId === rowId) : false;
  const isColumnLocked = fieldId ? cellLocks.some(l => l.lockType === 'column' && l.targetId === fieldId) : false;
  
  // 获取行/列的锁定记录
  const rowLock = rowId ? cellLocks.find(l => l.lockType === 'row' && l.targetId === rowId) : null;
  const columnLock = fieldId ? cellLocks.find(l => l.lockType === 'column' && l.targetId === fieldId) : null;
  
  // 锁定行
  const handleLockRow = useCallback(async () => {
    if (!rowId) return;
    
    // 乐观更新已在 store 中处理，这里立即显示成功提示
    notify.success(`已锁定第 ${(rowIndex ?? 0) + 1} 行`);
    
    const success = await addCellLock('row', rowId);
    if (!success) {
      // 如果失败，store 会自动回滚，这里显示错误
      notify.error('锁定行失败，已回滚');
    }
  }, [rowId, rowIndex, addCellLock]);
  
  // 解锁行
  const handleUnlockRow = useCallback(async () => {
    if (!rowLock) return;
    
    // 乐观更新已在 store 中处理，这里立即显示成功提示
    notify.success(`已解锁第 ${(rowIndex ?? 0) + 1} 行`);
    
    const success = await removeCellLock(rowLock.id);
    if (!success) {
      notify.error('解锁行失败，已回滚');
    }
  }, [rowLock, rowIndex, removeCellLock]);
  
  // 锁定列
  const handleLockColumn = useCallback(async () => {
    if (!fieldId) return;
    
    // 乐观更新已在 store 中处理，这里立即显示成功提示
    notify.success(`已锁定「${fieldName || fieldId}」列`);
    
    const success = await addCellLock('column', fieldId);
    if (!success) {
      notify.error('锁定列失败，已回滚');
    }
  }, [fieldId, fieldName, addCellLock]);
  
  // 解锁列
  const handleUnlockColumn = useCallback(async () => {
    if (!columnLock) return;
    
    // 乐观更新已在 store 中处理，这里立即显示成功提示
    notify.success(`已解锁「${fieldName || fieldId}」列`);
    
    const success = await removeCellLock(columnLock.id);
    if (!success) {
      notify.error('解锁列失败，已回滚');
    }
  }, [columnLock, fieldName, fieldId, removeCellLock]);
  
  // 如果不是 Owner，不显示菜单
  if (!canManage) {
    return <>{children}</>;
  }
  
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        {/* 行锁定选项 */}
        {rowId && (
          <>
            {isRowLocked ? (
              <ContextMenuItem onClick={handleUnlockRow} className="gap-2">
                <Unlock className="h-4 w-4 text-orange-500" />
                <span>解锁此行</span>
              </ContextMenuItem>
            ) : (
              <ContextMenuItem onClick={handleLockRow} className="gap-2">
                <Lock className="h-4 w-4 text-orange-500" />
                <span>锁定此行</span>
              </ContextMenuItem>
            )}
          </>
        )}
        
        {/* 列锁定选项 */}
        {fieldId && (
          <>
            {rowId && <ContextMenuSeparator />}
            {isColumnLocked ? (
              <ContextMenuItem onClick={handleUnlockColumn} className="gap-2">
                <Unlock className="h-4 w-4 text-blue-500" />
                <span>解锁「{fieldName || '此列'}」</span>
              </ContextMenuItem>
            ) : (
              <ContextMenuItem onClick={handleLockColumn} className="gap-2">
                <Lock className="h-4 w-4 text-blue-500" />
                <span>锁定「{fieldName || '此列'}」</span>
              </ContextMenuItem>
            )}
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
