/**
 * useFileUpload - 通用文件上传 Hook
 * 管理文件选择、拖放、粘贴、上传进度、状态
 *
 * 上传通过 /api/upload（存储抽象层，默认本地磁盘驱动），不依赖任何云厂商 SDK。
 */

'use client';

import { type AttachmentItem, FILE_CATEGORIES, type FileCategory, detectFileCategory } from '@/lib/fileTypes';
import { type UploadResult, uploadFile } from '@/lib/uploadClient';
import { useCallback, useEffect, useRef, useState } from 'react';

// ============= 类型定义 =============

export interface FileState {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  category: FileCategory;
  preview?: string; // blob URL（仅图片/视频）
  status: 'pending' | 'uploading' | 'success' | 'error';
  progress: number; // 0-100
  url?: string; // 上传后的远程 URL
  error?: string;
}

export interface UseFileUploadOptions {
  /** 允许的文件类型，如 'image/*,application/pdf,.mp4' */
  accept?: string;
  /** 最大文件数量 */
  maxFiles?: number;
  /** 最大文件大小 (bytes)，默认按文件类型自动判断 */
  maxSize?: number;
  /** 是否支持多文件 */
  multiple?: boolean;
  /** 项目 ID，用于存储路径分区 */
  projectId?: string;
  /** 单个文件上传成功回调 */
  onSuccess?: (attachment: AttachmentItem) => void;
  /** 单个文件上传失败回调 */
  onError?: (file: File, error: string) => void;
}

// ============= Hook =============

