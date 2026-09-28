/**
 * 资源 URL 过期检测工具
 *
 * 用于检测 OSS、CDN 等带签名 URL 的资源是否已过期
 * 支持阿里云 OSS、AWS S3、腾讯云 COS 等常见云存储服务
 */

// 过期检测结果
export interface UrlExpirationResult {
  isExpired: boolean;
  expireTime?: Date;
  reason?: 'signature_expired' | 'url_invalid' | 'fetch_failed' | 'unknown';
  message?: string;
}

/**
 * 从 URL 中解析过期时间
 * 支持常见的云存储签名 URL 格式
 */
export function parseUrlExpiration(url: string): { expireTime: Date | null; provider: string | null } {
  if (!url) return { expireTime: null, provider: null };

  try {
    const urlObj = new URL(url);
    const params = urlObj.searchParams;

    // 阿里云 OSS: Expires 参数（Unix 时间戳，秒）
    const ossExpires = params.get('Expires');
    if (ossExpires) {
      const expireTime = new Date(Number.parseInt(ossExpires, 10) * 1000);
      return { expireTime, provider: 'aliyun-oss' };
    }

    // AWS S3 / 兼容 S3 的服务: X-Amz-Expires（相对秒数）+ X-Amz-Date
    const amzExpires = params.get('X-Amz-Expires');
    const amzDate = params.get('X-Amz-Date');
    if (amzExpires && amzDate) {
      // X-Amz-Date 格式: 20231225T120000Z
      const dateMatch = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      if (dateMatch) {
        const [, year, month, day, hour, minute, second] = dateMatch;
        const startTime = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
        const expireTime = new Date(startTime.getTime() + Number.parseInt(amzExpires, 10) * 1000);
        return { expireTime, provider: 'aws-s3' };
      }
    }

    // 腾讯云 COS: q-sign-time 参数（开始时间;结束时间，Unix 时间戳）
    const cosSignTime = params.get('q-sign-time');
    if (cosSignTime) {
      const [, endTime] = cosSignTime.split(';');
      if (endTime) {
        const expireTime = new Date(Number.parseInt(endTime, 10) * 1000);
        return { expireTime, provider: 'tencent-cos' };
      }
    }

    // 七牛云: e 参数（Unix 时间戳，秒）
    const qiniuExpires = params.get('e');
    if (qiniuExpires && /^\d+$/.test(qiniuExpires)) {
      const expireTime = new Date(Number.parseInt(qiniuExpires, 10) * 1000);
      return { expireTime, provider: 'qiniu' };
    }

    // 华为云 OBS: Expires 参数（Unix 时间戳，秒）
    // 与阿里云格式相同，已在上面处理

    return { expireTime: null, provider: null };
  } catch {
    return { expireTime: null, provider: null };
  }
}

/**
 * 检查 URL 是否已过期（仅基于 URL 参数判断，不发起网络请求）
 */
export function checkUrlExpiration(url: string): UrlExpirationResult {
  if (!url) {
    return { isExpired: false };
  }

  const { expireTime, provider } = parseUrlExpiration(url);

  if (expireTime) {
    const now = new Date();
    const isExpired = expireTime < now;

    if (isExpired) {
      return {
        isExpired: true,
        expireTime,
        reason: 'signature_expired',
        message: `资源链接已过期 (${provider || 'unknown'})`,
      };
    }

    // 即将过期警告（5分钟内）
    const warningThreshold = 5 * 60 * 1000; // 5 minutes
    if (expireTime.getTime() - now.getTime() < warningThreshold) {
      return {
        isExpired: false,
        expireTime,
        reason: 'signature_expired',
        message: `资源链接即将过期`,
      };
    }

    return {
      isExpired: false,
      expireTime,
    };
  }

  return { isExpired: false };
}

/**
 * 通过 HEAD 请求验证资源是否可访问
 * 注意：这会发起网络请求，应谨慎使用
 */
export async function validateResourceUrl(url: string, signal?: AbortSignal): Promise<UrlExpirationResult> {
  if (!url) {
    return { isExpired: false };
  }

  // 首先检查 URL 参数
  const urlCheckResult = checkUrlExpiration(url);
  if (urlCheckResult.isExpired) {
    return urlCheckResult;
  }

  // 发起 HEAD 请求验证
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal,
      // 避免 CORS 问题，使用 no-cors 模式
      // 但这样无法获取状态码，所以改用 cors 模式配合错误处理
    });

    if (!response.ok) {
      // 403 通常表示签名过期或无权限
      if (response.status === 403) {
        return {
          isExpired: true,
          reason: 'signature_expired',
          message: '资源链接已过期或无权限访问',
        };
      }
      // 404 表示资源不存在
      if (response.status === 404) {
        return {
          isExpired: true,
          reason: 'url_invalid',
          message: '资源不存在',
        };
      }
      return {
        isExpired: true,
        reason: 'unknown',
        message: `请求失败 (${response.status})`,
      };
    }

    return { isExpired: false, expireTime: urlCheckResult.expireTime };
  } catch (err) {
    // 网络错误或 CORS 错误
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        return { isExpired: false }; // 请求被取消，不算过期
      }
      // TypeError 通常是 CORS 或网络错误，无法确定是否过期
      if (err.name === 'TypeError') {
        // 回退到 URL 参数检查结果
        return urlCheckResult;
      }
    }
    return {
      isExpired: false,
      reason: 'fetch_failed',
      message: '无法验证资源状态',
    };
  }
}

/**
 * 格式化过期时间为可读字符串
 */
export function formatExpireTime(expireTime: Date): string {
  const now = new Date();
  const diff = expireTime.getTime() - now.getTime();

  if (diff < 0) {
    // 已过期
    const absDiff = Math.abs(diff);
    if (absDiff < 60 * 1000) {
      return '刚刚过期';
    }
    if (absDiff < 60 * 60 * 1000) {
      return `${Math.floor(absDiff / 60000)} 分钟前过期`;
    }
    if (absDiff < 24 * 60 * 60 * 1000) {
      return `${Math.floor(absDiff / 3600000)} 小时前过期`;
    }
    return `${Math.floor(absDiff / 86400000)} 天前过期`;
  }

  // 未过期
  if (diff < 60 * 1000) {
    return '即将过期';
  }
  if (diff < 60 * 60 * 1000) {
    return `${Math.floor(diff / 60000)} 分钟后过期`;
  }
  if (diff < 24 * 60 * 60 * 1000) {
    return `${Math.floor(diff / 3600000)} 小时后过期`;
  }
  return `${Math.floor(diff / 86400000)} 天后过期`;
}
