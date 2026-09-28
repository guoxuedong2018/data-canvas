'use client';

import { type FileCategory, detectFileCategory } from '@/lib/fileTypes';
import { useMemo, useState } from 'react';
import { AudioPreview } from './AudioPreview';
import { FileIconPreview } from './FileIconPreview';
import { ImagePreview } from './ImagePreview';
import { PDFPreview } from './PDFPreview';
import { VideoPreview } from './VideoPreview';

export interface FilePreviewProps {
  /** 文件 URL（远程或 blob） */
  url: string;
  /** 文件名（用于图标显示和类型推断） */
  name?: string;
  /** MIME 类型（优先用于类型检测） */
  type?: string;
  className?: string;
  /** 图片：支持点击放大 */
  zoomable?: boolean;
  /** 视频/音频：显示播放控件 */
  showControls?: boolean;
  /** 渲染失败回调 */
  onError?: () => void;
}

/**
 * 通用文件预览组件
 * 根据文件类型自动分发到对应预览器
 */
export function FilePreview({
  url,
  name,
  type,
  className,
  zoomable = true,
  showControls = true,
  onError,
}: FilePreviewProps) {
  const [hasError, setHasError] = useState(false);

  const category: FileCategory = useMemo(() => {
    if (type) {
      // 用 MIME 模拟一个 File 来检测
      if (type.startsWith('image/')) return 'image';
      if (type.startsWith('video/')) return 'video';
      if (type.startsWith('audio/')) return 'audio';
      if (type === 'application/pdf') return 'pdf';
    }
    // 兜底用 URL/filename
    return detectFileCategory(name || url);
  }, [url, name, type]);

  const handleError = () => {
    setHasError(true);
    onError?.();
  };

  if (hasError) {
    return <FileIconPreview name={name || url} className={className} error />;
  }

  switch (category) {
    case 'image':
      return <ImagePreview url={url} className={className} zoomable={zoomable} onError={handleError} />;
    case 'video':
      return <VideoPreview url={url} className={className} showControls={showControls} onError={handleError} />;
    case 'audio':
      return (
        <AudioPreview url={url} name={name} className={className} showControls={showControls} onError={handleError} />
      );
    case 'pdf':
      return <PDFPreview url={url} className={className} onError={handleError} />;
    default:
      return <FileIconPreview name={name || url} className={className} />;
  }
}
