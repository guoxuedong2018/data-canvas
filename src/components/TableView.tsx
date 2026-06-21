/**
 * TableView - 基于 react-data-grid 的表格视图组件
 * 
 * 包含：
 * - Toolbar (筛选、字段显隐、历史记录)
 * - DataGrid 核心表格
 * - 批量执行对话框
 */

'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Plus, Eye, Check, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import { FilterPopover } from '@/components/FilterPopover';
import { HistoryButton } from '@/components/HistoryDrawer';
import { BatchExecuteDialog } from '@/components/BatchExecuteDialog';
import { TableViewV2 } from '@/components/TableViewV2';
import { FieldConfigPanel } from '@/components/FieldConfigPanel';
import { LockRegionPanel } from '@/components/LockRegionPanel';
import { WorkflowManagerButton } from '@/components/workflow/WorkflowManagerButton';
import { UndoRedoButtons } from '@/components/UndoRedoButtons';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { filterRows } from '@/lib/filterRules';
import { EmptyTableGuide } from '@/components/onboarding';
import type { WidgetFilter } from '@/types/visualize';
import type { FieldDefinition } from '@/types';

// 字段显隐切换组件
function FieldVisibilityToggle({
  fields,
  visibleFields,
  onToggle,
  onSetVisibility,
}: {
  fields: { id: string; name: string }[];
  visibleFields: string[];
  onToggle: (fieldId: string) => void;
  onSetVisibility: (fieldIds: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  
  const filteredFields = fields.filter(f =>
    f.name.toLowerCase().includes(search.toLowerCase())
  );
  
  // 计算当前显示状态
  const allFieldIds = fields.map(f => f.id);
  const allVisible = allFieldIds.length > 0 && allFieldIds.every(id => visibleFields.includes(id));
  const noneVisible = allFieldIds.length > 0 && allFieldIds.every(id => !visibleFields.includes(id));
  
  const handleSelectAll = () => {
    onSetVisibility(allFieldIds);
  };
  
  const handleDeselectAll = () => {
    onSetVisibility([]);
  };
  
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Eye className="h-4 w-4 mr-2" />
          字段显隐
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="end">
        <div className="p-2 border-b">
          <div className="flex items-center px-2 py-1 bg-gray-50 rounded border">
            <Search className="w-3 h-3 text-gray-400 mr-2" />
            <input
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center justify-between px-2 py-1.5 border-b">
          <span className="text-xs text-gray-500">{visibleFields.length}/{fields.length} 已选</span>
          <div className="flex gap-1">
            <button
              className={`px-2 py-0.5 text-xs rounded transition-colors ${
                allVisible 
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                  : 'bg-blue-50 text-blue-600 hover:bg-blue-100'
              }`}
              onClick={handleSelectAll}
              disabled={allVisible}
            >
              全选
            </button>
            <button
              className={`px-2 py-0.5 text-xs rounded transition-colors ${
                noneVisible 
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
              onClick={handleDeselectAll}
              disabled={noneVisible}
            >
              取消
            </button>
          </div>
        </div>
        <div className="p-1 max-h-64 overflow-y-auto">
          <div className="px-2 py-1.5 text-xs font-medium text-gray-500">Visible</div>
          {filteredFields.map(field => {
            const isVisible = visibleFields.includes(field.id);
            return (
              <div
                key={field.id}
                className="flex items-center px-2 py-1.5 hover:bg-gray-100 rounded cursor-pointer text-sm"
                onClick={() => onToggle(field.id)}
              >
                <div className={`w-4 h-4 mr-2 rounded border flex items-center justify-center ${isVisible ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                  {isVisible && <Check className="w-3 h-3 text-white" />}
                </div>
                <span className="truncate flex-1">{field.name}</span>
              </div>
            );
          })}
          {filteredFields.length === 0 && (
            <div className="px-2 py-4 text-center text-xs text-gray-500">
              No fields found
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function isBackendInitialField(field: FieldDefinition): boolean {
  return field.name === 'Field 1'
    && field.type === 'text'
    && field.componentType === 'input'
    && !field.id.startsWith('field-');
}

/**
 * TableView 主组件
 */
export function TableView() {
  // Store state
  const currentProject = useAppStore(state => state.currentProject);
  const currentUser = useAppStore(state => state.currentUser);
  const isLoading = useAppStore(state => state.isLoading);
  const isLoadingMore = useAppStore(state => state.rowsPagination?.isLoadingMore);
  const hasLoadedProject = useAppStore(state => state.hasLoadedProject);
  const updateRowData = useAppStore(state => state.updateRowData);
  const addRow = useAppStore(state => state.addRow);
  const addRows = useAppStore(state => state.addRows);
  const addRowAfter = useAppStore(state => state.addRowAfter);
  const deleteRows = useAppStore(state => state.deleteRows);
  const reorderFields = useAppStore(state => state.reorderFields);
  const addField = useAppStore(state => state.addField);
  const toggleFieldVisibility = useAppStore(state => state.toggleFieldVisibility);
  const setFieldsVisibility = useAppStore(state => state.setFieldsVisibility);
  const filterState = useAppStore(state => state.filterState);
  const setFilterState = useAppStore(state => state.setFilterState);
  const setSelectedRow = useAppStore(state => state.setSelectedRow);
  const setSelectedField = useAppStore(state => state.setSelectedField);
  const setViewMode = useAppStore(state => state.setViewMode);
  const undoCellChange = useAppStore(state => state.undoCellChange);
  const redoCellChange = useAppStore(state => state.redoCellChange);
  const isOwner = useAppStore(state => state.isOwner);
  const isViewer = useAppStore(state => state.isViewer);
  
  // 键盘快捷键：Ctrl/Cmd+Z 撤销，Ctrl/Cmd+Shift+Z 重做
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // 如果焦点在输入框中，让输入框自己处理撤销
      const activeElement = document.activeElement;
      const isInInput = activeElement instanceof HTMLInputElement || 
                        activeElement instanceof HTMLTextAreaElement;
      if (isInInput) return;
      
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modKey = isMac ? e.metaKey : e.ctrlKey;
      
      if (modKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          // Ctrl/Cmd+Shift+Z: 重做
          const success = await redoCellChange();
          if (success) {
            notify.info('已重做');
          } else {
            notify.warning('没有可重做的操作');
          }
        } else {
          // Ctrl/Cmd+Z: 撤销
          const success = await undoCellChange();
          if (success) {
            notify.info('已撤销');
          } else {
            notify.warning('没有可撤销的操作');
          }
        }
      }
    };
    
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [undoCellChange, redoCellChange]);
  
  // Local state
  const [batchExecuteFieldId, setBatchExecuteFieldId] = useState<string | null>(null);
  const [addRowCount, setAddRowCount] = useState(1);
  
  // 筛选状态
  const currentProjectId = currentProject?.id ?? null;
  const tableFilters = useMemo(() => {
    return currentProjectId ? filterState[currentProjectId] || [] : [];
  }, [filterState, currentProjectId]);
  
  // 可见字段
  const visibleFieldIds = useMemo(() => {
    if (!currentProject || !currentProject.views) return [];
    const currentView = currentProject.views.find(v => v.id === currentProject.currentView);
    return currentView?.visibleFields || currentProject.fields?.map(f => f.id) || [];
  }, [currentProject]);
  
  // 可见字段定义
  const visibleFields = useMemo(() => {
    if (!currentProject) return [];
    return currentProject.fields.filter(f => visibleFieldIds.includes(f.id));
  }, [currentProject, visibleFieldIds]);
  
  // 筛选后的数据
  const filteredData = useMemo(() => {
    if (!currentProject) return [];
    if (tableFilters.length === 0) return currentProject.data;
    
    return filterRows(currentProject.data, tableFilters);
  }, [currentProject, tableFilters]);
  
  // 应用筛选
  const handleApplyFilters = useCallback((filters: WidgetFilter[]) => {
    if (!currentProjectId) return;
    setFilterState(currentProjectId, filters);
  }, [currentProjectId, setFilterState]);
  
  // 单元格更新
  const handleCellUpdate = useCallback((rowId: string, fieldId: string, value: unknown) => {
    updateRowData(rowId, fieldId, value);
  }, [updateRowData]);
  
  // 行点击 - 仅选中，不跳转视图
  const handleRowClick = useCallback((row: { id: string }) => {
    setSelectedRow(row.id);
  }, [setSelectedRow]);
  
  // 点击序号跳转 Review 视图
  const handleGoToReview = useCallback((rowId: string) => {
    setSelectedRow(rowId);
    setViewMode('review');
  }, [setSelectedRow, setViewMode]);
  
  // 添加新行
  const handleAddRow = useCallback(() => {
    addRow();
  }, [addRow]);
  
  // 在指定行后插入新行
  const handleInsertRowAfter = useCallback((afterRowId: string) => {
    addRowAfter(afterRowId);
  }, [addRowAfter]);
  
  // 批量删除行
  const handleDeleteRows = useCallback((rowIds: string[]) => {
    deleteRows(rowIds);
  }, [deleteRows]);
  
  // 列重排序
  const handleReorderFields = useCallback((sourceFieldId: string, targetFieldId: string) => {
    if (!currentProject) return;
    
    const sourceIndex = currentProject.fields.findIndex(f => f.id === sourceFieldId);
    const targetIndex = currentProject.fields.findIndex(f => f.id === targetFieldId);
    
    if (sourceIndex !== -1 && targetIndex !== -1) {
      reorderFields(sourceIndex, targetIndex);
    }
  }, [currentProject, reorderFields]);
  
  // 新建字段面板状态
  const [isNewFieldPanelOpen, setIsNewFieldPanelOpen] = useState(false);
  
  // 表格容器 ref，用于滚动到新字段
  const tableContainerRef = useRef<HTMLDivElement>(null);
  
  // 滚动到表格最后一列（新字段位置）
  const scrollToLastColumn = useCallback(() => {
    // 延迟执行，等待 DOM 更新
    setTimeout(() => {
      const container = tableContainerRef.current;
      if (!container) return;
      
      // 找到 react-data-grid 的滚动容器
      const rdgElement = container.querySelector('.rdg');
      if (rdgElement) {
        // 滚动到最右边
        rdgElement.scrollLeft = rdgElement.scrollWidth;
      }
    }, 100);
  }, []);
  
  // 无项目时不渲染
  if (!currentProject) {
    return null;
  }

  // 表格加载状态判断：
  // 1. isLoading 或项目尚未加载完成（hasLoadedProject=false）→ 显示骨架屏
  // 2. isLoadingMore（刷新数据）且数据为空 → 显示骨架屏
  // 关键：项目切换时 hasLoadedProject 先被置为 false，确保中间态不闪空白或空引导
  const hasNoData = !currentProject?.data || currentProject.data.length === 0;
  const fields = currentProject.fields || [];
  const hasNoFields = fields.length === 0;
  const hasOnlyBackendInitialField = fields.length === 1 && isBackendInitialField(fields[0]);
  const shouldShowSkeleton = (!hasLoadedProject || ((isLoading || isLoadingMore) && hasNoData));
  // 没有任何字段时无法编辑数据，即使残留行数据也应回到引导态；
  // 后端默认 Field 1 在无行时只作为占位字段，新建项目仍展示引导。
  const shouldShowEmptyGuide = hasLoadedProject && !isLoading && (
    hasNoFields || (hasNoData && hasOnlyBackendInitialField)
  );
  
  return (
    <TooltipProvider>
      <div className="flex-1 flex overflow-hidden flex-col">
        {/* Toolbar */}
        <div className="relative h-14 flex items-center justify-between px-4 border-b overflow-hidden">
          <div className="flex items-center gap-2">
            <FilterPopover
              fields={currentProject.fields}
              rows={currentProject.data}
              filters={tableFilters}
              onApply={handleApplyFilters}
              members={currentProject.members}
            />
            {/* 字段显隐 - 仅 Owner 可见 */}
            {isOwner() && (
              <FieldVisibilityToggle
                fields={currentProject.fields}
                visibleFields={visibleFieldIds}
                onToggle={toggleFieldVisibility}
                onSetVisibility={setFieldsVisibility}
              />
            )}
            <LockRegionPanel 
              fields={currentProject.fields}
              rows={filteredData}
            />
            {/* 历史记录 - 仅 Owner 可见 */}
            {isOwner() && <HistoryButton />}
            {/* 工作流管理 - 非只读用户可见 */}
            {!isViewer() && <WorkflowManagerButton />}
          </div>
          
          {/* 右侧：撤回/重做按钮 */}
          <div className="flex items-center">
            <UndoRedoButtons />
          </div>
        </div>
        
        {/* 主表格区域 */}
        <div className="flex-1 flex flex-col overflow-hidden relative">
          <div className="flex-1 flex overflow-hidden relative pr-12">
            {/* DataGrid 核心 */}
            <div ref={tableContainerRef} className="flex-1 min-h-0 w-full max-w-full">
              {/* 数据加载中：显示骨架屏 */}
              {shouldShowSkeleton ? (
                <div className="flex flex-col items-center justify-center h-full bg-gray-50/50">
                  <LoadingSpinner size="md" text="数据加载中..." />
                  <div className="mt-4 text-sm text-gray-400">
                    正在加载表格数据，大数据量可能需要较长时间
                  </div>
                </div>
              ) : shouldShowEmptyGuide ? (
                <EmptyTableGuide />
              ) : (
                <TableViewV2
                projectId={currentProject.id}
                fields={visibleFields}
                rows={filteredData}
                visibleFieldIds={visibleFieldIds}
                onCellUpdate={handleCellUpdate}
                onRowClick={handleRowClick}
                onGoToReview={handleGoToReview}
                onBatchExecute={setBatchExecuteFieldId}
                onReorderFields={handleReorderFields}
                onInsertRowAfter={isOwner() ? handleInsertRowAfter : undefined}
                onDeleteRows={handleDeleteRows}
              />
              )}
            </div>
            
            {/* 右侧添加字段按钮 */}
            <div className="absolute right-0 top-0 bottom-0 w-12 flex flex-col items-center pt-2 border-l bg-background z-30">
              <Popover open={isNewFieldPanelOpen} onOpenChange={setIsNewFieldPanelOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                    title="添加字段"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent 
                  className="w-80 p-0 max-h-[80vh] overflow-y-auto" 
                  align="end" 
                  side="left"
                  sideOffset={8}
                  onOpenAutoFocus={(e) => e.preventDefault()}
                  onFocusOutside={(e) => e.preventDefault()}
                  onInteractOutside={(e) => e.preventDefault()}
                >
                  <FieldConfigPanel
                    fieldId={null}
                    onClose={() => setIsNewFieldPanelOpen(false)}
                    onCreate={() => {
                      // 创建成功后，滚动到最后一列
                      scrollToLastColumn();
                    }}
                  />
                </PopoverContent>
              </Popover>
              
            </div>
          </div>
          
          {/* 底部状态栏 */}
          <div className="h-10 px-4 border-t bg-gray-50 flex items-center justify-between text-sm flex-shrink-0">
            {/* 左侧：行数统计 */}
            <div className="text-gray-500">
              共 <span className="font-medium text-gray-700">{currentProject?.data?.length || 0}</span> 行
              {tableFilters.length > 0 && (
                <span className="ml-2">
                  （筛选显示 <span className="font-medium text-gray-700">{filteredData.length}</span> 行）
                </span>
              )}
            </div>
            
            {/* 右侧：批量添加行 */}
            {isOwner() && (
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-gray-400" />
                <span className="text-gray-500">添加</span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={addRowCount}
                  onChange={(e) => setAddRowCount(Math.max(1, Math.min(100, parseInt(e.target.value) || 1)))}
                  className="w-14 h-7 text-center px-1"
                />
                <span className="text-gray-500">行</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-3"
                  onClick={() => addRows(addRowCount)}
                >
                  确定
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
      
      {/* 批量执行对话框 */}
      <BatchExecuteDialog
        open={batchExecuteFieldId !== null}
        onOpenChange={(open) => {
          if (!open) setBatchExecuteFieldId(null);
        }}
        field={currentProject?.fields.find(f => f.id === batchExecuteFieldId) || null}
      />
    </TooltipProvider>
  );
}

export default TableView;
