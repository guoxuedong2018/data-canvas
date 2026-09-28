'use client';

/**
 * Next.js 全局错误处理组件
 * 捕获 root layout 级别的错误（包括 layout.tsx 本身的错误）
 * 这是最后一道防线，确保用户看到友好界面而非白屏
 */

import { useEffect } from 'react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    // 安全地记录错误
    if (process.env.NODE_ENV === 'development') {
      console.error('[Global Error]', error);
    } else {
      // 生产环境：发送到监控服务
      console.error('[Global Error]', error.digest || 'Fatal error');
    }
  }, [error]);

  // 注意：global-error 必须定义自己的 html 和 body 标签
  // 因为它会替换整个 root layout
  return (
    <html lang="zh-CN">
      <body>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#f8f9fa',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '400px',
              padding: '32px',
              textAlign: 'center',
              backgroundColor: 'white',
              borderRadius: '12px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                margin: '0 auto 24px',
                borderRadius: '50%',
                backgroundColor: '#fee2e2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#dc2626"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>

            <h1
              style={{
                fontSize: '20px',
                fontWeight: 'bold',
                color: '#111827',
                marginBottom: '8px',
              }}
            >
              应用程序错误
            </h1>

            <p
              style={{
                fontSize: '14px',
                color: '#6b7280',
                marginBottom: '24px',
              }}
            >
              抱歉，应用程序遇到了严重错误。请刷新页面或联系管理员。
            </p>

            {/* 仅开发环境显示详情 */}
            {process.env.NODE_ENV === 'development' && (
              <details style={{ marginBottom: '16px', textAlign: 'left' }}>
                <summary
                  style={{
                    cursor: 'pointer',
                    fontSize: '12px',
                    color: '#6b7280',
                  }}
                >
                  开发者信息
                </summary>
                <pre
                  style={{
                    marginTop: '8px',
                    padding: '12px',
                    backgroundColor: '#f3f4f6',
                    borderRadius: '6px',
                    fontSize: '10px',
                    overflow: 'auto',
                    maxHeight: '150px',
                    textAlign: 'left',
                  }}
                >
                  {error.message}
                  {'\n\n'}
                  {error.stack}
                </pre>
              </details>
            )}

            {/* 生产环境显示错误代码 */}
            {process.env.NODE_ENV === 'production' && error.digest && (
              <p
                style={{
                  fontSize: '11px',
                  color: '#9ca3af',
                  marginBottom: '16px',
                }}
              >
                错误代码: {error.digest}
              </p>
            )}

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                onClick={() => (window.location.href = '/')}
                style={{
                  padding: '10px 20px',
                  fontSize: '14px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  backgroundColor: 'white',
                  cursor: 'pointer',
                }}
              >
                返回首页
              </button>
              <button
                onClick={reset}
                style={{
                  padding: '10px 20px',
                  fontSize: '14px',
                  border: 'none',
                  borderRadius: '6px',
                  backgroundColor: '#3b82f6',
                  color: 'white',
                  cursor: 'pointer',
                }}
              >
                重试
              </button>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
