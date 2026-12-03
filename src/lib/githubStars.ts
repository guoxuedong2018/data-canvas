export interface GitHubStarsResponse {
  repo: string;
  stars: number | null;
  cachedAt: string;
}

/**
 * 从 GitHub REST API `/repos/:owner/:repo` 响应体安全提取 `stargazers_count`。
 */
export function parseGitHubStargazers(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const raw = (payload as Record<string, unknown>).stargazers_count;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  return Math.floor(raw);
}

/**
 * 格式化顶栏 GitHub Star 数字（优雅降级策略）：
 * - 仓库尚未公开（`null`）、离线或 `0` Star 时返回 `null`（仅渲染纯净 GitHub 入口，不显示 `0`）
 * - `1..999` 原样显示整数（如 `128`）
 * - `>= 1000` 紧凑展示（如 `1.2k`、`10k`）
 */
export function formatStarCount(stars: number | null | undefined): string | null {
  if (stars == null || !Number.isFinite(stars)) return null;
  const count = Math.floor(stars);
  if (count <= 0) return null;
  if (count < 1000) return String(count);
  if (count < 10_000) {
    const compact = (count / 1000).toFixed(1).replace(/\.0$/, '');
    return `${compact}k`;
  }
  if (count < 1_000_000) {
    return `${Math.round(count / 1000)}k`;
  }
  const millions = (count / 1_000_000).toFixed(1).replace(/\.0$/, '');
  return `${millions}m`;
}

/**
 * 归一化可选的在线工作台域名（如 `https://app.datacanvas.example`），仅放行 http/https 绝对地址。
 */
export function normalizeAppUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/**
 * 客户端读取同源 `/api/github-stars`（同时兼容 Next.js Route Handler 与 Cloudflare Pages Function）。
 * 任何网络异常、私有仓库未授权或本地测试环境均静默返回 `null`。
 */
export async function fetchGitHubStars(signal?: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch('/api/github-stars', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object') return null;
    const stars = (data as Record<string, unknown>).stars;
    if (typeof stars !== 'number' || !Number.isFinite(stars) || stars < 0) return null;
    return Math.floor(stars);
  } catch {
    return null;
  }
}
