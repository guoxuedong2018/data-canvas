'use client';

import { useState, useMemo } from 'react';
import { Lock, Unlock, Rows3, Columns3, AlertTriangle, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

import { useAppStore } from '@/lib/store';
import { notify } from '@/lib/notify';
import type { CellLock, FieldDefinition, DataRow } from '@/types';

interface LockRegionPanelProps {
  fields: FieldDefinition[];
  rows: DataRow[];
}

interface LockGroup {
  batchId: string;
  lockType: 'row' | 'column';
  locks: CellLock[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  reason?: string;
}

export function LockRegionPanel({ fields, rows }: LockRegionPanelProps) {
  const {
    cellLocks,
    removeCellLock,
    batchRemoveCellLocks,
    isOwner,
  } = useAppStore();

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'row' | 'column'>('row');
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const { rowLockGroups, columnLockGroups, totalRowLocks, totalColumnLocks } = useMemo(() => {
    const rowGroups = new Map<string, LockGroup>();
    const columnGroups = new Map<string, LockGroup>();
    const seenIds = new Set<string>();
    
    cellLocks.forEach((lock: CellLock) => {
      if (seenIds.has(lock.id)) return;
      seenIds.add(lock.id);
      
      const groupKey = lock.batchId || lock.id;
      const targetGroups = lock.lockType === 'row' ? rowGroups : columnGroups;
      
      if (targetGroups.has(groupKey)) {
        targetGroups.get(groupKey)!.locks.push(lock);
      } else {
        targetGroups.set(groupKey, {
          batchId: groupKey,
          lockType: lock.lockType as 'row' | 'column',
          locks: [lock],
          createdBy: lock.createdBy,
          createdByName: lock.createdByName || '未知',
          createdAt: lock.createdAt,
          reason: lock.reason,
        });
      }
    });
    
    const sortByTime = (a: LockGroup, b: LockGroup) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    
    return {
      rowLockGroups: Array.from(rowGroups.values()).sort(sortByTime),
      columnLockGroups: Array.from(columnGroups.values()).sort(sortByTime),
      totalRowLocks: Array.from(rowGroups.values()).reduce((sum, g) => sum + g.locks.length, 0),
      totalColumnLocks: Array.from(columnGroups.values()).reduce((sum, g) => sum + g.locks.length, 0),
    };
  }, [cellLocks]);

  const getRowName = (rowId: string) => {
    const rowIndex = rows.findIndex(r => r.id === rowId);
    return rowIndex >= 0 ? '第 ' + (rowIndex + 1) + ' 行' : rowId;
  };

  const getColumnName = (fieldId: string) => {
    const field = fields.find(f => f.id === fieldId);
    return field?.name || fieldId;
  };

  const getGroupDisplayName = (group: LockGroup) => {
    if (group.locks.length === 1) {
      return group.lockType === 'row' 
        ? getRowName(group.locks[0].targetId)
        : getColumnName(group.locks[0].targetId);
    }
    
    if (group.lockType === 'row') {
      const rowIndices = group.locks
        .map(l => rows.findIndex(r => r.id === l.targetId))
        .filter(i => i >= 0)
        .sort((a, b) => a - b);
      
      if (rowIndices.length === 0) return group.locks.length + ' 行';
      
      const isConsecutive = rowIndices.every((val, i, arr) => 
        i === 0 || val === arr[i - 1] + 1
      );
      
      if (isConsecutive && rowIndices.length > 2) {
        return '第 ' + (rowIndices[0] + 1) + ' - ' + (rowIndices[rowIndices.length - 1] + 1) + ' 行';
      }
      
      return group.locks.length + ' 行';
    }
    
    return group.locks.length + ' 列';
  };

  const handleUnlockGroup = async (group: LockGroup) => {
    const groupId = group.batchId;
    setUnlockingId(groupId);
    
    try {
      if (group.locks.length === 1) {
        await removeCellLock(group.locks[0].id);
      } else {
        const lockIds = group.locks.map(l => l.id);
        const success = await batchRemoveCellLocks(lockIds);
        if (success) {
          notify.success('已解锁 ' + group.locks.length + (group.lockType === 'row' ? ' 行' : ' 列'));
        } else {
          notify.error('解锁失败');
        }
      }
    } finally {
      setUnlockingId(null);
    }
  };

  const canManageLocks = isOwner();
  const totalGroups = rowLockGroups.length + columnLockGroups.length;

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Lock className="h-4 w-4" />
            锁定区域
            {totalGroups > 0 && (
              <span className="bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded text-xs font-medium">
                {totalGroups}
              </span>
            )}
          </Button>
        </SheetTrigger>
        <SheetContent className="w-[400px] sm:w-[540px]">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              锁定区域管理
            </SheetTitle>
            <SheetDescription>
              锁定行或列后，非管理员用户将无法编辑锁定区域的内容
            </SheetDescription>
          </SheetHeader>

          {!canManageLocks && (
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-yellow-600 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-yellow-800">
                只有项目管理员可以管理锁定区域。您可以查看当前的锁定状态，但无法添加或删除锁定。
              </div>
            </div>
          )}

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'row' | 'column')} className="mt-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="row" className="flex items-center gap-2">
                <Rows3 className="h-4 w-4" />
                行锁定 ({rowLockGroups.length})
              </TabsTrigger>
              <TabsTrigger value="column" className="flex items-center gap-2">
                <Columns3 className="h-4 w-4" />
                列锁定 ({columnLockGroups.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="row" className="mt-4 space-y-4">
              <div>
                <Label className="text-sm font-medium text-gray-700">
                  已锁定的行 {totalRowLocks > 0 && <span className="text-gray-400">（共 {totalRowLocks} 行）</span>}
                </Label>
                {rowLockGroups.length === 0 ? (
                  <div className="mt-2 p-4 text-center text-gray-500 bg-gray-50 rounded-md">
                    暂无锁定的行
                  </div>
                ) : (
                  <div className="mt-2 space-y-2 max-h-[300px] overflow-y-auto">
                    {rowLockGroups.map((group) => (
                      <div
                        key={'row-group-' + group.batchId}
                        className="flex items-center justify-between p-3 bg-orange-50 border border-orange-200 rounded-md"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm flex items-center gap-2">
                            {getGroupDisplayName(group)}
                            {group.locks.length > 1 && (
                              <span className="text-xs bg-orange-200 text-orange-700 px-1.5 py-0.5 rounded">
                                批量
                              </span>
                            )}
                          </div>
                          {group.reason && (
                            <div className="text-xs text-gray-500 truncate mt-0.5">{group.reason}</div>
                          )}
                          <div className="text-xs text-gray-400 mt-0.5">
                            锁定者: {group.createdByName}
                          </div>
                        </div>
                        {canManageLocks && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-orange-600 hover:text-orange-700 hover:bg-orange-100"
                            onClick={() => handleUnlockGroup(group)}
                            disabled={unlockingId === group.batchId}
                          >
                            <Unlock className="h-4 w-4 mr-1" />
                            {group.locks.length > 1 ? '全部解锁' : '解锁'}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="column" className="mt-4 space-y-4">
              <div>
                <Label className="text-sm font-medium text-gray-700">
                  已锁定的列 {totalColumnLocks > 0 && <span className="text-gray-400">（共 {totalColumnLocks} 列）</span>}
                </Label>
                {columnLockGroups.length === 0 ? (
                  <div className="mt-2 p-4 text-center text-gray-500 bg-gray-50 rounded-md">
                    暂无锁定的列
                  </div>
                ) : (
                  <div className="mt-2 space-y-2 max-h-[300px] overflow-y-auto">
                    {columnLockGroups.map((group) => (
                      <div
                        key={'col-group-' + group.batchId}
                        className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-md"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm flex items-center gap-2">
                            {getGroupDisplayName(group)}
                            {group.locks.length > 1 && (
                              <span className="text-xs bg-blue-200 text-blue-700 px-1.5 py-0.5 rounded">
                                批量
                              </span>
                            )}
                          </div>
                          {group.reason && (
                            <div className="text-xs text-gray-500 truncate mt-0.5">{group.reason}</div>
                          )}
                          <div className="text-xs text-gray-400 mt-0.5">
                            锁定者: {group.createdByName}
                          </div>
                        </div>
                        {canManageLocks && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-blue-600 hover:text-blue-700 hover:bg-blue-100"
                            onClick={() => handleUnlockGroup(group)}
                            disabled={unlockingId === group.batchId}
                          >
                            <Unlock className="h-4 w-4 mr-1" />
                            {group.locks.length > 1 ? '全部解锁' : '解锁'}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>

          <div className="mt-6 p-3 bg-gray-50 rounded-md flex items-start gap-2">
            <Info className="h-4 w-4 text-gray-500 mt-0.5 flex-shrink-0" />
            <div className="text-xs text-gray-600">
              <p>• <strong>快捷操作</strong>：右键点击单元格可快速锁定/解锁行或列</p>
              <p>• <strong>批量操作</strong>：选中多行后可在底部工具栏一键锁定</p>
              <p>• 锁定后，非管理员用户将无法编辑锁定区域的数据</p>
              <p>• 管理员用户可以随时编辑任何区域</p>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
