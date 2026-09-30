import { type APIRequestContext, expect, test } from '@playwright/test';
import { type Client, type TestProject, fileContext, makeProject } from './helpers';

// Import, rollback and recovery on the server, row by row (DC_P2_02 F5, T4, T5).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'import', 3);
  other = await makeProject(ctx, 'import-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

const base = () => `/projects/${p.id}`;

async function rows(client: Client, projectId: string): Promise<Array<Record<string, string>>> {
  return (await client.get(`/projects/${projectId}/rows`)).body.rows;
}

async function fields(client: Client, projectId: string): Promise<Array<{ id: string; name: string }>> {
  return (await client.get(`/projects/${projectId}`)).body.fields;
}

async function latestHistory(client: Client) {
  const list = await client.get(`${base()}/history?limit=1`);
  return list.body.items[0] as { id: string; actionType: string; actionLabel: string };
}

async function writeCell(rowId: string, fieldId: string, value: string): Promise<number> {
  const res = await p.owner.patch(`${base()}/cells`, { rowId, fieldId, value });
  expect(res.status).toBe(200);
  return res.body.cell.version;
}

test('导入按行比较：保留的行与字段原地更新，未变的单元格版本不变；导入前的项目可回滚', async () => {
  const [keep, change, drop] = p.rowIds;
  const keepVersion = await writeCell(keep, p.fieldId, 'same');
  const changeVersion = await writeCell(change, p.fieldId, 'old');
  await writeCell(drop, p.fieldId, 'dropped');
  const before = await rows(p.owner, p.id);

  const imported = await p.owner.post(`${base()}/import`, {
    fields: [
      { id: p.fieldId, name: 'renamed', type: 'text', componentType: 'input' },
      { id: 'imp-field', name: 'added', type: 'text', componentType: 'input' },
    ],
    rows: [
      { id: change, [p.fieldId]: 'new', 'imp-field': 'x' },
      { id: keep, [p.fieldId]: 'same' },
      { id: 'imp-row', [p.fieldId]: 'fresh' },
    ],
  });
  expect(imported.status).toBe(200);
  expect(imported.body).toEqual({ success: true, rowCount: 3, fieldCount: 2 });

  expect((await rows(p.owner, p.id)).map((r) => r.id)).toEqual([change, keep, 'imp-row']);
  expect((await fields(p.owner, p.id)).map((f) => [f.id, f.name])).toEqual([
    [p.fieldId, 'renamed'],
    ['imp-field', 'added'],
  ]);
  const cell = (rowId: string, expectedVersion: number) =>
    p.owner.patch(`${base()}/cells`, { rowId, fieldId: p.fieldId, value: 'probe', expectedVersion });
  expect((await cell(keep, keepVersion)).status, 'unchanged cell keeps its version').toBe(200);
  expect((await cell(change, changeVersion + 1)).status, 'changed cell version + 1').toBe(200);

  const entry = await latestHistory(p.owner);
  expect(entry).toMatchObject({ actionType: 'batch_update', actionLabel: '导入数据: 3 行, 2 列' });
  const snapshot = (await p.owner.get(`${base()}/history?historyId=${entry.id}`)).body.snapshot;
  expect(snapshot.type).toBe('full_snapshot');
  expect(snapshot.data).toEqual(before);

  const restored = await p.owner.post(`${base()}/history/${entry.id}/restore`);
  expect(restored.status).toBe(200);
  expect(restored.body).toEqual({ success: true, kind: 'rollback' });
  expect(await rows(p.owner, p.id)).toEqual(before);
  expect((await fields(p.owner, p.id)).map((f) => f.id)).toEqual([p.fieldId]);
  expect((await latestHistory(p.owner)).actionLabel).toBe('回滚至: 导入数据: 3 行, 2 列');
});

test('找回被删除的行回到原位置；找回被删除的字段带回整列的值', async () => {
  const order = (await rows(p.owner, p.id)).map((r) => r.id);
  const target = order[1];
  await writeCell(target, p.fieldId, 'come back');
  expect((await p.owner.delete(`${base()}/rows`, { rowIds: [target] })).status).toBe(200);
  const rowEntry = await latestHistory(p.owner);
  const recovered = await p.owner.post(`${base()}/history/${rowEntry.id}/restore`);
  expect(recovered.body).toEqual({ success: true, kind: 'recover' });
  const after = await rows(p.owner, p.id);
  expect(after.map((r) => r.id)).toEqual(order);
  expect(after[1][p.fieldId]).toBe('come back');

  const fieldId = (await p.owner.post(`${base()}/fields`, { name: 'temporary' })).body.fieldId;
  await writeCell(order[0], fieldId, 'column value');
  expect((await p.owner.delete(`${base()}/fields`, { fieldId })).status).toBe(200);
  const fieldEntry = await latestHistory(p.owner);
  expect((await p.owner.post(`${base()}/history/${fieldEntry.id}/restore`)).status).toBe(200);
  expect((await fields(p.owner, p.id)).map((f) => f.id)).toContain(fieldId);
  expect((await rows(p.owner, p.id))[0][fieldId]).toBe('column value');
});

test('导入与回滚只有 owner；不可恢复与不属于本项目的记录被拒绝', async () => {
  const importBody = { fields: [{ id: p.fieldId, name: 'x' }], rows: [] };
  expect((await p.editor.post(`${base()}/import`, importBody)).status).toBe(403);
  const entry = await latestHistory(p.owner);
  expect((await p.editor.post(`${base()}/history/${entry.id}/restore`)).status).toBe(403);

  await p.owner.patch(`${base()}/status`, { status: 'completed' });
  await p.owner.patch(`${base()}/status`, { status: 'active' });
  const statusEntry = await latestHistory(p.owner);
  const notRestorable = await p.owner.post(`${base()}/history/${statusEntry.id}/restore`);
  expect(notRestorable.status).toBe(400);
  expect(notRestorable.body.error).toBe('此记录仅供查看，不包含可恢复的数据');

  expect((await p.owner.post(`${base()}/history/missing-entry/restore`)).status).toBe(404);
  const otherEntry = (await other.owner.get(`/projects/${other.id}/history?limit=1`)).body.items[0];
  if (otherEntry) expect((await p.owner.post(`${base()}/history/${otherEntry.id}/restore`)).status).toBe(404);
});

test('导入里别的项目的 id 被拒绝，重复的行 id 返回 400', async () => {
  const foreignRow = await p.owner.post(`${base()}/import`, {
    fields: [{ id: p.fieldId, name: 'x' }],
    rows: [{ id: other.rowIds[0] }],
  });
  expect(foreignRow.status).toBe(403);
  const foreignField = await p.owner.post(`${base()}/import`, { fields: [{ id: other.fieldId, name: 'x' }], rows: [] });
  expect(foreignField.status).toBe(403);
  const dup = await p.owner.post(`${base()}/import`, {
    fields: [{ id: p.fieldId, name: 'x' }],
    rows: [{ id: 'dup' }, { id: 'dup' }],
  });
  expect(dup.status).toBe(400);
});

test('整项目 PATCH 只接受元数据', async () => {
  const renamed = await p.editor.patch(base(), { name: 'renamed-project' });
  expect(renamed.status).toBe(200);
  expect(renamed.body.name).toBe('renamed-project');
  expect((await p.owner.patch(base(), { name: 'x', fields: [] })).status).toBe(400);
  expect((await p.owner.patch(base(), { data: [] })).status).toBe(400);
  expect((await p.viewer.patch(base(), { name: 'nope' })).status).toBe(403);
});
