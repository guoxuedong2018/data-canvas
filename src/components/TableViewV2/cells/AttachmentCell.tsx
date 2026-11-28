/**
 * 附件单元格渲染器
 *
 * 构建模式下的表格单元格，显示附件摘要，点击弹出浮窗进行上传/管理。
 * 参考 SelectCell 的 Popover 模式，不走 editor 机制。
 */

'use client';

import { FilePreview } from '@/components/file-preview';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { type FileState, useFileUpload } from '@/hooks/useFileUpload';
import {
  type AttachmentItem,
  canPreviewFile,
  formatFileSize,
  getFileIcon,
  parseAttachmentValue,
  serializeAttachmentValue,
} from '@/lib/fileTypes';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { DataRow, FieldDefinition } from '@/types';
import { Download, Paperclip, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RenderCellProps } from 'react-data-grid';

interface AttachmentCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
  onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
}

export function AttachmentCell({ row, column, field, onCellUpdate }: AttachmentCellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const value = row[column.key];
  const rowId = row.id;
  const fieldId = field.id;

  // 当前项目（用于存储路径分区）
  const currentProject = useAppStore((state) => state.currentProject);

  // 锁定状态 - 被他人锁定或无编辑权限时禁止编辑
  // 订阅 cellLocks 确保锁定状态变化时重新计算
  const cellLocks = useAppStore((state) => state.cellLocks);
  const canEditCell = useAppStore((state) => state.canEditCell);
  const canEdit = useMemo(
    () => canEditCell(rowId, fieldId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cellLocks, rowId, fieldId, canEditCell],
  );

  // 解析附件列表
  const attachments = useMemo(() => parseAttachmentValue(String(value || '')), [value]);

  // 并发上传成功回调闭包内取最新值，必须用 ref 承接，否则
  // 多个 onSuccess 各自基于初始 props 累加，最后写入覆盖前面（INC-164）
  const valueRef = useRef<unknown>(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // 更新附件
  const handleUpdate = useCallback(
    (items: AttachmentItem[]) => {
      const serialized = serializeAttachmentValue(items, true);
      valueRef.current = serialized;
      onCellUpdate?.(rowId, fieldId, serialized);
    },
    [rowId, fieldId, onCellUpdate],
  );

  // 上传成功
  const handleUploadSuccess = useCallback(
    (item: AttachmentItem) => {
      const current = parseAttachmentValue(String(valueRef.current || ''));
      handleUpdate([...current, item]);
    },
    [handleUpdate],
  );

  // 删除附件
  const handleRemove = useCallback(
    (index: number) => {
      const current = parseAttachmentValue(String(valueRef.current || ''));
      handleUpdate(current.filter((_, i) => i !== index));
    },
    [handleUpdate],
  );

  // 摘要显示
  const summary =
    attachments.length === 0 ? null : attachments.length === 1 ? attachments[0].name : `${attachments.length} 个文件`;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <div
          className={cn(
            'flex items-center h-full px-2 gap-1.5 cursor-pointer hover:bg-gray-50 overflow-hidden',
            isOpen && 'bg-blue-50',
          )}
        >
          <Paperclip className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          {summary ? (
            <span className="truncate text-sm text-gray-600">{summary}</span>
          ) : (
            <span className="text-sm text-gray-300">-</span>
          )}
        </div>
      </PopoverTrigger>

      <PopoverContent
        className="w-[360px] p-0"
        align="start"
        side="bottom"
        sideOffset={2}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <AttachmentPopover
          attachments={attachments}
          canEdit={canEdit}
          projectId={currentProject?.id}
          onUploadSuccess={handleUploadSuccess}
          onRemove={handleRemove}
          onDownload={(att, url) => {
            const a = document.createElement('a');
            a.href = url;
            a.download = att.name;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.click();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

// ============= 弹窗内容 =============

function AttachmentPopover({
  attachments,
  canEdit,
  projectId,
  onUploadSuccess,
  onRemove,
  onDownload,
}: {
  attachments: AttachmentItem[];
  canEdit: boolean;
  projectId?: string;
  onUploadSuccess: (item: AttachmentItem) => void;
  onRemove: (index: number) => void;
  onDownload: (att: AttachmentItem, url: string) => void;
}) {
  // 本地磁盘存储返回的 url 稳定可直接访问，无需签名/刷新
  const getUrl = useCallback((att: AttachmentItem) => att.url, []);

  const {
    files: uploadingFiles,
    isDragging,
    isUploading,
    removeFile,
    openFileDialog,
    handlePaste,
    getRootProps,
    getInputProps,
    inputRef,
  } = useFileUpload({
    multiple: true,
    maxFiles: 20,
    projectId,
    onSuccess: onUploadSuccess,
  });

  const pendingFiles = uploadingFiles.filter((f) => f.status === 'uploading' || f.status === 'pending');
  const inputProps = getInputProps();

  // 弹窗挂载期间注册全局 paste 监听，让 Cmd+V 粘贴图片/文件直接上传
  useEffect(() => {
    if (!canEdit) return;
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [canEdit, handlePaste]);

  return (
    <div className="flex flex-col" data-prevent-table-hotkeys="true">
      {/* 附件列表 */}
      {(attachments.length > 0 || pendingFiles.length > 0) && (
        <div className="max-h-[320px] overflow-y-auto">
          <div className="p-2 space-y-1.5">
            {attachments.map((att, index) => {
              const Icon = getFileIcon(att.type || att.name);
              const previewable = canPreviewFile(att.type || att.name);
              return (
                <MiniAttachmentCard
                  key={(att.key || att.url) + index}
                  attachment={att}
                  displayUrl={getUrl(att)}
                  Icon={Icon}
                  previewable={previewable}
                  canEdit={canEdit}
                  onRemove={() => onRemove(index)}
                  onDownload={() => onDownload(att, getUrl(att))}
                />
              );
            })}
            {pendingFiles.map((file) => (
              <MiniUploadingCard key={file.id} file={file} onRemove={() => removeFile(file.id)} />
            ))}
          </div>
        </div>
      )}

      {/* 上传区 */}
      {canEdit && (
        <div className="border-t border-gray-100 p-2">
          <input ref={inputRef} {...inputProps} />
          <div
            {...getRootProps()}
            className={cn(
              'flex items-center gap-3 rounded-md border border-dashed p-3 transition-colors cursor-pointer',
              isDragging ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50',
            )}
          >
            <div className="flex-1 flex items-center gap-2 text-gray-400">
              <Upload className="w-4 h-4" />
              <span className="text-xs">粘贴/拖拽至此上传</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                openFileDialog();
              }}
              disabled={isUploading}
            >
              <Upload className="w-3 h-3 mr-1" />
              选择本地文件
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============= 迷你附件卡片 =============

function MiniAttachmentCard({
  attachment,
  displayUrl,
  Icon,
  previewable,
  canEdit,
  onRemove,
  onDownload,
}: {
  attachment: AttachmentItem;
  displayUrl: string;
  Icon: React.ComponentType<{ className?: string }>;
  previewable: boolean;
  canEdit: boolean;
  onRemove: () => void;
  onDownload: () => void;
}) {
  const [showPreview, setShowPreview] = useState(false);

  return (
    <div className="rounded-md border border-gray-200 bg-white overflow-hidden">
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        {/* 缩略图 / 图标 */}
        {previewable && attachment.type?.startsWith('image/') ? (
          <img
            src={displayUrl}
            alt={attachment.name}
            className="w-8 h-8 rounded object-cover shrink-0 cursor-pointer"
            onClick={() => setShowPreview(!showPreview)}
          />
        ) : (
          <Icon className="w-4 h-4 text-gray-400 shrink-0" />
        )}

        {/* 文件信息 */}
        <div className="flex-1 min-w-0">
          <p className="text-xs truncate" title={attachment.name}>
            {attachment.name}
          </p>
          {attachment.size > 0 && <p className="text-[10px] text-gray-400">{formatFileSize(attachment.size)}</p>}
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
            onClick={onDownload}
            title="下载"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          {canEdit && (
            <button
              className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500"
              onClick={onRemove}
              title="删除"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 展开预览 */}
      {showPreview && previewable && (
        <div className="border-t border-gray-100 p-1.5">
          <FilePreview
            url={displayUrl}
            name={attachment.name}
            type={attachment.type}
            className="rounded"
            zoomable={false}
          />
        </div>
      )}
    </div>
  );
}

// ============= 迷你上传中卡片 =============

function MiniUploadingCard({ file, onRemove }: { file: FileState; onRemove: () => void }) {
  const Icon = getFileIcon(file.type || file.name);
  return (
    <div className="rounded-md border border-blue-200 bg-blue-50/50 px-2.5 py-1.5">
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 text-blue-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-xs truncate">{file.name}</p>
          {file.status === 'uploading' && (
            <div className="flex items-center gap-1.5 mt-0.5">
              <Progress value={file.progress} className="flex-1 h-1" />
              <span className="text-[10px] text-blue-600 w-6 text-right">{file.progress}%</span>
            </div>
          )}
          {file.status === 'error' && <p className="text-[10px] text-red-500 mt-0.5">{file.error}</p>}
        </div>
        <button
          type="button"
          aria-label={`移除 ${file.name}`}
          className="p-0.5 rounded hover:bg-blue-100 text-blue-400"
          onClick={onRemove}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
