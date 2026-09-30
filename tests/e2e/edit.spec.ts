import { expect, test } from '@playwright/test';
import { cell, editCell, flowProject, openProject, signIn } from './fixtures';

// Core flow 3 of 7: edit a cell in Build and find it again after a reload.
test('构建视图编辑单元格，刷新后值仍在', async ({ page }) => {
  const project = flowProject('edit');
  await signIn(page);
  await openProject(page, project);

  // The value is unique per run, so --repeat-each never reads a stale success.
  const original = (await cell(page, '样例 甲').count())
    ? '样例 甲'
    : await page
        .getByRole('gridcell', { name: /^编辑-/ })
        .first()
        .innerText();
  const next = `编辑-${Date.now()}`;
  await editCell(page, original, next);

  await page.reload();
  await expect(cell(page, next)).toBeVisible({ timeout: 15_000 });
});
