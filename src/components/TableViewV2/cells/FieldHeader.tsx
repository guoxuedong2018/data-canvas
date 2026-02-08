/**
 * 字段列头组件
 * 
 * 显示字段名 + 配置入口（齿轮图标）+ Popover 配置面板
 * 支持 AI 工具字段显示批量执行按钮和执行进度
 */

import { useState, useCallback } from 'react';
import { Settings2, Sparkles, Code } from 'lucide-react';
import type { RenderHeaderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition } from '@/types';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { FieldConfigPanel } from '@/components/FieldConfigPanel';
import { FieldTypeIcon } from '@/components/FieldTypeIcon';
import { useAppStore } from '@/lib/store';
import { generateUniqueFieldName } from '@/lib/utils';
import { notify } from '@/lib/notify';

// 进度圆环组件
function ProgressRing({ progress, size = 20 }: { progress: number; size?: number }) {
  const strokeWidth = 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;
  
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {/* 背景圆环 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-purple-200"
        />
        {/* 进度圆环 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-purple-500 transition-all duration-300"
        />
      </svg>
      <span className="absolute text-[8px] font-medium text-purple-600">
        {Math.round(progress)}
      </span>
    </div>
  );
}

interface FieldHeaderProps extends RenderHeaderCellProps<DataRow> {
  field: FieldDefinition;
  onOpenConfig?: (fieldId: string) => void;
  /** AI/Python 工具批量执行回调 */
  onBatchExecute?: (fieldId: string) => void;
}

export function FieldHeader({ column, field, onOpenConfig, onBatchExecute }: FieldHeaderProps) {
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const addField = useAppStore(state => state.addField);
  const currentProject = useAppStore(state => state.currentProject);
  const fieldExecutionProgress = useAppStore(state => state.fieldExecutionProgress);
  
  // 判断是否为 AI 工具字段
  const isAiTool = field.config?.tool === 'ai-model';
  const isPythonTool = field.config?.tool === 'python';
  const isToolField = isAiTool || isPythonTool;
  
  // 获取当前字段的执行进度
  const executionProgress = fieldExecutionProgress[field.id] || null;
  
  const handleDuplicateField = useCallback(() => {
    if (!currentProject) return;
    const fieldToDuplicate = currentProject.fields.find(f => f.id === field.id);
    if (fieldToDuplicate) {
      // 检查字段名是否重复，生成唯一名称
      const existingNames = currentProject.fields.map(f => f.name);
      const baseName = `${fieldToDuplicate.name} (Copy)`;
      const uniqueName = generateUniqueFieldName(baseName, existingNames);
      
      const newField = {
        ...fieldToDuplicate,
        id: `field-${Date.now()}`,
        name: uniqueName,
      };
      addField(newField);
      
      if (uniqueName !== baseName) {
        notify.info(`已自动重命名为 "${uniqueName}"`);
      }
    }
    setIsConfigOpen(false);
  }, [currentProject, field.id, addField]);
  
  const handleBatchExecute = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onBatchExecute?.(field.id);
  }, [field.id, onBatchExecute]);

  return (
    <div className="flex items-center justify-between w-full h-full px-2 group">
      <div className="flex items-center gap-1.5 truncate flex-1 min-w-0">
        <FieldTypeIcon type={field.type} size="sm" className="flex-shrink-0" />
        <span className="truncate text-sm font-medium">
          {column.name}
        </span>
      </div>
      
      <div className="flex items-center gap-0.5 flex-shrink-0">
        {/* AI/Python 工具：显示进度或执行按钮（常驻显示） */}
        {isToolField && onBatchExecute && (
          executionProgress ? (
            // 执行中：显示进度圆环
            <Tooltip>
              <TooltipTrigger asChild>
                <div 
                  className="flex items-center gap-1 flex-shrink-0 cursor-pointer px-1" 
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[10px] text-purple-600 whitespace-nowrap">处理中</span>
                  <ProgressRing 
                    progress={executionProgress.total > 0 
                      ? (executionProgress.current / executionProgress.total) * 100 
                      : 0
                    } 
                    size={22}
                  />
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>执行中: {executionProgress.current}/{executionProgress.total}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            // 未执行：常驻显示工具图标
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-purple-500 hover:text-purple-600 hover:bg-purple-50"
                  onClick={handleBatchExecute}
                >
                  {isAiTool ? (
                    <Sparkles className="w-3 h-3" />
                  ) : (
                    <Code className="w-3 h-3" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {isAiTool ? '批量执行 AI' : '批量执行 Python'}
              </TooltipContent>
            </Tooltip>
          )
        )}
        
        {/* 配置按钮 */}
        <Popover open={isConfigOpen} onOpenChange={setIsConfigOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={(e) => e.stopPropagation()}
              title="配置字段"
            >
              <Settings2 className="w-3 h-3" />
            </Button>
          </PopoverTrigger>
          <PopoverContent 
            className="w-96 p-0 h-[70vh] max-h-[600px]" 
            align="end" 
            sideOffset={5}
            onOpenAutoFocus={(e) => {
              // 阻止自动聚焦到第一个可聚焦元素，避免触发 focus 问题
              e.preventDefault();
            }}
            onFocusOutside={(e) => {
              // 阻止 focus 移出时关闭 Popover
              e.preventDefault();
            }}
            onInteractOutside={(e) => {
              // 阻止全屏编辑器弹窗触发关闭
              const target = e.target as HTMLElement;
              if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                e.preventDefault();
              }
            }}
            onPointerDownOutside={(e) => {
              // 阻止全屏编辑器弹窗触发关闭
              const target = e.target as HTMLElement;
              if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                e.preventDefault();
              }
            }}
          >
            <FieldConfigPanel
              fieldId={field.id}
              onClose={() => setIsConfigOpen(false)}
              onDuplicate={handleDuplicateField}
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
