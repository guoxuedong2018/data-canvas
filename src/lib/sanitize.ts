/**
 * XSS 消毒工具
 * 使用 DOMPurify 清理 HTML 内容，防止 XSS 攻击
 *
 * 使用场景：
 * 1. 任何使用 dangerouslySetInnerHTML 的地方
 * 2. Markdown 渲染输出
 * 3. 用户输入的富文本内容
 */

import DOMPurify from 'dompurify';

// ============== 配置选项 ==============

// 默认配置：只允许安全的 HTML 标签和属性
const DEFAULT_CONFIG = {
  ALLOWED_TAGS: [
    // 文本格式
    'p',
    'br',
    'span',
    'div',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'strike',
    'sub',
    'sup',
    'mark',
    // 标题
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    // 列表
    'ul',
    'ol',
    'li',
    // 链接（href 被允许但会被清理）
    'a',
    // 代码
    'code',
    'pre',
    'kbd',
    // 引用
    'blockquote',
    'q',
    'cite',
    // 表格
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
    // 其他
    'hr',
    'img',
    'figure',
    'figcaption',
  ],
  ALLOWED_ATTR: [
    // 通用
    'class',
    'id',
    'style',
    // 链接
    'href',
    'target',
    'rel',
    // 图片
    'src',
    'alt',
    'width',
    'height',
    // 表格
    'colspan',
    'rowspan',
  ],
  // 禁止危险协议
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  // 允许 data 属性
  ALLOW_DATA_ATTR: true,
};

// 严格模式：只允许纯文本格式
const STRICT_CONFIG = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'code', 'span'],
  ALLOWED_ATTR: ['class'],
};

// Markdown 模式：允许 Markdown 渲染的常见标签
const MARKDOWN_CONFIG = {
  ALLOWED_TAGS: [
    ...DEFAULT_CONFIG.ALLOWED_TAGS,
    // Markdown 特有
    'del',
    'ins',
    'abbr',
    // 任务列表
    'input',
  ],
  ALLOWED_ATTR: [
    ...DEFAULT_CONFIG.ALLOWED_ATTR,
    // 任务列表
    'type',
    'checked',
    'disabled',
  ],
  ALLOW_DATA_ATTR: true,
};

// ============== 消毒函数 ==============

/**
 * 消毒 HTML 字符串（默认配置）
 * @param dirty - 可能包含恶意代码的 HTML
 * @returns 安全的 HTML 字符串
 */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return '';

  // SSR 安全策略：不渲染，等客户端 hydration
  if (typeof window === 'undefined') {
    return '';
  }

  return DOMPurify.sanitize(dirty, DEFAULT_CONFIG);
}

/**
 * 严格消毒（只允许基本格式）
 */
export function sanitizeStrict(dirty: string | null | undefined): string {
  if (!dirty) return '';
  // SSR 安全策略：不渲染，等客户端 hydration
  if (typeof window === 'undefined') return '';

  return DOMPurify.sanitize(dirty, STRICT_CONFIG);
}

/**
 * Markdown 内容消毒
 */
export function sanitizeMarkdown(dirty: string | null | undefined): string {
  if (!dirty) return '';
  // SSR 安全策略：不渲染，等客户端 hydration
  if (typeof window === 'undefined') return '';

  return DOMPurify.sanitize(dirty, MARKDOWN_CONFIG);
}

/**
 * 完全移除 HTML，只保留文本
 */
export function stripHtml(dirty: string | null | undefined): string {
  if (!dirty) return '';
  // SSR 安全策略：不渲染，等客户端 hydration
  if (typeof window === 'undefined') return '';

  return DOMPurify.sanitize(dirty, { ALLOWED_TAGS: [] });
}

/**
 * 自定义配置消毒
 */
export function sanitizeWithConfig(dirty: string | null | undefined, config: Record<string, unknown>): string {
  if (!dirty) return '';
  // SSR 安全策略：不渲染，等客户端 hydration
  if (typeof window === 'undefined') return '';

  return DOMPurify.sanitize(dirty, config);
}

// ============== React 便捷包装 ==============

/**
 * 创建安全的 dangerouslySetInnerHTML 属性
 * @example
 * <div {...safeInnerHtml(userContent)} />
 */
export function safeInnerHtml(html: string | null | undefined): {
  dangerouslySetInnerHTML: { __html: string };
} {
  return {
    dangerouslySetInnerHTML: {
      __html: sanitizeHtml(html),
    },
  };
}

/**
 * 创建严格模式的 dangerouslySetInnerHTML
 */
export function safeInnerHtmlStrict(html: string | null | undefined): {
  dangerouslySetInnerHTML: { __html: string };
} {
  return {
    dangerouslySetInnerHTML: {
      __html: sanitizeStrict(html),
    },
  };
}

/**
 * 创建 Markdown 模式的 dangerouslySetInnerHTML
 */
export function safeInnerHtmlMarkdown(html: string | null | undefined): {
  dangerouslySetInnerHTML: { __html: string };
} {
  return {
    dangerouslySetInnerHTML: {
      __html: sanitizeMarkdown(html),
    },
  };
}

// ============== URL 消毒 ==============

/**
 * 验证并消毒 URL
 * 防止 javascript: 协议等攻击
 */
export function sanitizeUrl(url: string | null | undefined): string {
  if (!url) return '';

  const trimmed = url.trim().toLowerCase();

  // 检查危险协议
  const dangerousProtocols = ['javascript:', 'data:', 'vbscript:'];
  for (const protocol of dangerousProtocols) {
    if (trimmed.startsWith(protocol)) {
      return '';
    }
  }

  // 允许的协议
  const allowedProtocols = ['http:', 'https:', 'mailto:', 'tel:'];
  const hasProtocol = allowedProtocols.some((p) => trimmed.startsWith(p));

  // 相对 URL 或锚点也是允许的
  if (!hasProtocol && !trimmed.startsWith('/') && !trimmed.startsWith('#')) {
    // 可能是没有协议的 URL，添加 https
    return `https://${url}`;
  }

  return url;
}
