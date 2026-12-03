import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../../functions/api/github-stars';
import { LandingSurface } from '../components/landing/LandingSurface';
import { BRAND_DOCS_URL, BRAND_REPO_URL } from './brand';
import { formatStarCount, normalizeAppUrl, parseGitHubStargazers } from './githubStars';

vi.mock('@/components/landing/AgenticCanvasScene', () => ({
  AgenticCanvasScene: () => <div data-testid="mock-canvas-scene" />,
}));

describe('githubStars helpers', () => {
  it('优雅降级格式化 Star 数：null、负数与 0 均返回 null，正数紧凑展示', () => {
    expect(formatStarCount(null)).toBeNull();
    expect(formatStarCount(undefined)).toBeNull();
    expect(formatStarCount(Number.NaN)).toBeNull();
    expect(formatStarCount(0)).toBeNull();
    expect(formatStarCount(-5)).toBeNull();
    expect(formatStarCount(1)).toBe('1');
    expect(formatStarCount(428)).toBe('428');
    expect(formatStarCount(1000)).toBe('1k');
    expect(formatStarCount(1260)).toBe('1.3k');
    expect(formatStarCount(12_400)).toBe('12k');
    expect(formatStarCount(1_500_000)).toBe('1.5m');
  });

  it('安全解析 GitHub API stargazers_count', () => {
    expect(parseGitHubStargazers(null)).toBeNull();
    expect(parseGitHubStargazers({})).toBeNull();
    expect(parseGitHubStargazers({ stargazers_count: '12' })).toBeNull();
    expect(parseGitHubStargazers({ stargazers_count: -1 })).toBeNull();
    expect(parseGitHubStargazers({ stargazers_count: 0 })).toBe(0);
    expect(parseGitHubStargazers({ stargazers_count: 356 })).toBe(356);
  });

  it('归一化在线工作台 URL，拒绝非法或非 http(s) 协议', () => {
    expect(normalizeAppUrl(undefined)).toBeNull();
    expect(normalizeAppUrl('   ')).toBeNull();
    expect(normalizeAppUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeAppUrl('/relative')).toBeNull();
    expect(normalizeAppUrl('https://app.datacanvas.dev///')).toBe('https://app.datacanvas.dev');
    expect(normalizeAppUrl('http://localhost:3000/')).toBe('http://localhost:3000');
  });
});

describe('Cloudflare Pages Function /api/github-stars', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('上游返回有效数据时输出缓存头与 Star 计数', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ stargazers_count: 256 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const waited: Promise<unknown>[] = [];
    const res = await onRequestGet({
      request: new Request('https://datacanvas.pages.dev/api/github-stars'),
      env: {},
      waitUntil: (p) => waited.push(p),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=3600');
    const body = (await res.json()) as { repo: string; stars: number | null };
    expect(body.repo).toBe('guoxuedong2018/data-canvas');
    expect(body.stars).toBe(256);
  });

  it('仓库暂未公开（404）时优雅返回 HTTP 200 与 stars: null 及短负缓存', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    const res = await onRequestGet({
      request: new Request('https://datacanvas.pages.dev/api/github-stars'),
      env: {},
      waitUntil: () => {},
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=300');
    const body = (await res.json()) as { stars: number | null };
    expect(body.stars).toBeNull();
  });
});

describe('LandingSurface adaptive modes & GitHub badge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('全栈模式（mode="app"）：0 Star 时仅展示纯净 GitHub 链接，保留 Sign in 按钮', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ repo: 'guoxuedong2018/data-canvas', stars: 0, cachedAt: '' }), { status: 200 }),
    );

    render(<LandingSurface mode="app" />);

    const ghLink = screen.getByRole('link', { name: 'GitHub 开源仓库' });
    expect(ghLink).toHaveAttribute('href', BRAND_REPO_URL);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('当 Star > 0 时自动点亮等宽 Star 计数', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ repo: 'guoxuedong2018/data-canvas', stars: 1280, cachedAt: '' }), { status: 200 }),
    );

    render(<LandingSurface mode="app" />);

    await waitFor(() => {
      expect(screen.getByText('1.3k')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'GitHub 开源仓库（1.3k Stars）' })).toBeInTheDocument();
  });

  it('静态展示站未配 appUrl 时隐藏无效 Sign in 按钮并引导至 GitHub 与部署文档', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ repo: 'guoxuedong2018/data-canvas', stars: null, cachedAt: '' }), { status: 200 }),
    );

    render(<LandingSurface mode="static" />);

    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /查看开源仓库/ })).toHaveAttribute('href', BRAND_REPO_URL);
    expect(screen.getByRole('link', { name: /5 分钟本地启动/ })).toHaveAttribute('href', BRAND_DOCS_URL);
  });

  it('静态展示站配置 appUrl 后将登录与主 CTA 自动指向在线工作台', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ repo: 'guoxuedong2018/data-canvas', stars: null, cachedAt: '' }), { status: 200 }),
    );

    render(<LandingSurface mode="static" appUrl="https://app.datacanvas.dev/" />);

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', 'https://app.datacanvas.dev/login');
    expect(screen.getByRole('link', { name: '开始构建' })).toHaveAttribute(
      'href',
      'https://app.datacanvas.dev/login?mode=register',
    );
  });
});
