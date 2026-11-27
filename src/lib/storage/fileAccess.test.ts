import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyToken: vi.fn(),
  checkProjectAccess: vi.fn(),
  user: vi.fn(),
  share: vi.fn(),
  row: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ verifyToken: mocks.verifyToken, checkProjectAccess: mocks.checkProjectAccess }));
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: mocks.user },
    publicShare: { findUnique: mocks.share },
    row: { findFirst: mocks.row },
  },
}));

import { canReadFile, clearFileSession, fileSession, personalFilePrefix, shareFileUrls } from './fileAccess';
import { resolveKeyPath } from './localDiskDriver';

const key = 'project-a/20261117/123_image.png';
const fileUrl = `http://localhost/api/files/${key}`;
const request = (headers: Record<string, string> = {}, url = fileUrl) => new NextRequest(url, { headers });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.verifyToken.mockImplementation((token) =>
    token === 'access'
      ? { userId: 'member', type: 'access' }
      : token === 'refresh'
        ? { userId: 'member', type: 'refresh' }
        : null,
  );
  mocks.user.mockResolvedValue({ isAdmin: false });
  mocks.checkProjectAccess.mockResolvedValue({ hasAccess: false });
});

describe('private local files', () => {
  it('denies a known URL without credentials and an unrelated signed-in user', async () => {
    expect(await canReadFile(request(), key)).toBe(false);
    expect(await canReadFile(request({ Authorization: 'Bearer access' }), key)).toBe(false);
  });

  it('checks current project membership for native media cookie requests, including removal', async () => {
    const req = request({ Cookie: 'data_canvas_file_session=access' });
    mocks.checkProjectAccess.mockResolvedValueOnce({ hasAccess: true });
    expect(await canReadFile(req, key)).toBe(true);
    expect(await canReadFile(req, key)).toBe(false);
    expect(mocks.checkProjectAccess).toHaveBeenLastCalledWith('member', 'project-a');
  });

  it('never accepts refresh tokens or falls back to a cookie when a Bearer token was supplied', async () => {
    mocks.checkProjectAccess.mockResolvedValue({ hasAccess: true });
    expect(await canReadFile(request({ Authorization: 'Bearer refresh' }), key)).toBe(false);
    expect(
      await canReadFile(request({ Authorization: 'Bearer invalid', Cookie: 'data_canvas_file_session=access' }), key),
    ).toBe(false);
  });

  it('restricts personal uploads to their server-derived user namespace', async () => {
    const own = `${personalFilePrefix('member')}/20261117/file.png`;
    const other = `${personalFilePrefix('stranger')}/20261117/file.png`;
    const req = request({ Authorization: 'Bearer access' });
    expect(await canReadFile(req, own)).toBe(true);
    expect(await canReadFile(req, other)).toBe(false);
  });

  it('fails closed for legacy unscoped files, while allowing an administrator to recover them', async () => {
    const req = request({ Authorization: 'Bearer access' });
    expect(await canReadFile(req, '20261117/old.png')).toBe(false);
    mocks.user.mockResolvedValue({ isAdmin: true });
    expect(await canReadFile(req, '20261117/old.png')).toBe(true);
  });

  it('issues a narrow HttpOnly cookie and clears it at logout', () => {
    const req = request({ Authorization: 'Bearer access' }, 'https://example.com/api/auth/login');
    const response = fileSession(NextResponse.json({}), req);
    expect(response.cookies.get('data_canvas_file_session')).toMatchObject({
      value: 'access',
      path: '/api/files',
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
    });
    expect(clearFileSession(response, req).cookies.get('data_canvas_file_session')).toMatchObject({
      value: '',
      maxAge: 0,
      path: '/api/files',
    });
    expect(fileSession(NextResponse.json({}), request({ Authorization: 'Bearer refresh' })).cookies.getAll()).toEqual(
      [],
    );
  });
});

