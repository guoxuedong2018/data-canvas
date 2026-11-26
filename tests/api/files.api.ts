import { type APIRequestContext, expect, test } from '@playwright/test';
import { LocalDiskDriver } from '../../src/lib/storage/localDiskDriver';
import { ACCOUNTS } from '../e2e/fixtures';
import { type TestProject, fileContext, makeProject } from './helpers';

let ctx: APIRequestContext;
let anonymous: APIRequestContext;
let p: TestProject;
let tokens: Record<string, string>;
let file: { key: string; url: string };
const uploaded: string[] = [];
const headers = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  anonymous = await fileContext(baseURL);
  p = await makeProject(ctx, 'files');
  tokens = {};
  for (const [role, account] of Object.entries({
    owner: ACCOUNTS.ownerA,
    editor: ACCOUNTS.editorB,
    viewer: ACCOUNTS.viewerC,
  })) {
    const res = await ctx.post('/api/auth/login', { data: { email: account.email, password: account.password } });
    expect(res.status()).toBe(200);
    tokens[role] = (await res.json()).accessToken;
  }
  const res = await ctx.post('/api/upload', {
    headers: headers('owner'),
    multipart: {
      projectId: p.id,
      file: { name: 'private.txt', mimeType: 'text/plain', buffer: Buffer.from('private content') },
    },
  });
  expect(res.status()).toBe(200);
  file = await res.json();
  uploaded.push(file.key);
});

test.afterAll(async () => {
  await p?.remove();
  const driver = new LocalDiskDriver();
  for (const key of uploaded) await driver.delete(key);
  await ctx?.dispose();
  await anonymous?.dispose();
});

test('file URLs require membership and cannot be published in a shared cache', async () => {
  expect((await anonymous.get(file.url)).status()).toBe(403);
  const member = await ctx.get(file.url, { headers: headers('viewer') });
  expect(member.status()).toBe(200);
  expect(await member.text()).toBe('private content');
  expect(member.headers()['cache-control']).toContain('no-store');
  expect(member.headers()['x-content-type-options']).toBe('nosniff');
});

test('viewers cannot upload or choose an arbitrary storage namespace', async () => {
  const res = await ctx.post('/api/upload', {
    headers: headers('viewer'),
    multipart: { projectId: p.id, file: { name: 'no.txt', mimeType: 'text/plain', buffer: Buffer.from('no') } },
  });
  expect(res.status()).toBe(403);
  const invalid = await ctx.post('/api/upload', {
    headers: headers('owner'),
    multipart: { projectId: '../escape', file: { name: 'no.txt', mimeType: 'text/plain', buffer: Buffer.from('no') } },
  });
  expect(invalid.status()).toBe(400);
});

test('native media requests use a file-only cookie, and logout removes it', async ({ baseURL }) => {
  const browser = await fileContext(baseURL);
  try {
    const login = await browser.post('/api/auth/login', { data: ACCOUNTS.viewerC });
    expect(login.status()).toBe(200);
    const cookie = login.headers()['set-cookie'];
    expect(cookie).toContain('Path=/api/files');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=strict');
    expect((await browser.get(file.url)).status()).toBe(200);
    const token = (await login.json()).accessToken;
    await browser.post('/api/auth/logout', { headers: { Authorization: `Bearer ${token}` } });
    expect((await browser.get(file.url)).status()).toBe(403);
  } finally {
    await browser.dispose();
  }
});

test('a published row grants only its own files and revocation takes effect immediately', async () => {
  await p.owner.patch(`/projects/${p.id}/cells`, { rowId: p.rowIds[0], fieldId: p.fieldId, value: file.url });
  const share = await p.owner.post('/shares', { projectId: p.id, rowId: p.rowIds[0] });
  expect(share.status).toBe(200);
  try {
    expect((await anonymous.delete(`/api/shares/${share.body.token}`)).status()).toBe(401);
    expect((await p.editor.delete(`/shares/${share.body.token}`)).status).toBe(403);
    const view = await anonymous.get(`/api/shares/${share.body.token}`);
    expect(view.status()).toBe(200);
    const url = (await view.json()).values[p.fieldId];
    expect(url).toContain('shareToken=');
    expect((await anonymous.get(url)).status()).toBe(200);
    await p.owner.patch(`/projects/${p.id}/cells`, { rowId: p.rowIds[0], fieldId: p.fieldId, value: '' });
    expect((await anonymous.get(url)).status()).toBe(403);
    await p.owner.patch(`/projects/${p.id}/cells`, { rowId: p.rowIds[0], fieldId: p.fieldId, value: file.url });
    expect((await anonymous.get(url)).status()).toBe(200);
    expect((await p.owner.delete(`/shares/${share.body.token}`)).status).toBe(200);
    expect((await anonymous.get(url)).status()).toBe(403);
  } finally {
    await p.owner.delete(`/shares/${share.body.token}`);
  }
});

test('removing a member revokes previously copied file URLs immediately', async () => {
  expect((await ctx.get(file.url, { headers: headers('editor') })).status()).toBe(200);
  const removed = await p.owner.delete(`/projects/${p.id}/members?memberId=${p.editor.userId}`);
  expect(removed.status).toBe(200);
  expect((await ctx.get(file.url, { headers: headers('editor') })).status()).toBe(403);
});