export function useFileUpload(options: UseFileUploadOptions = {}) {
  const { accept, maxFiles = 20, maxSize, multiple = true, projectId, onSuccess, onError } = options;

  const [files, setFiles] = useState<FileState[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  // 是否有文件正在上传
  const isUploading = files.some((f) => f.status === 'uploading');

  // 清理 blob URLs
  useEffect(() => {
    return () => {
      files.forEach((f) => {
        if (f.preview) URL.revokeObjectURL(f.preview);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 生成唯一 ID
  const genId = () => `f_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  /**
   * 验证单个文件
   */
  const validateFile = useCallback(
    (file: File): string | null => {
      const category = detectFileCategory(file);
      const config = FILE_CATEGORIES[category];

      // 大小校验
      const limit = maxSize || config.maxSize;
      if (file.size > limit) {
        const limitMB = Math.round(limit / 1024 / 1024);
        return `文件大小超过 ${limitMB}MB 限制`;
      }

      // accept 校验
      if (accept) {
        const accepted = matchAccept(file, accept);
        if (!accepted) return '不支持的文件类型';
      }

      return null;
    },
    [accept, maxSize],
  );

  /**
   * 上传单个文件
   */
  const uploadSingleFile = useCallback(
    async (fileState: FileState) => {
      setFiles((prev) =>
        prev.map((f) => (f.id === fileState.id ? { ...f, status: 'uploading' as const, progress: 0 } : f)),
      );

      try {
        const result: UploadResult = await uploadFile(fileState.file, {
          projectId,
          onProgress: (percent) => {
            setFiles((prev) => prev.map((f) => (f.id === fileState.id ? { ...f, progress: percent } : f)));
          },
        });

        if (result.success && result.url) {
          setFiles((prev) =>
            prev.map((f) =>
              f.id === fileState.id ? { ...f, status: 'success' as const, progress: 100, url: result.url } : f,
            ),
          );

          const attachment: AttachmentItem = {
            url: result.url,
            key: result.key,
            name: fileState.name,
            size: fileState.size,
            type: fileState.type,
            uploadedAt: new Date().toISOString(),
          };
          onSuccess?.(attachment);
        } else {
          const errorMsg = result.error || '上传失败';
          setFiles((prev) =>
            prev.map((f) => (f.id === fileState.id ? { ...f, status: 'error' as const, error: errorMsg } : f)),
          );
          onError?.(fileState.file, errorMsg);
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : '上传失败';
        setFiles((prev) =>
          prev.map((f) => (f.id === fileState.id ? { ...f, status: 'error' as const, error: errorMsg } : f)),
        );
        onError?.(fileState.file, errorMsg);
      }
    },
    [projectId, onSuccess, onError],
  );

  /**
   * 添加文件并开始上传
   */
  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      // 数量限制
      const currentCount = files.filter((f) => f.status !== 'error').length;
      const available = Math.max(0, maxFiles - currentCount);
      const toAdd = multiple ? incoming.slice(0, available) : [incoming[0]];

      const newStates: FileState[] = [];

      for (const file of toAdd) {
        const error = validateFile(file);
        if (error) {
          onError?.(file, error);
          continue;
        }

        const category = detectFileCategory(file);
        const preview = category === 'image' || category === 'video' ? URL.createObjectURL(file) : undefined;

        const state: FileState = {
          id: genId(),
          file,
          name: file.name,
          size: file.size,
          type: file.type,
          category,
          preview,
          status: 'pending',
          progress: 0,
        };

        newStates.push(state);
      }

      if (newStates.length === 0) return;

      // 单文件模式：替换
      if (!multiple) {
        // 清理旧 preview
        files.forEach((f) => {
          if (f.preview) URL.revokeObjectURL(f.preview);
        });
        setFiles(newStates);
      } else {
        setFiles((prev) => [...prev, ...newStates]);
      }

      // 逐个上传
      newStates.forEach((s) => uploadSingleFile(s));
    },
    [files, multiple, maxFiles, validateFile, uploadSingleFile, onError],
  );

  /**
   * 移除文件
   */
  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  /**
   * 清空所有文件
   */
  const clearFiles = useCallback(() => {
    files.forEach((f) => {
      if (f.preview) URL.revokeObjectURL(f.preview);
    });
    setFiles([]);
  }, [files]);

  // ============= 拖放 =============

  const getRootProps = useCallback(
    (): React.HTMLAttributes<HTMLDivElement> => ({
      onDragEnter: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current++;
        if (e.dataTransfer.items.length > 0) {
          setIsDragging(true);
        }
      },
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
      },
      onDragLeave: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current--;
        if (dragCounterRef.current === 0) {
          setIsDragging(false);
        }
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounterRef.current = 0;
        setIsDragging(false);
        if (e.dataTransfer.files.length > 0) {
          addFiles(e.dataTransfer.files);
        }
      },
    }),
    [addFiles],
  );

  const getInputProps = useCallback(
    (): React.InputHTMLAttributes<HTMLInputElement> => ({
      type: 'file',
      accept: accept || undefined,
      multiple,
      className: 'hidden',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
          addFiles(e.target.files);
        }
        e.target.value = '';
      },
    }),
    [accept, multiple, addFiles],
  );

  /**
   * 打开文件选择对话框
   */
  const openFileDialog = useCallback(() => {
    inputRef.current?.click();
  }, []);

  /**
   * 处理粘贴事件（返回 handler，由调用方注册）
   */
  const handlePaste = useCallback(
    (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const pastedFiles: File[] = [];
      for (const item of items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        addFiles(pastedFiles);
      }
    },
    [addFiles],
  );

  return {
    files,
    isDragging,
    isUploading,

    addFiles,
    removeFile,
    clearFiles,
    openFileDialog,
    handlePaste,

    getRootProps,
    getInputProps,
    inputRef,
  };
}

// ============= 内部工具 =============

/** 检查文件是否匹配 accept 字符串 */
function matchAccept(file: File, accept: string): boolean {
  const tokens = accept.split(',').map((t) => t.trim().toLowerCase());
  const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');

  return tokens.some((token) => {
    if (token.startsWith('.')) {
      return ext === token;
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1);
      return file.type.toLowerCase().startsWith(prefix);
    }
    return file.type.toLowerCase() === token;
  });
}
