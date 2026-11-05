import { type APIRequestContext, expect, test } from '@playwright/test';
import { type TestProject, fileContext, makeProject } from './helpers';

// AI and Python results are written through the operations core (DC_P2_02 T4). Only the
// Python route runs here: without an executor it answers with mock results. The AI route
// is checked up to authorization only, so no model is ever called.

let ctx: APIRequestContext;
let p: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'execute', 2);
});

test.afterAll(async () => {
  await p?.remove();
  await ctx?.dispose();
});

const python = (fieldId: string, rowIds: string[]) => ({
  projectId: p.id,
  fieldId,
  rowIds,
  config: { code: 'def main(input):\n    return {"result": "ok"}', inputVariables: [] },
  mode: 'run',
  stream: false,
});

test('Python 结果经核心写入：版本递增；被他人锁定的行标记为失败', async () => {
  const fieldId = (await p.owner.post(`/projects/${p.id}/fields`, { name: 'python-out' })).body.fieldId;
  const [free, locked] = p.rowIds;
  const lock = await p.owner.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: locked });
  expect(lock.status).toBeLessThan(300);
  try {
    const res = await p.editor.post('/execute/python', python(fieldId, [free, locked]));
    expect(res.status).toBe(200);
    const byRow = new Map(
      (res.body.results as Array<{ rowId: string; success: boolean; output?: string; error?: string }>).map((r) => [
        r.rowId,
        r,
      ]),
    );
    expect(byRow.get(free)?.success).toBe(true);
    expect(byRow.get(locked)).toMatchObject({ success: false, error: 'Cell is locked' });

    const rows = (await p.owner.get(`/projects/${p.id}/rows`)).body.rows as Array<Record<string, string>>;
    expect(rows.find((r) => r.id === free)?.[fieldId]).toBe(byRow.get(free)?.output);
    expect(rows.find((r) => r.id === locked)?.[fieldId]).toBe('');
    const probe = await p.owner.patch(`/projects/${p.id}/cells`, {
      rowId: free,
      fieldId,
      value: 'probe',
      expectedVersion: 2,
    });
    expect(probe.status, 'empty cell at version 1, the result made it 2').toBe(200);
  } finally {
    await p.owner.delete(`/projects/${p.id}/locks/${lock.body.id}`);
  }
});

test('Python 流式执行：被他人锁定的行以 row_error 返回、不写入，成功与失败计数随之修正', async () => {
  const fieldId = (await p.owner.post(`/projects/${p.id}/fields`, { name: 'python-stream' })).body.fieldId;
  const [free, locked] = p.rowIds;
  const lock = await p.owner.post(`/projects/${p.id}/locks`, { lockType: 'row', targetId: locked });
  expect(lock.status).toBeLessThan(300);
  try {
    const res = await p.editor.stream('/execute/python', { ...python(fieldId, [free, locked]), stream: true });
    expect(res.status).toBe(200);
    const rowEvent = (rowId: string) =>
      res.events.find((e) => e.type.startsWith('row_') && e.type !== 'row_start' && e.data.rowId === rowId);
    expect(rowEvent(free)?.type).toBe('row_complete');
    expect(rowEvent(locked)).toMatchObject({ type: 'row_error', data: { rowId: locked, error: 'Cell is locked' } });
    expect(rowEvent(locked)?.data.output).toBeUndefined();
    expect(res.events.at(-1)).toMatchObject({ type: 'complete', data: { completed: 1, failed: 1, total: 2 } });

    const rows = (await p.owner.get(`/projects/${p.id}/rows`)).body.rows as Array<Record<string, string>>;
    expect(rows.find((r) => r.id === free)?.[fieldId]).toBe(rowEvent(free)?.data.output);
    expect(rows.find((r) => r.id === locked)?.[fieldId]).toBe('');
  } finally {
    await p.owner.delete(`/projects/${p.id}/locks/${lock.body.id}`);
  }
});

test('查看者不能执行 Python 或 AI 字段', async () => {
  expect((await p.viewer.post('/execute/python', python(p.fieldId, p.rowIds))).status).toBe(403);
  const ai = await p.viewer.post('/execute/ai', {
    projectId: p.id,
    fieldId: p.fieldId,
    rowIds: p.rowIds,
    config: { userPromptTemplate: 'x' },
    mode: 'test',
  });
  expect(ai.status).toBe(403);
});
