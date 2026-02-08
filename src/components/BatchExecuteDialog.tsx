'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import { tokenManager } from '@/lib/api';
import { notify } from '@/lib/notify';
import { Play, Loader2, CheckCircle, XCircle, AlertCircle, Sparkles, Code, Lock } from 'lucide-react';
import type { FieldDefinition, AIModelConfig, PythonCodeConfig } from '@/types';

interface BatchExecuteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  field: FieldDefinition | null;
}

interface ExecuteResult {
  rowId: string;
  success: boolean;
  output?: string;
  error?: string;
  duration?: number;
}

interface ExecuteSummary {
  total: number;
  success: number;
  failed: number;
}

export function BatchExecuteDialog({ open, onOpenChange, field }: BatchExecuteDialogProps) {
  const currentProject = useAppStore((state) => state.currentProject);
  const reloadCurrentProject = useAppStore((state) => state.reloadCurrentProject);
  const applyCellChanges = useAppStore((state) => state.applyCellChanges);
  const setPendingCells = useAppStore((state) => state.setPendingCells);
  const setFieldExecutionProgress = useAppStore((state) => state.setFieldExecutionProgress);
  const clearFieldExecutionProgress = useAppStore((state) => state.clearFieldExecutionProgress);
  const markCellExecuting = useAppStore((state) => state.markCellExecuting);
  const markCellComplete = useAppStore((state) => state.markCellComplete);
  const clearExecutionState = useAppStore((state) => state.clearExecutionState);
  const rows = currentProject?.data || [];
  
  const [mode, setMode] = useState<'test' | 'batch'>('test');
  const [isExecuting, setIsExecuting] = useState(false);
  const [results, setResults] = useState<ExecuteResult[]>([]);
  
  // 锁定检查相关
  const isCellLocked = useAppStore((state) => state.isCellLocked);
  const isOwner = useAppStore((state) => state.isOwner);
  const [lockedRowIds, setLockedRowIds] = useState<string[]>([]);
  const [lockConflictMode, setLockConflictMode] = useState<'skip' | 'all' | null>(null);
  const [summary, setSummary] = useState<ExecuteSummary | null>(null);
  const [testRowIndex, setTestRowIndex] = useState(0);
  
  // 执行中阻止页面离开（刷新、关闭、后退）
  useEffect(() => {
    if (!isExecuting) return;
    
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 现代浏览器会忽略自定义消息，显示默认提示
      e.returnValue = '批量执行正在进行中，离开页面将中断执行。确定要离开吗？';
      return e.returnValue;
    };
    
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isExecuting]);
  
  // 重置状态（仅重置对话框内部状态，不影响后台执行状态）
  useEffect(() => {
    if (open) {
      setMode('test');
      setResults([]);
      setSummary(null);
      setTestRowIndex(0);
      setProgress(null);
      setCurrentRowIndex(null);
      // 重置锁定冲突状态
      setLockedRowIds([]);
      setLockConflictMode(null);
    }
    // 注意：对话框关闭时不清除 executingCells/pendingCells，因为后台任务可能还在执行
  }, [open]);
  
  // 获取工具类型和配置（从 field.config 中获取）
  const toolType = field?.config?.tool || 'user-input';
  const aiConfig = field?.config?.aiConfig as AIModelConfig | undefined;
  const pythonConfig = field?.config?.pythonConfig as PythonCodeConfig | undefined;
  
  // 检查配置是否有效
  const isConfigValid = useCallback(() => {
    if (toolType === 'ai-model') {
      return !!aiConfig?.userPromptTemplate;
    }
    if (toolType === 'python') {
      return !!pythonConfig?.code;
    }
    return false;
  }, [toolType, aiConfig, pythonConfig]);

  // 进度状态
  const [progress, setProgress] = useState<{ processed: number; total: number; percent: number } | null>(null);
  const [currentRowIndex, setCurrentRowIndex] = useState<number | null>(null);
  
  // 执行 AI 批量处理（支持 SSE 流式输出）
  const executeAI = async (rowIds: string[], useStream: boolean = true) => {
    if (!currentProject || !field || !aiConfig) return;

    // 流式模式
    if (useStream && rowIds.length > 1) {
      const token = tokenManager.getAccessToken();
      const response = await fetch('/api/execute/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          projectId: currentProject.id,
          fieldId: field.id,
          rowIds,
          config: aiConfig,
          mode,
          stream: true,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || '执行失败');
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      const decoder = new TextDecoder();
      let finalResult: { results: ExecuteResult[]; summary: ExecuteSummary } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              
              switch (event.type) {
                case 'start':
                  // pending 状态已在 handleExecute 中设置
                  break;
                case 'row_start':
                  // 标记当前行为执行中
                  if (field && event.data.rowId) {
                    markCellExecuting(event.data.rowId, field.id);
                    // 更新当前行索引
                    setCurrentRowIndex(event.data.index);
                  }
                  break;
                case 'row_complete':
                  // 标记完成并实时更新单元格值
                  if (field && event.data.rowId) {
                    markCellComplete(event.data.rowId, field.id);
                    // 实时更新前端数据
                    if (event.data.output !== undefined) {
                      applyCellChanges([{
                        rowId: event.data.rowId,
                        fieldId: field.id,
                        value: event.data.output,
                      }]);
                    }
                    // 更新进度（列头圆环 + 对话框进度条）
                    const processed = event.data.processed || ((event.data.completed || 0) + (event.data.failed || 0));
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'row_error':
                  // 标记完成（即使失败也要移除 loading）
                  if (field && event.data.rowId) {
                    markCellComplete(event.data.rowId, field.id);
                    // 更新进度
                    const processed = event.data.processed || ((event.data.completed || 0) + (event.data.failed || 0));
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'progress':
                  // 进度更新事件
                  if (field) {
                    const processed = event.data.processed || 0;
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'complete':
                  finalResult = event.data;
                  break;
              }
            } catch {
              // 忽略解析错误
            }
          }
        }
      }

      return finalResult;
    }

    // 非流式模式（单行测试或后备）
    const token = tokenManager.getAccessToken();
    const response = await fetch('/api/execute/ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        projectId: currentProject.id,
        fieldId: field.id,
        rowIds,
        config: aiConfig,
        mode,
        stream: false,
      }),
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || '执行失败');
    }
    
    return response.json();
  };
  
  // 执行 Python 代码（支持 SSE 流式输出）
  const executePython = async (rowIds: string[], useStream: boolean = true) => {
    if (!currentProject || !field || !pythonConfig) return;
    
    // 流式模式
    if (useStream && rowIds.length > 1) {
      const token = tokenManager.getAccessToken();
      const response = await fetch('/api/execute/python', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          projectId: currentProject.id,
          fieldId: field.id,
          rowIds,
          config: pythonConfig,
          mode,
          stream: true,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || '执行失败');
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      const decoder = new TextDecoder();
      let finalResult: { results: ExecuteResult[]; summary: ExecuteSummary } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              
              switch (event.type) {
                case 'start':
                  break;
                case 'row_start':
                  if (field && event.data.rowId) {
                    markCellExecuting(event.data.rowId, field.id);
                    // 更新当前行索引
                    setCurrentRowIndex(event.data.index);
                  }
                  break;
                case 'row_complete':
                  // 标记完成并实时更新单元格值
                  if (field && event.data.rowId) {
                    markCellComplete(event.data.rowId, field.id);
                    // 实时更新前端数据
                    if (event.data.output !== undefined) {
                      applyCellChanges([{
                        rowId: event.data.rowId,
                        fieldId: field.id,
                        value: event.data.output,
                      }]);
                    }
                    // 更新进度（列头圆环 + 对话框进度条）
                    const processed = event.data.processed || ((event.data.completed || 0) + (event.data.failed || 0));
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'row_error':
                  if (field && event.data.rowId) {
                    markCellComplete(event.data.rowId, field.id);
                    // 更新进度
                    const processed = event.data.processed || ((event.data.completed || 0) + (event.data.failed || 0));
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'progress':
                  // 进度更新事件
                  if (field) {
                    const processed = event.data.processed || 0;
                    const total = event.data.total || rows.length;
                    setFieldExecutionProgress(field.id, processed, total);
                    setProgress({
                      processed,
                      total,
                      percent: Math.round((processed / total) * 100),
                    });
                  }
                  break;
                case 'complete':
                  finalResult = {
                    results: [],
                    summary: {
                      total: event.data.total,
                      success: event.data.completed,
                      failed: event.data.failed,
                    },
                  };
                  break;
              }
            } catch {
              // 忽略解析错误
            }
          }
        }
      }

      return finalResult;
    }
    
    // 非流式模式（单行测试）
    const token = tokenManager.getAccessToken();
    const response = await fetch('/api/execute/python', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        projectId: currentProject.id,
        fieldId: field.id,
        rowIds,
        config: pythonConfig,
        mode,
        stream: false,
      }),
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || '执行失败');
    }
    
    const data = await response.json();
    return {
      results: data.results || [],
      summary: {
        total: data.results?.length || 0,
        success: data.results?.filter((r: ExecuteResult) => r.success).length || 0,
        failed: data.results?.filter((r: ExecuteResult) => !r.success).length || 0,
      },
    };
  };
  
  // 处理执行
  const handleExecute = async () => {
    if (!currentProject || !field) return;
    if (!isConfigValid()) {
      notify.warning('请先完成字段配置');
      return;
    }
    
    // 确定要处理的行
    let targetRowIds = mode === 'test' 
      ? [rows[testRowIndex]?.id].filter(Boolean)
      : rows.map(r => r.id);
    
    if (targetRowIds.length === 0) {
      notify.warning('没有可处理的数据行');
      return;
    }
    
    // 批量模式下检查锁定冲突
    if (mode === 'batch') {
      const locked = targetRowIds.filter(rowId => isCellLocked(rowId, field.id));
      
      if (locked.length > 0) {
        // 如果有锁定且未选择处理方式，显示选择界面
        if (!lockConflictMode) {
          setLockedRowIds(locked);
          return; // 等待用户选择
        }
        
        // 根据用户选择处理
        if (lockConflictMode === 'skip') {
          // 跳过锁定的行
          targetRowIds = targetRowIds.filter(rowId => !locked.includes(rowId));
          if (targetRowIds.length === 0) {
            notify.warning('所有行均已被锁定，无法执行');
            setLockConflictMode(null);
            setLockedRowIds([]);
            return;
          }
        }
        // lockConflictMode === 'all' 时，保持原有 targetRowIds（仅 Owner 可选）
      }
      
      // 重置锁定冲突状态
      setLockConflictMode(null);
      setLockedRowIds([]);
    }

    // 批量模式：立即关闭弹窗，在表格中显示 loading
    if (mode === 'batch') {
      // 先设置所有目标单元格为 pending 状态
      const pending: Record<string, boolean> = {};
      targetRowIds.forEach(rid => {
        pending[`${rid}-${field.id}`] = true;
      });
      setPendingCells(pending);
      
      // 设置字段执行进度
      setFieldExecutionProgress(field.id, 0, targetRowIds.length);
      
      // 关闭弹窗
      onOpenChange(false);
      
      // 后台执行
      executeInBackground(targetRowIds, field);
      return;
    }
    
    // 测试模式：保持弹窗打开
    setIsExecuting(true);
    setResults([]);
    setSummary(null);
    setProgress(null);
    setCurrentRowIndex(null);
    
    try {
      let result;
      
      if (toolType === 'ai-model') {
        result = await executeAI(targetRowIds, false);
      } else if (toolType === 'python') {
        result = await executePython(targetRowIds, false);
      }
      
      if (result) {
        setResults(result.results || []);
        setSummary(result.summary || null);
      }
        
      if (result?.results?.[0]?.success) {
        notify.success('测试执行成功');
      }
    } catch (error) {
      console.error('Test execute error:', error);
      notify.error(error instanceof Error ? error.message : '执行失败');
    } finally {
      setIsExecuting(false);
    }
  };
  
  // 后台执行批量任务
  const executeInBackground = async (targetRowIds: string[], targetField: FieldDefinition) => {
    try {
      let result;
      
      if (toolType === 'ai-model') {
        result = await executeAI(targetRowIds, true);
      } else if (toolType === 'python') {
        result = await executePython(targetRowIds, true);
      }
      
      // 刷新项目数据
      await reloadCurrentProject();
      
      const successCount = result?.summary?.success || 0;
      const failedCount = result?.summary?.failed || 0;
      
      if (successCount > 0) {
        notify.success(`成功处理 ${successCount} 条数据${failedCount > 0 ? `，${failedCount} 条失败` : ''}`);
      } else if (failedCount > 0) {
        notify.error(`处理失败 ${failedCount} 条数据`);
      }
    } catch (error) {
      console.error('Batch execute error:', error);
      notify.error(error instanceof Error ? error.message : '批量执行失败');
    } finally {
      // 确保清除执行状态
      clearExecutionState();
    }
  };
  
  // 如果不是 AI 或 Python 工具类型，不显示对话框
  if (toolType === 'user-input') {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {toolType === 'ai-model' ? (
              <Sparkles className="w-5 h-5 text-purple-500" />
            ) : (
              <Code className="w-5 h-5 text-green-500" />
            )}
            批量执行 - {field?.name}
          </DialogTitle>
        </DialogHeader>
        
        <div className="flex-1 overflow-auto space-y-4">
          {/* 工具类型信息 */}
          <div className="p-3 bg-muted rounded-md text-sm">
            {toolType === 'ai-model' && (
              <div>
                <div className="font-medium mb-1">AI 模型: {aiConfig?.model || 'deepseek-chat'}</div>
                <div className="text-muted-foreground truncate">
                  提示词模板: {aiConfig?.userPromptTemplate || '未配置'}
                </div>
              </div>
            )}
            {toolType === 'python' && (
              <div>
                <div className="font-medium mb-1">Python 代码</div>
                <div className="text-muted-foreground text-xs">
                  {pythonConfig?.code ? `${pythonConfig.code.split('\n').length} 行代码` : '未配置'}
                  {pythonConfig?.inputVariables?.length ? ` | ${pythonConfig.inputVariables.length} 个输入变量` : ''}
                </div>
              </div>
            )}
          </div>
          
          {/* 执行模式选择 */}
          <div className="space-y-2">
            <label className="text-sm font-medium">执行模式</label>
            <div className="flex gap-2">
              <Button
                variant={mode === 'test' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setMode('test')}
                disabled={isExecuting}
              >
                测试单条
              </Button>
              <Button
                variant={mode === 'batch' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setMode('batch')}
                disabled={isExecuting}
              >
                批量执行 ({rows.length} 条)
              </Button>
            </div>
            {mode === 'batch' && (
              <p className="text-xs text-amber-600 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                执行过程中请勿刷新页面，已处理的数据会自动保存
              </p>
            )}
          </div>
          
          {/* 测试模式：选择行 */}
          {mode === 'test' && rows.length > 1 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">选择测试行</label>
              <select
                className="w-full p-2 border rounded-md text-sm"
                value={testRowIndex}
                onChange={(e) => setTestRowIndex(Number(e.target.value))}
                disabled={isExecuting}
              >
                {rows.slice(0, 20).map((row, idx) => (
                  <option key={row.id} value={idx}>
                    第 {idx + 1} 行
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 实时进度条 */}
          {isExecuting && progress && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>执行进度</span>
                <span className="text-muted-foreground">
                  {progress.processed} / {progress.total} ({progress.percent}%)
                  {currentRowIndex !== null && ` - 正在处理第 ${currentRowIndex + 1} 行`}
                </span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                <div 
                  className="h-full bg-purple-500 transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
          
          {/* 执行结果 */}
          {(results.length > 0 || summary) && (
            <div className="space-y-2">
              <label className="text-sm font-medium">执行结果</label>
              
              {/* 统计摘要 */}
              {summary && (
                <div className="flex gap-4 p-2 bg-muted rounded-md text-sm">
                  <span>总计: {summary.total}</span>
                  <span className="text-green-600">成功: {summary.success}</span>
                  <span className="text-red-600">失败: {summary.failed}</span>
                </div>
              )}
              
              {/* 结果列表 */}
              <div className="max-h-60 overflow-auto border rounded-md">
                {results.map((result, idx) => (
                  <div
                    key={result.rowId}
                    className="flex items-start gap-2 p-2 border-b last:border-b-0 text-sm"
                  >
                    {result.success ? (
                      <CheckCircle className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-muted-foreground">第 {idx + 1} 行</div>
                      {result.output && (
                        <div className="mt-1 p-2 bg-muted rounded text-xs whitespace-pre-wrap break-words">
                          {result.output.length > 200 
                            ? result.output.slice(0, 200) + '...' 
                            : result.output}
                        </div>
                      )}
                      {result.error && (
                        <div className="mt-1 text-red-500 text-xs">{result.error}</div>
                      )}
                      {result.duration && (
                        <div className="text-xs text-muted-foreground mt-1">
                          耗时: {result.duration}ms
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {/* 锁定冲突提示 */}
          {lockedRowIds.length > 0 && mode === 'batch' && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
              <div className="flex items-start gap-2">
                <Lock className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <div className="font-medium text-amber-800">检测到锁定冲突</div>
                  <div className="text-sm text-amber-700 mt-1">
                    目标列中有 <strong>{lockedRowIds.length}</strong> 个单元格被锁定，请选择处理方式：
                  </div>
                </div>
              </div>
              
              <div className="space-y-2 ml-7">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="lockConflict"
                    checked={lockConflictMode === 'skip'}
                    onChange={() => setLockConflictMode('skip')}
                    className="w-4 h-4 text-amber-600"
                  />
                  <span className="text-sm">
                    跳过锁定单元格，执行其余 <strong>{rows.length - lockedRowIds.length}</strong> 行
                  </span>
                </label>
                
                {isOwner() && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="lockConflict"
                      checked={lockConflictMode === 'all'}
                      onChange={() => setLockConflictMode('all')}
                      className="w-4 h-4 text-amber-600"
                    />
                    <span className="text-sm">
                      无视锁定，执行全部 <strong>{rows.length}</strong> 行
                      <span className="text-amber-600 ml-1">(Owner 权限)</span>
                    </span>
                  </label>
                )}
                
                {!isOwner() && (
                  <div className="text-xs text-gray-500 mt-1">
                    只有 Owner 可以强制执行锁定的单元格
                  </div>
                )}
              </div>
              
              <div className="flex justify-end gap-2 mt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLockedRowIds([]);
                    setLockConflictMode(null);
                  }}
                >
                  取消
                </Button>
                <Button
                  size="sm"
                  disabled={!lockConflictMode}
                  onClick={handleExecute}
                >
                  确认执行
                </Button>
              </div>
            </div>
          )}
          
          {/* 配置警告 */}
          {!isConfigValid() && (
            <div className="flex items-center gap-2 p-3 bg-yellow-50 text-yellow-800 rounded-md text-sm">
              <AlertCircle className="w-4 h-4" />
              <span>
                {toolType === 'ai-model' && '请先在字段配置中设置 AI 提示词模板'}
                {toolType === 'python' && '请先在字段配置中设置 Python 服务地址'}
              </span>
            </div>
          )}
        </div>
        
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button
            onClick={handleExecute}
            disabled={isExecuting || !isConfigValid()}
          >
            {isExecuting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                执行中...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 mr-2" />
                {mode === 'test' ? '测试执行' : '开始批量执行'}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
