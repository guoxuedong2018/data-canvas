import { expect, test } from '@playwright/test';
import { ACCOUNTS, cell, flowProject, openEditor, openProject, signIn } from './fixtures';

// Core flow 7 of 7: two people on the same cell see the lock and the new value live.
test('两个浏览器上下文编辑同一单元格，看到锁与实时更新', async ({ browser }) => {
  const project = flowProject('collab');
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const a = await contextA.newPage();
  const b = await contextB.newPage();
  try {
    await signIn(a, ACCOUNTS.ownerA);
    await signIn(b, ACCOUNTS.editorB);
    await openProject(a, project);
    await openProject(b, project);

    const target = (await cell(a, '样例 丙').count())
      ? '样例 丙'
      : await a
          .getByRole('gridcell', { name: /^协作-/ })
          .first()
          .innerText();
    const editor = await openEditor(a, target);

    // B sees who holds the cell before anything is written.
    await expect(b.getByRole('gridcell', { name: new RegExp(ACCOUNTS.ownerA.name) })).toBeVisible({ timeout: 10_000 });

    const next = `协作-${Date.now()}`;
    await editor.fill(next);
    await editor.press('Enter');

    // ...and the committed value arrives without a reload.
    await expect(cell(b, next).or(b.getByRole('gridcell', { name: new RegExp(next) }))).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
