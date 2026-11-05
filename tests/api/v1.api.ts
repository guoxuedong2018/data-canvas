import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { ACCOUNTS } from '../e2e/fixtures';
import { type Client, type TestProject, fileContext, makeProject } from './helpers';

// API v1 writes through the operations core, with the published requests and responses
// (DC_P2_02 T4). Each test key is created for this file and deleted afterwards.

let ctx: APIRequestContext;
let base: string;
let p: TestProject;
const keys: Array<{ owner: Client; id: string }> = [];
let ownerKey: string;
let editorKey: string;

async function createKey(client: Client): Promise<string> {
  const res = await client.post('/v1/auth/keys', { name: `api-contract-${Date.now()}` });
  expect(res.status, 'create API key').toBeLessThan(300);
  const data = res.body.data ?? res.body;
  keys.push({ owner: client, id: data.id });
  return data.key as string;
}

test.beforeAll(async ({ baseURL }) => {
  base = baseURL as string;
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'v1', 0);
  ownerKey = await createKey(p.owner);
  editorKey = await createKey(p.editor);
});

test.afterAll(async () => {
  for (const k of keys) await k.owner.delete(`/v1/auth/keys/${k.id}`);
  await p?.remove();
  await ctx?.dispose();
});

async function importCsv(key: string, csv: string, mode: string, keyFields?: string) {
  const res = await ctx.fetch(`/api/v1/projects/${p.id}/data/import`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Idempotency-Key': randomUUID() },
    multipart: {
      file: { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) },
      mode,
      ...(keyFields ? { keyFields } : {}),
    },
  });
  return { status: res.status(), body: await res.json() };
}

async function table(): Promise<{ fields: Map<string, string>; rows: Array<Record<string, string>> }> {
  const project = await p.owner.get(`/projects/${p.id}`);
  const fields = new Map((project.body.fields as Array<{ id: string; name: string }>).map((f) => [f.name, f.id]));
  return { fields, rows: (await p.owner.get(`/projects/${p.id}/rows`)).body.rows };
}

test('追加与按键更新：一个事务写入，只有变化的单元格版本加一', async () => {
  const appended = await importCsv(editorKey, 'name,score\na,1\nb,2\n', 'append');
  expect(appended.status).toBe(201);
  expect(appended.body.data).toMatchObject({
    imported: 2,
    inserted: 2,
    updated: 0,
    fieldsCreated: ['name', 'score'],
    errors: [],
    totalErrors: 0,
  });

  const upserted = await importCsv(editorKey, 'name,score\na,10\nc,3\n', 'upsert', 'name');
  expect(upserted.status).toBe(201);
  expect(upserted.body.data).toMatchObject({ inserted: 1, updated: 1, fieldsCreated: [] });

  const { fields, rows } = await table();
  const name = fields.get('name') as string;
  const score = fields.get('score') as string;
  const a = rows.find((r) => r[name] === 'a') as Record<string, string>;
  expect(a[score]).toBe('10');
  expect(rows.map((r) => r[name]).filter(Boolean)).toEqual(['a', 'b', 'c']);
  const probe = (fieldId: string, expectedVersion: number) =>
    p.owner.patch(`/projects/${p.id}/cells`, { rowId: a.id, fieldId, value: 'probe', expectedVersion });
  expect((await probe(name, 1)).status, 'unchanged key cell stays at version 1').toBe(200);
  expect((await probe(score, 2)).status, 'changed cell is at version 2').toBe(200);

  const history = await p.owner.get(`/projects/${p.id}/history?limit=1`);
  expect(history.body.items[0].actionLabel).toBe('API 导入数据: upsert 2 行');
});

test('替换只有 owner（D1）；同名字段保留 id，其余字段与全部行被替换', async () => {
  const refused = await importCsv(editorKey, 'name\nz\n', 'replace');
  expect(refused.status).toBe(403);
  expect(refused.body.error.code).toBe('FORBIDDEN');

  const before = await table();
  const replaced = await importCsv(ownerKey, 'name\nz\n', 'replace');
  expect(replaced.status).toBe(201);
  expect(replaced.body.data).toMatchObject({ inserted: 1, deletedRows: before.rows.length, fieldsCreated: [] });
  expect(replaced.body.data.historyEntryId).toBeUndefined();

  const after = await table();
  expect([...after.fields.keys()]).toEqual(['name']);
  expect(after.fields.get('name')).toBe(before.fields.get('name'));
  expect(after.rows.map((r) => r[after.fields.get('name') as string])).toEqual(['z']);
  const history = await p.owner.get(`/projects/${p.id}/history?limit=1`);
  expect(history.body.items[0].actionLabel).toBe('API 导入替换: 1 行');
});

