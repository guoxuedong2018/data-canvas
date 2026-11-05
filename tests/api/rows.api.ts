import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { type Client, type TestProject, fileContext, makeProject } from './helpers';

// Row inserts and deletes through the operations core (DC_P2_02 F4, T4, T5).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'rows', 3);
  other = await makeProject(ctx, 'rows-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

const rowsPath = () => `/projects/${p.id}/rows`;
const newId = () => `apirow-${randomUUID()}`;

async function rowOrder(client: Client, projectId: string): Promise<Array<Record<string, string>>> {
  const res = await client.get(`/projects/${projectId}/rows`);
  expect(res.status).toBe(200);
  return res.body.rows;
}

test('批量插入到指定行之后，顺序正确，单元格版本从 1 开始', async () => {
  const [first, second] = p.rowIds;
  const ids = [newId(), newId(), newId()];
  const res = await p.editor.post(rowsPath(), {
    rows: ids.map((id, i) => ({ id, cells: [{ fieldId: p.fieldId, value: `inserted-${i}` }] })),
    afterRowId: first,
  });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ success: true, rowIds: ids, skipped: [] });

  const order = (await rowOrder(p.owner, p.id)).map((r) => r.id);
  expect(order.slice(order.indexOf(first), order.indexOf(first) + 5)).toEqual([first, ...ids, second]);

  const stale = await p.owner.patch(`/projects/${p.id}/cells`, {
    rowId: ids[0],
    fieldId: p.fieldId,
    value: 'next',
    expectedVersion: 1,
  });
  expect(stale.status).toBe(200);
  expect(stale.body.cell.version).toBe(2);
});

test('不带 id 时由服务端生成；重复请求同一个 id 不再写入', async () => {
  const generated = await p.owner.post(rowsPath(), { rows: [{ cells: [{ fieldId: p.fieldId, value: 'server-id' }] }] });
  expect(generated.status).toBe(200);
  const [serverId] = generated.body.rowIds;
  expect(serverId).toEqual(expect.any(String));
  const rows = await rowOrder(p.owner, p.id);
  expect(rows.at(-1)).toMatchObject({ id: serverId, [p.fieldId]: 'server-id' });

  const rowId = newId();
  const once = await p.owner.post(rowsPath(), { rowId, cells: [{ fieldId: p.fieldId, value: 'first' }] });
  expect(once.body).toMatchObject({ success: true, rowId, rowIds: [rowId], skipped: [] });
  const twice = await p.owner.post(rowsPath(), { rowId, cells: [{ fieldId: p.fieldId, value: 'second' }] });
  expect(twice.body).toMatchObject({ success: true, rowId, rowIds: [], skipped: [rowId] });
  expect((await rowOrder(p.owner, p.id)).find((r) => r.id === rowId)?.[p.fieldId]).toBe('first');
});

test('跨项目的行 id 与字段被拒绝；别的项目的 afterRowId 按追加处理', async () => {
  const foreignRow = await p.owner.post(rowsPath(), { rowId: other.rowIds[0] });
  expect(foreignRow.status).toBe(403);
  expect(foreignRow.body.code).toBe('foreign_reference');

  const foreignField = await p.owner.post(rowsPath(), {
    rows: [{ cells: [{ fieldId: other.fieldId, value: 'x' }] }],
  });
  expect(foreignField.status).toBe(403);

  const appended = await p.owner.post(rowsPath(), { rows: [{}], afterRowId: other.rowIds[0] });
  expect(appended.status).toBe(200);
  expect((await rowOrder(p.owner, p.id)).at(-1)?.id).toBe(appended.body.rowIds[0]);
});

test('编辑者可以增删行，查看者不能（D1）', async () => {
  const viewerAdd = await p.viewer.post(rowsPath(), { rows: [{}] });
  expect(viewerAdd.status).toBe(403);
  const added = await p.editor.post(rowsPath(), { rows: [{}] });
  expect(added.status).toBe(200);
  const [rowId] = added.body.rowIds;
  const viewerDelete = await p.viewer.delete(rowsPath(), { rowIds: [rowId] });
  expect(viewerDelete.status).toBe(403);
  const deleted = await p.editor.delete(rowsPath(), { rowIds: [rowId] });
  expect(deleted.status).toBe(200);
  expect(deleted.body).toMatchObject({ success: true, deleted: [rowId], skipped: 0 });
});

test('删除由服务端记录历史，快照带原位置，可按原位置找回', async () => {
  const ids = [newId(), newId()];
  await p.owner.post(rowsPath(), {
    rows: ids.map((id) => ({ id, cells: [{ fieldId: p.fieldId, value: `doomed-${id}` }] })),
    afterRowId: p.rowIds[0],
  });
  const before = (await rowOrder(p.owner, p.id)).map((r) => r.id);

  const res = await p.owner.delete(rowsPath(), { rowIds: [ids[1], ids[0], 'missing-row'] });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ deleted: ids, skipped: 1 });
  const after = (await rowOrder(p.owner, p.id)).map((r) => r.id);
  expect(after).not.toContain(ids[0]);
  expect(after).not.toContain(ids[1]);

  const list = await p.owner.get(`/projects/${p.id}/history?limit=1`);
  expect(list.body.items[0]).toMatchObject({ actionType: 'delete_row', actionLabel: '批量删除 2 行' });
  const entry = await p.owner.get(`/projects/${p.id}/history?historyId=${list.body.items[0].id}`);
  expect(entry.body.snapshot).toMatchObject({
    type: 'affected_data',
    actionType: 'delete_row',
    affectedData: {
      rowIds: ids,
      rowIndices: ids.map((id) => before.indexOf(id)),
      rowsData: ids.map((id) => ({ id, [p.fieldId]: `doomed-${id}` })),
    },
    fields: [expect.objectContaining({ id: p.fieldId })],
  });
});

test('不能删除别的项目的行；持久锁挡住他人的删除', async () => {
  const foreign = await p.owner.delete(rowsPath(), { rowIds: [other.rowIds[0]] });
  expect(foreign.status).toBe(403);
  expect(foreign.body.code).toBe('foreign_reference');
  expect((await rowOrder(other.owner, other.id)).map((r) => r.id)).toContain(other.rowIds[0]);

  const rowId = p.rowIds[2];
  const lock = await p.owner.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: rowId });
  expect(lock.status).toBeLessThan(300);
  try {
    const blocked = await p.editor.delete(rowsPath(), { rowIds: [rowId] });
    expect(blocked.status).toBe(423);
    expect(blocked.body.rows).toEqual([rowId]);
    expect((await rowOrder(p.owner, p.id)).map((r) => r.id)).toContain(rowId);
  } finally {
    await p.owner.delete(`/projects/${p.id}/locks/${lock.body.id}`);
  }
});

test('非法输入返回 400', async () => {
  const empty = await p.owner.delete(rowsPath(), { rowIds: [] });
  expect(empty.status).toBe(400);
  const dup = await p.owner.post(rowsPath(), { rows: [{ id: 'same-id' }, { id: 'same-id' }] });
  expect(dup.status).toBe(400);
});
