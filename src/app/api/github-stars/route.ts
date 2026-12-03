import { BRAND_GITHUB_REPO } from '@/lib/brand';
import { type GitHubStarsResponse, parseGitHubStargazers } from '@/lib/githubStars';
import { NextResponse } from 'next/server';

const CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
};

export async function GET() {
  const cachedAt = new Date().toISOString();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DataCanvas-App',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const upstream = await fetch(`https://api.github.com/repos/${BRAND_GITHUB_REPO}`, {
      headers,
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3500),
    });

    if (!upstream.ok) {
      const body: GitHubStarsResponse = { repo: BRAND_GITHUB_REPO, stars: null, cachedAt };
      return NextResponse.json(body, { headers: CACHE_HEADERS });
    }

    const payload: unknown = await upstream.json();
    const body: GitHubStarsResponse = {
      repo: BRAND_GITHUB_REPO,
      stars: parseGitHubStargazers(payload),
      cachedAt,
    };
    return NextResponse.json(body, { headers: CACHE_HEADERS });
  } catch {
    const body: GitHubStarsResponse = { repo: BRAND_GITHUB_REPO, stars: null, cachedAt };
    return NextResponse.json(body, { headers: CACHE_HEADERS });
  }
}