test('一次导入只发布一次 data-imported 与 history-updated，都带执行者', async () => {
  const listener = await p.owner.listen(base, p.id);
  try {
    expect((await importCsv(editorKey, 'name\ny\n', 'append')).status).toBe(201);
    // A later event on the same stream: whatever the import published arrives before it
    expect((await p.owner.patch(`/projects/${p.id}`, { name: `api-v1-fence-${Date.now()}` })).status).toBe(200);
    await expect.poll(() => listener.events.some((e) => e.type === 'project-renamed')).toBe(true);

    const published = listener.events.filter((e) => e.type === 'data-imported' || e.type === 'history-updated');
    expect(published.map((e) => e.type).sort()).toEqual(['data-imported', 'history-updated']);
    for (const e of published) expect(e.payload.actorId).toBe(p.editor.userId);
  } finally {
    await listener.close();
  }
});

test('导入与持久锁：editor 改动他人锁定的格整次被拒，未改动的格不受影响；owner 的导入越过锁', async () => {
  expect((await importCsv(ownerKey, 'name,score\nk1,1\nk2,2\n', 'replace')).status).toBe(201);
  const { fields, rows } = await table();
  const name = fields.get('name') as string;
  const score = fields.get('score') as string;
  const rowOf = (key: string) => rows.find((r) => r[name] === key)?.id as string;
  const scores = async () => (await table()).rows.map((r) => [r[name], r[score]]);

  const lock = await p.owner.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: rowOf('k1') });
  expect(lock.status).toBeLessThan(300);
  try {
    const refused = await importCsv(editorKey, 'name,score\nk1,10\nk2,20\n', 'upsert', 'name');
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('CONFLICT');
    expect(refused.body.error.details.cells).toEqual([{ rowId: rowOf('k1'), fieldId: score }]);
    expect(await scores(), 'refused whole: k2 is not written either').toEqual([
      ['k1', '1'],
      ['k2', '2'],
    ]);

    const keyOnly = await importCsv(editorKey, 'name,score\nk1,1\nk2,20\n', 'upsert', 'name');
    expect(keyOnly.status, 'the locked row is matched but not changed').toBe(201);
    expect(await scores()).toEqual([
      ['k1', '1'],
      ['k2', '20'],
    ]);
  } finally {
    await p.owner.delete(`/projects/${p.id}/locks/${lock.body.id}`);
  }

  // Only owners can lock, so the lock in an owner's way is another owner's
  const members = `/projects/${p.id}/members`;
  expect((await p.owner.patch(members, { memberId: p.editor.userId, role: 'owner' })).status).toBe(200);
  const otherLock = await p.editor.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: rowOf('k2') });
  expect(otherLock.status).toBeLessThan(300);
  try {
    expect((await importCsv(ownerKey, 'name,score\nk2,99\n', 'upsert', 'name')).status).toBe(201);
    expect(await scores()).toEqual([
      ['k1', '1'],
      ['k2', '99'],
    ]);
    expect((await importCsv(ownerKey, 'name\nk3\n', 'replace')).status).toBe(201);
  } finally {
    await p.editor.delete(`/projects/${p.id}/locks/${otherLock.body.id}`);
    await p.owner.patch(members, { memberId: p.editor.userId, role: 'editor' });
  }
});

test('成员与状态经核心：已是成员的跳过，未注册的邮箱返回 USER_NOT_FOUND', async () => {
  const v1 = (method: string, path: string, data: unknown) =>
    ctx
      .fetch(`/api/v1/projects/${p.id}${path}`, {
        method,
        headers: { Authorization: `Bearer ${ownerKey}`, 'Idempotency-Key': randomUUID() },
        data,
      })
      .then(async (res) => ({ status: res.status(), body: await res.json() }));

  const members = await v1('POST', '/members', { members: [{ email: ACCOUNTS.viewerC.email, role: 'viewer' }] });
  expect(members.status).toBe(200);
  expect(members.body.data).toEqual({ added: 0, skipped: 1 });
  const unknown = await v1('POST', '/members', { members: [{ email: 'nobody@test.local', role: 'viewer' }] });
  expect(unknown.body.error.code).toBe('USER_NOT_FOUND');

  const status = await v1('PATCH', '/status', { status: 'completed' });
  expect(status.status).toBe(200);
  expect(status.body.data).toMatchObject({ id: p.id, status: 'completed', completedBy: p.owner.userId });
  await v1('PATCH', '/status', { status: 'active' });
});
