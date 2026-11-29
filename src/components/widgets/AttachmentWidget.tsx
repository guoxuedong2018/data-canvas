'use client';

import { FilePreview } from '@/components/file-preview';
import { WidgetCard, WidgetContent, WidgetHeader, widgetIconCls } from '@/components/ui/WidgetPrimitives';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { type FileState, useFileUpload } from '@/hooks/useFileUpload';
import {
  type AttachmentItem,
  canPreviewFile,
  detectFileCategory,
  formatFileSize,
  getFileIcon,
  parseAttachmentValue,
  serializeAttachmentValue,
} from '@/lib/fileTypes';
import { cn } from '@/lib/utils';
import { ClipboardPaste, Download, Eye, EyeOff, Loader2, Paperclip, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// ============= Props =============

interface AttachmentWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  /** 是否支持多附件 */
  multiple?: boolean;
  /** 允许的文件类型 */
  accept?: string;
  /** 最大文件数量 */
  maxFiles?: number;
  /** 是否禁用（禁用时不可上传/删除） */
  disabled?: boolean;
  /** 项目 ID */
  projectId?: string;
}

// ============= Component =============

export function AttachmentWidget({
  fieldName,
  value,
  onChange,
  multiple = true,
  accept,
  maxFiles = 20,
  disabled = false,
  projectId,
}: AttachmentWidgetProps) {
  // 是否可上传 = 未禁用
  const canUpload = !disabled;
  // 解析已有附件
  const attachments = useMemo(() => parseAttachmentValue(value), [value]);

  // 并发 onSuccess 中需读到最新累积值，必须用 ref 承接（INC-164）
  // closure 捕获的 value 是触发上传时的旧值，多文件并发时各 callback 各自基于旧值累加，最后写入覆盖
  const valueRef = useRef<string>(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // 本地磁盘存储返回的 url 稳定可直接访问，无需签名/刷新
  const getDisplayUrl = useCallback((att: AttachmentItem): string => att.url, []);

  // 更新附件列表
  const updateAttachments = useCallback(
    (items: AttachmentItem[]) => {
      const serialized = serializeAttachmentValue(items, multiple);
      valueRef.current = serialized; // 立即同步 ref，承接下一次并发回调
      onChange(serialized);
    },
    [onChange, multiple],
  );

  // 上传成功回调：追加到附件列表
  const handleUploadSuccess = useCallback(
    (attachment: AttachmentItem) => {
      if (multiple) {
        const current = parseAttachmentValue(valueRef.current);
        updateAttachments([...current, attachment]);
      } else {
        updateAttachments([attachment]);
      }
    },
    [multiple, updateAttachments],
  );

  // 上传 Hook
  const {
    files: uploadingFiles,
    isDragging,
    isUploading,
    addFiles,
    removeFile,
    openFileDialog,
    getRootProps,
    getInputProps,
    inputRef,
  } = useFileUpload({
    accept,
    maxFiles: multiple ? maxFiles : 1,
    multiple,
    projectId,
    onSuccess: handleUploadSuccess,
  });

  // 粘贴反馈
  const [pasteMsg, setPasteMsg] = useState<string | null>(null);
  const showPasteMsg = useCallback((msg: string) => {
    setPasteMsg(msg);
    setTimeout(() => setPasteMsg(null), 3000);
  }, []);

  // 粘贴事件注册
  useEffect(() => {
    if (!canUpload) return;
    const handler = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        addFiles(files);
        showPasteMsg(`已从粘贴板添加 ${files.length} 个文件`);
        e.preventDefault();
      } else {
        showPasteMsg('粘贴板中没有可上传的文件');
      }
    };
    document.addEventListener('paste', handler);
    return () => document.removeEventListener('paste', handler);
  }, [canUpload, addFiles, showPasteMsg]);

  // 删除已上传附件
  const handleRemoveAttachment = useCallback(
    (index: number) => {
      const updated = attachments.filter((_, i) => i !== index);
      updateAttachments(updated);
    },
    [attachments, updateAttachments],
  );

  // 下载文件
  const handleDownload = useCallback(
    (attachment: AttachmentItem) => {
      const url = getDisplayUrl(attachment);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    },
    [getDisplayUrl],
  );

  // 正在上传中的文件（排除已完成的）
  const pendingFiles = uploadingFiles.filter((f) => f.status === 'uploading' || f.status === 'pending');

  const isEmpty = attachments.length === 0 && pendingFiles.length === 0;
  const inputProps = getInputProps();

  return (
    <WidgetCard>
      <WidgetHeader
        fieldName={fieldName}
        icon={<Paperclip className={widgetIconCls} />}
        extra={
          attachments.length > 0 ? (
            <span className="text-xs text-gray-400 flex-shrink-0">{attachments.length} 个文件</span>
          ) : undefined
        }
      />
      <WidgetContent className="flex flex-col gap-2 overflow-hidden">
        {/* 隐藏的 file input */}
        <input ref={inputRef} {...inputProps} />

        {/* 拖放区附件列表 */}
        <div
          {...(canUpload ? getRootProps() : {})}
          className={cn(
            'flex-1 rounded-lg border min-h-[120px] relative transition-colors',
            isDragging ? 'border-blue-400 border-2 bg-blue-50/50' : 'border-gray-200 bg-gray-50/50',
            canUpload && 'cursor-default',
          )}
        >
          {/* 拖拽遮罩 */}
          {isDragging && (
            <div className="absolute inset-0 bg-blue-50/90 flex items-center justify-center z-10 rounded-lg">
              <div className="flex flex-col items-center gap-2 text-blue-600">
                <Upload className="w-8 h-8" />
                <span className="text-sm font-medium">释放以上传文件</span>
              </div>
            </div>
          )}

          {/* 上传中遮罩 */}
          {isUploading && (
            <div className="absolute top-2 right-2 z-10">
              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            </div>
          )}

          {isEmpty ? (
            // 空状态
            <div className="h-full flex items-center justify-center p-6">
              <div className="flex flex-col items-center gap-3 text-gray-400">
                {canUpload ? (
                  <>
                    <Upload className="w-10 h-10" />
                    <div className="text-center">
                      <p className="text-sm">拖拽文件到此处，或点击下方按钮上传</p>
                      <p className="text-xs mt-1 flex items-center gap-1 justify-center">
                        <ClipboardPaste className="w-3 h-3" /> 支持 Ctrl+V 粘贴
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <Paperclip className="w-10 h-10" />
                    <p className="text-sm">暂无附件</p>
                  </>
                )}
              </div>
            </div>
          ) : (
            // 附件列表
            <ScrollArea className="h-full [&_[data-radix-scroll-area-viewport]>div]:!block">
              <div className="p-3 space-y-2">
                {/* 已上传的附件 */}
                {attachments.map((att, index) => (
                  <AttachmentItemCard
                    key={(att.key || att.url) + index}
                    attachment={att}
                    displayUrl={getDisplayUrl(att)}
                    index={index}
                    allowUpload={canUpload}
                    onRemove={() => handleRemoveAttachment(index)}
                    onDownload={() => handleDownload(att)}
                  />
                ))}

                {/* 上传中的文件 */}
                {pendingFiles.map((file) => (
                  <UploadingItemCard key={file.id} file={file} onRemove={() => removeFile(file.id)} />
                ))}
              </div>
            </ScrollArea>
          )}
        </div>

        {/* 操作按钮 */}
        {canUpload && (
          <div className="flex flex-col gap-1.5 flex-shrink-0">
            {/* 粘贴反馈 */}
            {pasteMsg && (
              <div className="text-xs text-center py-1 px-2 rounded bg-blue-50 text-blue-600 animate-in fade-in duration-200">
                {pasteMsg}
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 h-8"
                onClick={openFileDialog}
                disabled={isUploading}
              >
                <Upload className="w-3 h-3 mr-1.5" />
                选择文件
              </Button>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 px-2"
                      disabled={isUploading}
                      onClick={async () => {
                        try {
                          const items = await navigator.clipboard.read();
                          const pastedFiles: File[] = [];
                          for (const item of items) {
                            for (const type of item.types) {
                              if (type.startsWith('image/') || type.startsWith('video/') || type.startsWith('audio/')) {
                                const blob = await item.getType(type);
                                pastedFiles.push(
                                  new File([blob], `paste_${Date.now()}.${type.split('/')[1]}`, { type }),
                                );
                              }
                            }
                          }
                          if (pastedFiles.length > 0) {
                            addFiles(pastedFiles);
                            showPasteMsg(`已从粘贴板添加 ${pastedFiles.length} 个文件`);
                          } else {
                            showPasteMsg('粘贴板中没有可上传的文件');
                          }
                        } catch {
                          showPasteMsg('无法访问粘贴板，请使用 Ctrl+V');
                        }
                      }}
                    >
                      <ClipboardPaste className="w-3 h-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>从粘贴板粘贴（Ctrl+V）</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>
        )}
      </WidgetContent>
    </WidgetCard>
  );
}

// ============= 子组件：已上传附件卡片 =============

function AttachmentItemCard({
  attachment,
  displayUrl,
  index,
  allowUpload,
  onRemove,
  onDownload,
}: {
  attachment: AttachmentItem;
  displayUrl: string;
  index: number;
  allowUpload: boolean;
  onRemove: () => void;
  onDownload: () => void;
}) {
  const category = detectFileCategory(attachment.type || attachment.name);
  const isImage = category === 'image';
  const previewable = canPreviewFile(attachment.type || attachment.name);
  // 所有可预览类型（图片/视频/音频/PDF）默认展开
  const [expanded, setExpanded] = useState(previewable);
  const Icon = getFileIcon(attachment.type || attachment.name);

  return (
    <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
      {/* 文件信息行（置顶） */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-[10px] text-gray-300 font-mono w-4 text-center flex-shrink-0">{index + 1}</span>
        <Icon className="w-4 h-4 text-gray-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm truncate" title={attachment.name}>
            {attachment.name}
          </p>
          <p className="text-xs text-gray-400">
            {formatFileSize(attachment.size)}
            {attachment.uploadedAt && <> &middot; {new Date(attachment.uploadedAt).toLocaleDateString()}</>}
          </p>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {previewable && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setExpanded(!expanded)}
              title={expanded ? '收起预览' : '展开预览'}
            >
              {expanded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onDownload} title="下载">
            <Download className="w-3.5 h-3.5" />
          </Button>
          {allowUpload && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-red-500 hover:text-red-600 hover:bg-red-50"
              onClick={onRemove}
              title="删除"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* 可预览资源：自适应卡片宽度 */}
      {expanded && previewable && (
        <div className={cn('w-full border-t border-gray-100', isImage && 'relative group cursor-pointer bg-gray-50')}>
          <FilePreview
            url={displayUrl}
            name={attachment.name}
            type={attachment.type}
            className="w-full"
            zoomable={isImage}
          />
        </div>
      )}
    </div>
  );
}

// ============= 子组件：上传中文件卡片 =============

function UploadingItemCard({
  file,
  onRemove,
}: {
  file: FileState;
  onRemove: () => void;
}) {
  const Icon = getFileIcon(file.type || file.name);

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-2">
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 text-blue-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm truncate">{file.name}</p>
          <div className="flex items-center gap-2 mt-1">
            {file.status === 'uploading' && (
              <>
                <Progress value={file.progress} className="flex-1 h-1.5" />
                <span className="text-xs text-blue-600 w-8 text-right">{file.progress}%</span>
              </>
            )}
            {file.status === 'error' && <span className="text-xs text-red-500">{file.error || '上传失败'}</span>}
            {file.status === 'pending' && <span className="text-xs text-gray-400">等待上传...</span>}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`移除 ${file.name}`}
          className="h-6 w-6 flex-shrink-0"
          onClick={onRemove}
        >
          <X className="w-3 h-3" />
        </Button>
      </div>
    </div>
  );
}
