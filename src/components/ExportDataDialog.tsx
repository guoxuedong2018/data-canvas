'use client';

import { useState, useMemo, useEffect } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useAppStore } from '@/lib/store';
import { exportData } from '@/lib/exportUtils';
import { notify } from '@/lib/notify';
import { filterRows } from '@/lib/filterRules';

interface ExportDataDialogProps {
  disabled?: boolean;
}

export function ExportDataDialog({ disabled }: ExportDataDialogProps) {
  const [open, setOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const currentProject = useAppStore((state) => state.currentProject);
  const filterState = useAppStore((state) => state.filterState);

  // 计算过滤后的数据
  const filteredData = useMemo(() => {
    if (!currentProject) return [];
    
    const projectFilters = filterState[currentProject.id] || [];
    if (projectFilters.length === 0) return currentProject.data;

    return filterRows(currentProject.data, projectFilters);
  }, [currentProject, filterState]);

  const totalRows = currentProject?.data?.length || 0;
  const filteredRows = filteredData?.length || 0;
  const hasFilter = totalRows !== filteredRows;

  const handleExport = async () => {
    if (!currentProject) return;

    setIsExporting(true);
    
    try {
      // 使用 setTimeout 让 UI 有时间更新
      await new Promise(resolve => setTimeout(resolve, 100));
      
      exportData(
        filteredData,
        currentProject.fields,
        currentProject.name,
        currentProject.members // 传递成员列表用于 Assignee 名称转换
      );

      notify.success(`已导出 ${filteredRows} 行数据为 Excel 格式`);
      setOpen(false);
    } catch (error) {
      console.error('Export failed:', error);
      notify.error('导出失败，请稍后重试');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <Download className="w-4 h-4 mr-1" />
          导出数据
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>导出数据</DialogTitle>
          <DialogDescription>
            将当前数据导出为 Excel 文件下载到本地
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {/* 数据统计 */}
          <div className="bg-gray-50 rounded-lg p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">导出行数</span>
              <span className="font-medium">
                {hasFilter ? (
                  <span>
                    <span className="text-blue-600">{filteredRows}</span>
                    <span className="text-gray-400"> / {totalRows} 行</span>
                    <span className="text-xs text-gray-500 ml-2">(已筛选)</span>
                  </span>
                ) : (
                  <span>{totalRows} 行</span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm mt-2">
              <span className="text-gray-600">导出列数</span>
              <span className="font-medium">{currentProject?.fields?.length || 0} 列</span>
            </div>
          </div>

          {/* 导出格式信息 */}
          <div className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 bg-white">
            <FileSpreadsheet className="w-5 h-5 text-green-600" />
            <div className="flex-1">
              <div className="font-medium text-gray-900">Excel (.xlsx)</div>
              <div className="text-xs text-gray-500">适合用 Excel 打开编辑</div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button onClick={handleExport} disabled={isExporting || filteredRows === 0}>
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                导出中...
              </>
            ) : (
              <>
                <Download className="w-4 h-4 mr-2" />
                导出 Excel
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