describe('public row file grants', () => {
  beforeEach(() => {
    mocks.share.mockResolvedValue({
      projectId: 'project-a',
      rowId: 'row-a',
      createdBy: 'owner',
      isActive: true,
      expiresAt: new Date(Date.now() + 60_000),
    });
    mocks.checkProjectAccess.mockResolvedValue({ hasAccess: true });
    mocks.row.mockResolvedValue({ cells: [{ value: `![image](/api/files/${key})` }] });
  });

  const sharedRequest = () => request({}, `${fileUrl}?shareToken=published-row`);

  it('allows only an exact file reference on the shared row', async () => {
    expect(await canReadFile(sharedRequest(), key)).toBe(true);
    mocks.row.mockResolvedValue({ cells: [{ value: `/api/files/${key}-other` }] });
    expect(await canReadFile(sharedRequest(), key)).toBe(false);
    expect(mocks.row).toHaveBeenCalledWith({
      where: { id: 'row-a', projectId: 'project-a' },
      select: { cells: { select: { value: true } } },
    });
  });

  it('rejects another project even if its URL is copied onto the shared row', async () => {
    expect(await canReadFile(sharedRequest(), key.replace('project-a', 'project-b'))).toBe(false);
  });

  it('rejects revoked or expired shares and a sharer removed from the project', async () => {
    mocks.share.mockResolvedValueOnce({ projectId: 'project-a', isActive: false });
    expect(await canReadFile(sharedRequest(), key)).toBe(false);
    mocks.share.mockResolvedValueOnce({ projectId: 'project-a', isActive: true, expiresAt: new Date(0) });
    expect(await canReadFile(sharedRequest(), key)).toBe(false);
    mocks.checkProjectAccess.mockResolvedValue({ hasAccess: false });
    expect(await canReadFile(sharedRequest(), key)).toBe(false);
  });

  it('adds row access to media and markdown URLs without changing external URLs', () => {
    expect(shareFileUrls(`![x](/api/files/${key})`, 'a&b')).toBe(`![x](/api/files/${key}?shareToken=a%26b)`);
    expect(shareFileUrls('https://example.com/image.png', 'token')).toBe('https://example.com/image.png');
    expect(shareFileUrls(`https://example.com/api/files/${key}`, 'secret')).toBe(
      `https://example.com/api/files/${key}`,
    );
  });
});

describe('external URL boundaries', () => {
  it('never appends a share token to external query strings, fragments or protocol-relative URLs', () => {
    for (const url of [
      `https://evil.example/?asset=/api/files/${key}`,
      `https://evil.example/#/api/files/${key}`,
      `//evil.example/?asset=/api/files/${key}`,
      `https://evil.example/?asset=(/api/files/${key})`,
      `https://evil.example/?asset="/api/files/${key}"`,
    ]) {
      expect(shareFileUrls(url, 'secret')).toBe(url);
    }
    expect(shareFileUrls(JSON.stringify([{ url: `/api/files/${key}` }]), 'secret')).toContain(
      `/api/files/${key}?shareToken=secret`,
    );
    const mixed = shareFileUrls(
      JSON.stringify([`https://evil.example/?asset=/api/files/${key}`, `/api/files/${key}`]),
      'secret',
    );
    expect(JSON.parse(mixed)).toEqual([
      `https://evil.example/?asset=/api/files/${key}`,
      `/api/files/${key}?shareToken=secret`,
    ]);
  });

  it('never treats a path inside an external URL as a local shared-file reference', async () => {
    mocks.share.mockResolvedValue({ projectId: 'project-a', rowId: 'row-a', createdBy: 'owner', isActive: true });
    mocks.checkProjectAccess.mockResolvedValue({ hasAccess: true });
    for (const url of [`https://evil.example/?asset=/api/files/${key}`, `https://evil.example/#/api/files/${key}`]) {
      mocks.row.mockResolvedValue({ cells: [{ value: url }] });
      expect(await canReadFile(request({}, `${fileUrl}?shareToken=published-row`), key)).toBe(false);
    }
  });
});

describe('local path validation', () => {
  it('rejects traversal, malformed encoding, absolute paths and null bytes', () => {
    for (const invalid of [
      '../secret',
      'project/../file',
      '%2e%2e/secret',
      'project/%2e%2e/file',
      '/root/file',
      '%zz',
      'file\0.png',
      'project//file',
    ]) {
      expect(resolveKeyPath(invalid), invalid).toBeNull();
    }
    expect(resolveKeyPath(key)).toContain(key);
  });
});
