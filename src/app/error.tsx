'use client';

/**
 * Next.js 错误边界组件
 * 捕获客户端渲染错误，提供友好的错误界面
 * 关键：不泄露敏感的错误堆栈信息
 */

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function Error({ error, reset }: ErrorProps) {
  useEffect(() => {
    // 安全地记录错误（仅在开发环境打印详情）
    if (process.env.NODE_ENV === 'development') {
      console.error('[Error Boundary]', error);
    } else {
      // 生产环境只记录基本信息和 digest
      console.error('[Error]', error.digest || 'Unknown error');
      // 可以在这里发送到错误监控服务（如 Sentry）
      // sendToErrorTracking({ digest: error.digest, timestamp: Date.now() });
    }
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="max-w-md w-full p-8 text-center space-y-6">
        <div className="flex justify-center">
          <div className="rounded-full bg-destructive/10 p-4">
            <AlertCircle className="h-12 w-12 text-destructive" />
          </div>
        </div>
        
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-foreground">
            页面出错了
          </h1>
          <p className="text-muted-foreground">
            抱歉，页面加载时遇到了问题。请尝试刷新页面或返回首页。
          </p>
          {/* 仅在开发环境显示错误详情 */}
          {process.env.NODE_ENV === 'development' && (
            <details className="mt-4 text-left">
              <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                开发者信息
              </summary>
              <pre className="mt-2 p-3 bg-muted rounded-md text-xs overflow-auto max-h-40">
                {error.message}
                {'\n\n'}
                {error.stack}
              </pre>
            </details>
          )}
          {/* 生产环境显示错误摘要（用于支持追踪） */}
          {process.env.NODE_ENV === 'production' && error.digest && (
            <p className="mt-2 text-xs text-muted-foreground">
              错误代码: {error.digest}
            </p>
          )}
        </div>
        
        <div className="flex gap-4 justify-center">
          <Button variant="outline" onClick={() => window.location.href = '/'}>
            <Home className="h-4 w-4 mr-2" />
            返回首页
          </Button>
          <Button onClick={reset}>
            <RefreshCw className="h-4 w-4 mr-2" />
            重试
          </Button>
        </div>
      </div>
    </div>
  );
}
