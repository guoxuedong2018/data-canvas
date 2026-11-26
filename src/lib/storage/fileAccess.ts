import { createHash } from 'node:crypto';
import { checkProjectAccess, verifyToken } from '@/lib/auth';
import prisma from '@/lib/prisma';
import type { NextRequest, NextResponse } from 'next/server';

const FILE_COOKIE = 'data_canvas_file_session';
const COOKIE_PATH = '/api/files';
// Only local relative URLs: never append a public share token to an external host.
const LOCAL_FILE = /(?<![a-zA-Z0-9/:])\/api\/files\/([a-zA-Z0-9_./-]+)/g;
const ABSOLUTE_URL = /(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)\S*/g;

function mapJsonStrings(value: unknown, transform: (text: string) => string): unknown {
  if (typeof value === 'string') return transform(value);
  if (Array.isArray(value)) return value.map((entry) => mapJsonStrings(entry, transform));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, mapJsonStrings(entry, transform)]));
  }
  return value;
}

function fileTextValues(value: string): string[] {
  const strings: string[] = [];
  try {
    mapJsonStrings(JSON.parse(value), (text) => {
      strings.push(text);
      return text;
    });
    return strings;
  } catch {
    return [value];
  }
}

function localFileMatches(value: string): RegExpExecArray[] {
  if (/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/.test(value.trim())) return [];
  // A local-looking path can be inside an external URL's query or fragment. Exclude
  // that entire URL, rather than guessing its origin from the preceding character.
  const externalRanges = [...value.matchAll(ABSOLUTE_URL)].map((match) => [match.index, match.index + match[0].length]);
  return [...value.matchAll(LOCAL_FILE)].filter(
    (match) => !externalRanges.some(([start, end]) => match.index >= start && match.index < end),
  );
}

/** Personal uploads have a server-derived namespace, even before a project is chosen. */
export function personalFilePrefix(userId: string): string {
  return `_user_${createHash('sha256').update(userId).digest('hex').slice(0, 40)}`;
}

/** Native img/audio/video requests cannot send the application's Bearer header. */
export function fileSession<T extends NextResponse>(
  response: T,
  request: NextRequest,
  accessToken = request.headers.get('Authorization')?.replace(/^Bearer /, ''),
): T {
  if (accessToken && verifyToken(accessToken)?.type === 'access') {
    response.cookies.set(FILE_COOKIE, accessToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
      path: COOKIE_PATH,
      maxAge: 24 * 60 * 60,
    });
  }
  return response;
}

export function clearFileSession<T extends NextResponse>(response: T, request: NextRequest): T {
  response.cookies.set(FILE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
    path: COOKIE_PATH,
    maxAge: 0,
  });
  return response;
}

/** A known URL, a client-supplied projectId or a copied cell value never grants access. */
export async function canReadFile(request: NextRequest, key: string): Promise<boolean> {
  const parts = key.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return false;
  const authorization = request.headers.get('Authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : request.cookies.get(FILE_COOKIE)?.value;
  const identity = token ? verifyToken(token) : null;
  if (identity?.type === 'access') {
    const user = await prisma.user.findUnique({ where: { id: identity.userId }, select: { isAdmin: true } });
    if (user?.isAdmin) return true;
    if (user && parts.length === 3) {
      if (parts[0].startsWith('_user_')) return parts[0] === personalFilePrefix(identity.userId);
      if ((await checkProjectAccess(identity.userId, parts[0])).hasAccess) return true;
    }
  }

  const shareToken = request.nextUrl.searchParams.get('shareToken');
  if (!shareToken || parts.length !== 3 || parts[0].startsWith('_user_')) return false;
  const share = await prisma.publicShare.findUnique({ where: { token: shareToken } });
  if (!share || !share.isActive || (share.expiresAt && share.expiresAt <= new Date())) return false;
  if (share.projectId !== parts[0]) return false;
  // Removing the sharer from the project also revokes their public file grants.
  if (!(await checkProjectAccess(share.createdBy, share.projectId)).hasAccess) return false;
  const row = await prisma.row.findFirst({
    where: { id: share.rowId, projectId: share.projectId },
    select: { cells: { select: { value: true } } },
  });
  return (
    row?.cells.some(({ value }) =>
      fileTextValues(value).some((text) => localFileMatches(text).some((match) => match[1] === key)),
    ) ?? false
  );
}

/** Keep public media previews working, with each URL restricted to that published row. */
export function shareFileUrls(value: string, token: string): string {
  try {
    const parsed: unknown = JSON.parse(value);
    let changed = false;
    const mapped = mapJsonStrings(parsed, (text) => {
      const result = rewriteFileUrls(text, token);
      changed ||= result !== text;
      return result;
    });
    return changed ? JSON.stringify(mapped) : value;
  } catch {
    return rewriteFileUrls(value, token);
  }
}

function rewriteFileUrls(value: string, token: string): string {
  let result = '';
  let cursor = 0;
  for (const match of localFileMatches(value)) {
    result += `${value.slice(cursor, match.index)}${match[0]}?shareToken=${encodeURIComponent(token)}`;
    cursor = match.index + match[0].length;
  }
  return result + value.slice(cursor);
}
