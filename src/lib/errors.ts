/**
 * 统一错误类型定义
 *
 * 用于在错误边界中区分不同类型的错误，提供针对性的用户反馈
 */

/**
 * 认证错误
 * 当 Token 过期或无效时抛出，error.tsx 检测后显示重新登录按钮
 */
export class AuthenticationError extends Error {
  constructor(message = '会话已过期，请重新登录') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

/**
 * 网络错误
 * 当网络请求失败时抛出
 */
export class NetworkError extends Error {
  constructor(message = '网络连接失败，请检查网络') {
    super(message);
    this.name = 'NetworkError';
  }
}

/**
 * 权限错误
 * 当用户没有权限访问资源时抛出
 */
export class PermissionError extends Error {
  constructor(message = '您没有权限执行此操作') {
    super(message);
    this.name = 'PermissionError';
  }
}

/**
 * 检查错误是否为认证错误
 */
export function isAuthenticationError(error: unknown): boolean {
  if (error instanceof AuthenticationError) {
    return true;
  }
  if (error instanceof Error) {
    return (
      error.name === 'AuthenticationError' ||
      error.message.includes('Session expired') ||
      error.message.includes('会话已过期')
    );
  }
  return false;
}
