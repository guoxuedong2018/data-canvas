import { type APIRequestContext, expect, test } from '@playwright/test';
import { ACCOUNTS } from '../e2e/fixtures';
import { type Client, type TestProject, fileContext, makeProject } from './helpers';

// Field writes through the operations core (DC_P2_02 F4, T4, T5).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'fields', 2);
  other = await makeProject(ctx, 'fields-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

const fieldsPath = () => `/projects/${p.id}/fields`;

async function project(client: Client, id: string) {
  const res = await client.get(`/projects/${id}`);
  expect(res.status).toBe(200);
  return res.body as {
    fields: Array<{ id: string; name: string; width: number }>;
    views: Array<{ visibleFields: string[] }>;
  };
}

test('新增字段：服务端生成 id，所有视图可见，每行有空单元格', async () => {
  const res = await p.owner.post(fieldsPath(), { name: 'added', type: 'text', componentType: 'input' });
  expect(res.status).toBe(200);
  const { fieldId } = res.body;
  expect(res.body).toMatchObject({ success: true, skipped: false });

  const after = await project(p.owner, p.id);
  expect(after.fields.at(-1)).toMatchObject({ id: fieldId, name: 'added', width: 200 });
  for (const view of after.views) expect(view.visibleFields).toContain(fieldId);
  const rows = (await p.owner.get(`/projects/${p.id}/rows`)).body.rows as Array<Record<string, string>>;
  for (const row of rows) expect(row[fieldId]).toBe('');
});

test('重复请求同一个字段 id 不再写入；别的项目的字段 id 被拒绝', async () => {
  const fieldId = `apifield-${Date.now()}`;
  const once = await p.owner.post(fieldsPath(), { fieldId, name: 'once' });
  expect(once.body).toMatchObject({ fieldId, skipped: false });
  const twice = await p.owner.post(fieldsPath(), { fieldId, name: 'twice' });
  expect(twice.body).toMatchObject({ fieldId, skipped: true });
  expect((await project(p.owner, p.id)).fields.find((f) => f.id === fieldId)?.name).toBe('once');

  const foreign = await p.owner.post(fieldsPath(), { fieldId: other.fieldId, name: 'steal' });
  expect(foreign.status).toBe(403);
  expect(foreign.body.code).toBe('foreign_reference');
});

test('编辑者可以改字段配置，不能增删字段与调整顺序；查看者都不能（D1）', async () => {
  const update = await p.editor.patch(fieldsPath(), { fieldId: p.fieldId, width: 260 });
  expect(update.status).toBe(200);
  expect((await project(p.owner, p.id)).fields.find((f) => f.id === p.fieldId)?.width).toBe(260);

  expect((await p.viewer.patch(fieldsPath(), { fieldId: p.fieldId, width: 300 })).status).toBe(403);
  expect((await p.editor.post(fieldsPath(), { name: 'nope' })).status).toBe(403);
  expect((await p.editor.delete(fieldsPath(), { fieldId: p.fieldId })).status).toBe(403);
  expect((await p.editor.put(fieldsPath(), { fieldIds: [p.fieldId] })).status).toBe(403);
});

test('不能修改或删除别的项目的字段', async () => {
  const update = await p.owner.patch(fieldsPath(), { fieldId: other.fieldId, name: 'x' });
  expect(update.status).toBe(403);
  const del = await p.owner.delete(fieldsPath(), { fieldId: other.fieldId });
  expect(del.status).toBe(403);
  expect((await project(other.owner, other.id)).fields.map((f) => f.id)).toContain(other.fieldId);
});

test('调整顺序：列出的字段在前，漏掉的保持相对顺序；别的项目的字段被拒绝', async () => {
  const a = (await p.owner.post(fieldsPath(), { name: 'order-a' })).body.fieldId;
  const b = (await p.owner.post(fieldsPath(), { name: 'order-b' })).body.fieldId;
  const before = (await project(p.owner, p.id)).fields.map((f) => f.id);

  const res = await p.owner.put(fieldsPath(), { fieldIds: [b, a] });
  expect(res.status).toBe(200);
  const expected = [b, a, ...before.filter((id) => id !== a && id !== b)];
  expect(res.body.fieldIds).toEqual(expected);
  expect((await project(p.owner, p.id)).fields.map((f) => f.id)).toEqual(expected);

  expect((await p.owner.put(fieldsPath(), { fieldIds: [other.fieldId] })).status).toBe(403);
});

test('删除字段由服务端记录历史，带整列的值', async () => {
  const fieldId = (await p.owner.post(fieldsPath(), { name: 'doomed' })).body.fieldId;
  await p.owner.patch(`/projects/${p.id}/cells`, { rowId: p.rowIds[0], fieldId, value: 'keep-me' });

  const res = await p.owner.delete(fieldsPath(), { fieldId });
  expect(res.status).toBe(200);
  const after = await project(p.owner, p.id);
  expect(after.fields.map((f) => f.id)).not.toContain(fieldId);
  for (const view of after.views) expect(view.visibleFields).not.toContain(fieldId);

  const list = await p.owner.get(`/projects/${p.id}/history?limit=1`);
  expect(list.body.items[0]).toMatchObject({ actionType: 'delete_field', actionLabel: '删除字段: doomed' });
  const entry = await p.owner.get(`/projects/${p.id}/history?historyId=${list.body.items[0].id}`);
  expect(entry.body.snapshot).toMatchObject({
    type: 'affected_data',
    actionType: 'delete_field',
    affectedData: {
      field: { id: fieldId, name: 'doomed' },
      columnData: expect.arrayContaining([{ rowId: p.rowIds[0], value: 'keep-me' }]),
    },
  });
});

test('他人的持久锁挡住删除字段', async () => {
  // Only owners create locks: B joins `other` as a second owner to hold one
  const base = `/projects/${other.id}`;
  const joined = await other.owner.post(`${base}/members`, { userEmail: ACCOUNTS.editorB.email, role: 'owner' });
  expect(joined.status).toBeLessThan(300);
  const fieldId = (await other.owner.post(`${base}/fields`, { name: 'locked-column' })).body.fieldId;
  const lock = await other.editor.post(`${base}/locks`, { lockType: 'row', targetId: other.rowIds[0] });
  expect(lock.status).toBeLessThan(300);
  try {
    const blocked = await other.owner.delete(`${base}/fields`, { fieldId });
    expect(blocked.status).toBe(423);
    expect(blocked.body.cells).toEqual([{ rowId: other.rowIds[0], fieldId }]);
  } finally {
    await other.editor.delete(`${base}/locks/${lock.body.id}`);
  }
  expect((await other.owner.delete(`${base}/fields`, { fieldId })).status).toBe(200);
});

test('非法输入返回 400', async () => {
  expect((await p.owner.post(fieldsPath(), { type: 'text' })).status).toBe(400);
  const res = await p.owner.patch(fieldsPath(), { fieldId: p.fieldId, width: 'wide' });
  expect(res.status).toBe(400);
  expect(res.body.issues).toEqual([expect.objectContaining({ path: 'width' })]);
});
