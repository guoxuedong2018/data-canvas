import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { cell, flowProject, openProject, signIn } from './fixtures';

// Core flow 4 of 7: import a CSV, export the project, and get the same values back.
test('导入 CSV 再导出 Excel，往返一致', async ({ page }, testInfo) => {
  const project = flowProject('import');
  await signIn(page);
  await openProject(page, project);

  const stamp = Date.now();
  const rows = [
    ['名称', '金额'],
    [`导入-${stamp}-1`, '11'],
    [`导入-${stamp}-2`, '22'],
  ];
  const csv = rows.map((r) => r.join(',')).join('\n');

  await page.getByRole('button', { name: '导入数据', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: '选择 Excel 或 CSV 文件' }).click();
  await (await chooser).setFiles({ name: 'gates.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
  await dialog.getByRole('button', { name: '导入数据', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(cell(page, rows[1][0])).toBeVisible({ timeout: 15_000 });
  await expect(cell(page, rows[2][0])).toBeVisible();

  await page.getByRole('button', { name: '导出数据', exact: true }).click();
  const download = page.waitForEvent('download');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /导出 Excel/ })
    .click();
  const file = testInfo.outputPath('export.xlsx');
  await (await download).saveAs(file);

  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheet = book.worksheets[0];
  const header = (sheet.getRow(1).values as unknown[]).slice(1).map(String);
  const exported = [] as string[][];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    exported.push(rows[0].map((name) => String(row.getCell(header.indexOf(name) + 1).value ?? '')));
  });
  for (const name of rows[0]) expect(header).toContain(name);
  expect(exported).toEqual(rows.slice(1));
});
