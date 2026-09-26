/**
 * 按钮单元格渲染器（type='button'）
 *
 * 触发工作流单行执行。状态由 cell 值驱动（idle/queued/running/success/failed），
 * 经后端 SSE cells-batch-updated 推送 —— 点击后立即入队，无需本地乐观态。
 */
'use client';

import { workflowApi } from '@/lib/api';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import type { ButtonCellStatus, DataRow, FieldDefinition } from '@/types';
import { AlertCircle, Check, Loader2, Play, X } from 'lucide-react';
import { useState } from 'react';
import type { RenderCellProps } from 'react-data-grid';

interface ButtonCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
}

const STATUS_STYLE: Record<ButtonCellStatus, string> = {
  idle: 'border-gray-300 text-gray-700 hover:bg-gray-50',
  queued: 'border-slate-300 text-slate-500 bg-slate-50 cursor-default',
  running: 'border-blue-300 text-blue-600 bg-blue-50 cursor-default',
  success: 'border-green-300 text-green-700 hover:bg-green-50',
  failed: 'border-red-300 text-red-600 hover:bg-red-50',
};

function parseStatus(value: unknown): ButtonCellStatus {
  if (value === 'queued' || value === 'running' || value === 'success' || value === 'failed') {
    return value;
  }
  return 'idle';
}

export function ButtonCell({ row, column, field }: ButtonCellProps) {
  const currentProject = useAppStore((s) => s.currentProject);
  // 派生布尔值订阅：成员被降为 viewer 时触发 re-render，禁用按钮（后端也会 403 兜底）
  const viewerDisabled = useAppStore((s) => s.isViewer());
  const [busy, setBusy] = useState(false);

  const status = parseStatus(row[column.key]);
  const buttonConfig = field.config?.buttonConfig;
  const label = buttonConfig?.buttonLabel || '运行';

  const projectId = currentProject?.id;
  const workflowId = buttonConfig?.workflowId;
  const configured = Boolean(projectId && workflowId);

  const isActive = status === 'queued' || status === 'running';
  const clickable = configured && !isActive && !busy && !viewerDisabled;

  const handleRun = async (e: React.MouseEvent) => {
    e.stopPropagation(); // 阻止冒泡到行点击（选中/进入 Canvas）
    if (!clickable || !projectId || !workflowId) return;
    setBusy(true);
    try {
      await workflowApi.executeRow(projectId, workflowId, String(row.id), field.id);
      // 状态由 SSE cells-batch-updated 推送（queued → running → success/failed）
    } catch (err) {
      const msg = err instanceof Error ? err.message : '触发失败';
      // 409: 已有 queued/running job，属正常重复点击，不报错
      if (!msg.includes('already queued or running') && !msg.includes('Concurrent')) {
        notify.error(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!projectId || !workflowId) return;
    try {
      await workflowApi.cancelJob(projectId, workflowId, String(row.id), field.id);
    } catch {
      /* 已被领取无法取消 → 忽略，worker 跑完会更新状态 */
    }
  };

  if (!configured) {
    return (
      <div className="flex items-center h-full px-2">
        <span className="inline-flex items-center gap-1 text-xs text-gray-400">
          <AlertCircle className="w-3 h-3" /> 未配置工作流
        </span>
      </div>
    );
  }

  const icon =
    status === 'running' ? (
      <Loader2 className="w-3 h-3 animate-spin" />
    ) : status === 'queued' ? (
      <Loader2 className="w-3 h-3" />
    ) : status === 'success' ? (
      <Check className="w-3 h-3" />
    ) : status === 'failed' ? (
      <X className="w-3 h-3" />
    ) : (
      <Play className="w-3 h-3" />
    );

  const text =
    status === 'queued'
      ? '排队中'
      : status === 'running'
        ? '执行中'
        : status === 'success'
          ? '完成'
          : status === 'failed'
            ? '失败'
            : label;

  return (
    <div className="flex items-center h-full px-2 gap-1">
      <button
        type="button"
        disabled={!clickable}
        onClick={handleRun}
        className={`inline-flex items-center gap-1 px-2 h-6 rounded border text-xs transition-colors disabled:opacity-100 ${viewerDisabled ? 'opacity-40 cursor-not-allowed' : ''} ${STATUS_STYLE[status]}`}
        title={
          viewerDisabled
            ? '只读角色无法执行操作'
            : status === 'failed'
              ? '点击重试'
              : status === 'success'
                ? '点击重新运行'
                : text
        }
      >
        {icon}
        {text}
      </button>
      {status === 'queued' && (
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex items-center justify-center w-5 h-5 rounded text-slate-400 hover:text-red-500 hover:bg-red-50"
          title="取消排队"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
