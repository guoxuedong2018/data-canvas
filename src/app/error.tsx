'use client';

/**
 * Next.js 错误边界组件
 * 捕获客户端渲染错误，提供友好的错误界面
 * 关键：不泄露敏感的错误堆栈信息
 */

import { useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { AlertCircle, RefreshCw, Home, LogIn } from 'lucide-react';
import { isAuthenticationError } from '@/lib/errors';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function Error({ error, reset }: ErrorProps) {
  // 检测是否为认证错误
  const isAuthError = useMemo(() => isAuthenticationError(error), [error]);
  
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
          <div className={`rounded-full p-4 ${isAuthError ? 'bg-orange-100' : 'bg-destructive/10'}`}>
            {isAuthError ? (
              <LogIn className="h-12 w-12 text-orange-600" />
            ) : (
              <AlertCircle className="h-12 w-12 text-destructive" />
            )}
          </div>
        </div>
        
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-foreground">
            {isAuthError ? '登录已过期' : '页面出错了'}
          </h1>
          <p className="text-muted-foreground">
            {isAuthError 
              ? '您的登录会话已过期，请重新登录以继续使用。'
              : '抱歉，页面加载时遇到了问题。请尝试刷新页面或返回首页。'
            }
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
          {isAuthError ? (
            // 认证错误：显示重新登录按钮
            <Button onClick={() => window.location.href = '/'}>
              <LogIn className="h-4 w-4 mr-2" />
              重新登录
            </Button>
          ) : (
            // 其他错误：显示返回首页和重试按钮
            <>
              <Button variant="outline" onClick={() => window.location.href = '/'}>
                <Home className="h-4 w-4 mr-2" />
                返回首页
              </Button>
              <Button onClick={reset}>
                <RefreshCw className="h-4 w-4 mr-2" />
                重试
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
