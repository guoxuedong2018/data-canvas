import { type APIRequestContext, expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { type TestProject, fileContext, makeProject } from './helpers';

// Exports are generated on the server (DC_P2_02 D2).

let ctx: APIRequestContext;
let p: TestProject;
let other: TestProject;

test.beforeAll(async ({ baseURL }) => {
  ctx = await fileContext(baseURL);
  p = await makeProject(ctx, 'export', 3);
  other = await makeProject(ctx, 'export-other', 1, { members: false });
});

test.afterAll(async () => {
  await p?.remove();
  await other?.remove();
  await ctx?.dispose();
});

async function sheet(body: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(new Uint8Array(body).buffer);
  const rows: string[][] = [];
  workbook.worksheets[0].eachRow((row) => {
    rows.push((row.values as unknown[]).slice(1).map((v) => String(v ?? '')));
  });
  return rows;
}

test('导出 Build 视图给定的行：表头为字段名，按项目顺序，指派人显示为成员名', async () => {
  const assignee = (await p.owner.post(`/projects/${p.id}/fields`, { name: '负责人', type: 'assignee' })).body.fieldId;
  const [first, , third] = p.rowIds;
  await p.owner.patch(`/projects/${p.id}/cells/batch`, {
    updates: [
      { rowId: first, fieldId: p.fieldId, value: 'one' },
      { rowId: third, fieldId: p.fieldId, value: 'three' },
      { rowId: third, fieldId: assignee, value: p.editor.userId },
    ],
  });
  const fieldName = (await p.owner.get(`/projects/${p.id}`)).body.fields[0].name as string;

  const res = await p.viewer.download(`/projects/${p.id}/export`, { rowIds: [third, first] });
  expect(res.status).toBe(200);
  expect(res.type).toContain('spreadsheetml');
  const rows = await sheet(res.body);
  expect(rows[0]).toEqual([fieldName, '负责人']);
  expect(rows.slice(1).map((r) => r[0])).toEqual(['one', 'three']);
  expect(rows[2][1]).not.toBe(p.editor.userId);
  expect(rows[2][1]).toBeTruthy();
  expect(rows).toHaveLength(3);
});

test('不带行 id 时导出全部行；非成员不能导出', async () => {
  const res = await p.owner.download(`/projects/${p.id}/export`, {});
  expect((await sheet(res.body)).length).toBe(1 + p.rowIds.length);
  expect((await other.editor.download(`/projects/${other.id}/export`, {})).status).toBe(403);
});
