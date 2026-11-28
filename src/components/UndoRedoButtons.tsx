'use client';

import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { notify } from '@/lib/notify';
import { cellUndoStack, useAppStore } from '@/lib/store';
import { Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface UndoRedoButtonsProps {
  className?: string;
}

/**
 * 撤回/重做按钮组件
 * 支持 Build 和 Review 视图的单元格编辑撤回
 */
export function UndoRedoButtons({ className }: UndoRedoButtonsProps) {
  const currentUserId = useAppStore((state) => state.currentUser?.id);
  const undoCellChange = useAppStore((state) => state.undoCellChange);
  const redoCellChange = useAppStore((state) => state.redoCellChange);
  const canUndoCell = useAppStore((state) => state.canUndoCell);
  const canRedoCell = useAppStore((state) => state.canRedoCell);
  const isViewer = useAppStore((state) => state.isViewer);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // 订阅撤销/重做栈变化（零轮询实时响应）
  useEffect(() => {
    const syncState = () => {
      setCanUndo(canUndoCell());
      setCanRedo(canRedoCell());
    };
    syncState();
    return cellUndoStack.subscribe(syncState);
  }, [currentUserId, canUndoCell, canRedoCell]);

  const handleUndo = useCallback(async () => {
    const success = await undoCellChange();
    if (success) {
      notify.info('已撤销');
      setCanUndo(canUndoCell());
      setCanRedo(canRedoCell());
    } else {
      notify.warning('没有可撤销的操作');
    }
  }, [undoCellChange, canUndoCell, canRedoCell]);

  const handleRedo = useCallback(async () => {
    const success = await redoCellChange();
    if (success) {
      notify.info('已重做');
      setCanUndo(canUndoCell());
      setCanRedo(canRedoCell());
    } else {
      notify.warning('没有可重做的操作');
    }
  }, [redoCellChange, canUndoCell, canRedoCell]);

  // Viewer 角色不显示撤回按钮
  if (isViewer()) {
    return null;
  }

  const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  const modKey = isMac ? '⌘' : 'Ctrl';

  return (
    <TooltipProvider delayDuration={300}>
      <div className={`flex items-center gap-1 ${className || ''}`}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="sm" onClick={handleUndo} disabled={!canUndo} className="h-8 w-8 p-0">
              <Undo2 className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <p>撤销 ({modKey}+Z)</p>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="sm" onClick={handleRedo} disabled={!canRedo} className="h-8 w-8 p-0">
              <Redo2 className="w-4 h-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <p>重做 ({modKey}+Shift+Z)</p>
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
