import { type APIRequestContext, expect, test } from '@playwright/test';
import { type Client, type TestProject, fileContext, makeProject } from './helpers';

// Cell writes through the operations core (DC_P2_02 F4, T4, T5).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'cells', 3);
  other = await makeProject(ctx, 'cells-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

const cellPath = () => `/projects/${p.id}/cells`;

async function readValue(
  client: Client,
  projectId: string,
  rowId: string,
  fieldId: string,
): Promise<string | undefined> {
  const res = await client.get(`/projects/${projectId}/rows`);
  expect(res.status).toBe(200);
  return (res.body.rows as Array<Record<string, string>>).find((r) => r.id === rowId)?.[fieldId];
}

test('每次写入版本号加一；不带期望版本照常成功', async () => {
  const rowId = p.rowIds[0];
  const first = await p.editor.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'one' });
  expect(first.status).toBe(200);
  expect(first.body.cell).toMatchObject({ rowId, fieldId: p.fieldId, value: 'one', version: 1 });
  const second = await p.editor.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'two' });
  expect(second.body.cell.version).toBe(2);
});

test('期望版本一致时写入，过期时 409 并返回当前值，不覆盖', async () => {
  const rowId = p.rowIds[1];
  const created = await p.owner.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'base', expectedVersion: 0 });
  expect(created.body.cell.version).toBe(1);
  const mine = await p.editor.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'editor', expectedVersion: 1 });
  expect(mine.status).toBe(200);
  expect(mine.body.cell.version).toBe(2);

  const stale = await p.owner.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'owner', expectedVersion: 1 });
  expect(stale.status).toBe(409);
  expect(stale.body.code).toBe('version_conflict');
  expect(stale.body.conflicts).toEqual([
    expect.objectContaining({ rowId, fieldId: p.fieldId, currentValue: 'editor', currentVersion: 2 }),
  ]);
  expect(await readValue(p.owner, p.id, rowId, p.fieldId)).toBe('editor');

  const again = await p.owner.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'x', expectedVersion: 0 });
  expect(again.status, 'expectedVersion 0 on an existing cell').toBe(409);
});

test('批量写入要么全部成功要么全部不写', async () => {
  const [a, b] = p.rowIds;
  const base = await p.owner.patch(`${cellPath()}/batch`, {
    updates: [
      { rowId: a, fieldId: p.fieldId, value: 'batch-a' },
      { rowId: b, fieldId: p.fieldId, value: 'batch-b' },
    ],
  });
  expect(base.status).toBe(200);
  const version = (rowId: string) => base.body.cells.find((c: { rowId: string }) => c.rowId === rowId).version;

  const mixed = await p.owner.patch(`${cellPath()}/batch`, {
    updates: [
      { rowId: a, fieldId: p.fieldId, value: 'new-a', expectedVersion: version(a) },
      { rowId: b, fieldId: p.fieldId, value: 'new-b', expectedVersion: version(b) - 1 },
    ],
  });
  expect(mixed.status).toBe(409);
  expect(mixed.body.conflicts.map((c: { rowId: string }) => c.rowId)).toEqual([b]);
  expect(await readValue(p.owner, p.id, a, p.fieldId)).toBe('batch-a');
});

test('数组值序列化为 JSON，不再变成 a,b', async () => {
  const rowId = p.rowIds[2];
  const res = await p.owner.patch(`${cellPath()}/batch`, {
    updates: [{ rowId, fieldId: p.fieldId, value: ['a', 'b'] }],
  });
  expect(res.status).toBe(200);
  expect(res.body.cells[0].value).toBe('["a","b"]');
});

test('查看者不能写；非成员不能写也不能读 metadata', async () => {
  const rowId = p.rowIds[0];
  const viewer = await p.viewer.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'nope' });
  expect(viewer.status).toBe(403);
  // B is not a member of `other`
  const stranger = await other.editor.patch(`/projects/${other.id}/cells`, {
    rowId: other.rowIds[0],
    fieldId: other.fieldId,
    value: 'nope',
  });
  expect(stranger.status).toBe(403);
});

test('跨项目的行与字段被拒绝，数据不变', async () => {
  const foreignRow = other.rowIds[0];
  const cell = await p.owner.patch(cellPath(), { rowId: foreignRow, fieldId: p.fieldId, value: 'x' });
  expect(cell.status).toBe(403);
  expect(cell.body.code).toBe('foreign_reference');
  const meta = await p.owner.patch(`${cellPath()}/metadata`, {
    rowId: foreignRow,
    fieldId: other.fieldId,
    metadata: { highlights: [] },
  });
  expect(meta.status).toBe(403);
  const read = await p.owner.get(`${cellPath()}/metadata?rowId=${foreignRow}&fieldId=${other.fieldId}`);
  expect(read.status).toBe(403);
});

test('持久锁挡住其他人的写入，锁的创建者仍可写', async () => {
  const rowId = p.rowIds[0];
  const lock = await p.owner.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: rowId });
  expect(lock.status).toBeLessThan(300);
  try {
    const blocked = await p.editor.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'blocked' });
    expect(blocked.status).toBe(423);
    expect(blocked.body.cells).toEqual([{ rowId, fieldId: p.fieldId }]);
    const own = await p.owner.patch(cellPath(), { rowId, fieldId: p.fieldId, value: 'owner-own-lock' });
    expect(own.status).toBe(200);
  } finally {
    await p.owner.delete(`/projects/${p.id}/locks/${lock.body.id}`);
  }
});

test('非法输入返回 400 与字段路径', async () => {
  const res = await p.owner.patch(cellPath(), { rowId: 42, fieldId: p.fieldId });
  expect(res.status).toBe(400);
  expect(res.body.issues).toEqual(expect.arrayContaining([expect.objectContaining({ path: 'rowId' })]));
});
