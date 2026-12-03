/**
 * Cloudflare Pages Function — `/api/github-stars`
 *
 * 在 Cloudflare 全球边缘节点缓存 GitHub Star 计数（1 小时新鲜度 + 24 小时后台刷新），
 * 避免前端浏览器直连 GitHub API 触发每 IP 60 次/小时的匿名限流。
 * 可选在 Cloudflare Pages 环境变量中配置 `GITHUB_TOKEN`（更高配额或私有仓库预览）。
 */

interface PagesEnv {
  GITHUB_REPO?: string;
  GITHUB_TOKEN?: string;
}

interface PagesEventContext {
  request: Request;
  env: PagesEnv;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface EdgeCacheStorage {
  default?: Cache;
}

const DEFAULT_REPO = 'guoxuedong2018/data-canvas';
const EDGE_CACHE_CONTROL = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

function extractStargazers(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const count = (payload as Record<string, unknown>).stargazers_count;
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return null;
  return Math.floor(count);
}

export async function onRequestGet(ctx: PagesEventContext): Promise<Response> {
  const repo = ctx.env.GITHUB_REPO?.trim() || DEFAULT_REPO;
  const cacheKeyUrl = new URL(ctx.request.url);
  cacheKeyUrl.search = '';
  const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
  const edgeCache = (globalThis.caches as unknown as EdgeCacheStorage | undefined)?.default;

  if (edgeCache) {
    const hit = await edgeCache.match(cacheKey);
    if (hit) return hit;
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DataCanvas-Cloudflare-Pages',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const token = ctx.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let stars: number | null = null;
  let ttlControl = EDGE_CACHE_CONTROL;

  try {
    const upstream = await fetch(`https://api.github.com/repos/${repo}`, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (upstream.ok) {
      const payload: unknown = await upstream.json();
      stars = extractStargazers(payload);
    } else {
      // 仓库暂未公开或上游瞬时限流时缩短边缘负缓存至 5 分钟，转公开后无需漫长等待
      ttlControl = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
    }
  } catch {
    ttlControl = 'public, max-age=60, s-maxage=120';
  }

  const response = new Response(
    JSON.stringify({
      repo,
      stars,
      cachedAt: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': ttlControl,
      },
    },
  );

  if (edgeCache) {
    ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
  }

  return response;
}
