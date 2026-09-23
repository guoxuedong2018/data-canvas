import { expect, test, type Page } from '@playwright/test';
import { flowProject, openProject, signIn } from './fixtures';

const cardBox = async (page: Page, title: string) =>
  page.getByText(title, { exact: true }).first().boundingBox();

/** The card's position once react-grid-layout has finished snapping it to the grid. */
async function settledBox(page: Page, title: string) {
  let previous = '';
  for (let i = 0; i < 20; i++) {
    const box = JSON.stringify(await cardBox(page, title));
    if (box === previous) return box;
    previous = box;
    await page.waitForTimeout(150);
  }
  throw new Error(`the ${title} card never stopped moving`);
}

// Core flow 5 of 7: step through records in Review and keep the layout across a reload.
test('审阅视图逐条切换，布局刷新后保持', async ({ page }) => {
  const project = flowProject('review');
  await signIn(page);
  await openProject(page, project);
  await page.getByRole('button', { name: '审阅', exact: true }).click();

  await expect(page.getByText('1 / 3')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByPlaceholder('Enter text...').first()).toHaveValue('样例 甲');

  await page.getByRole('button', { name: '下一条' }).click();
  await expect(page.getByText('2 / 3')).toBeVisible();
  await expect(page.getByPlaceholder('Enter text...').first()).toHaveValue('样例 乙');

  await page.getByRole('button', { name: '上一条' }).click();
  await expect(page.getByText('1 / 3')).toBeVisible();

  // Drag the 金额 card to the right of 名称, let the one-second autosave run, and read the
  // position back after a reload.
  const before = await cardBox(page, '金额');
  if (!before) throw new Error('the 金额 card is not on the canvas');
  // Cards move only by the 24px strip along their top edge, just above the title.
  const grip = { x: before.x + 40, y: before.y - 10 };
  await page.mouse.move(before.x, before.y);
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(grip.x + step * 30, grip.y - step * 25);
  }
  await page.mouse.up();
  const arranged = await settledBox(page, '金额');
  expect(arranged).not.toBe(JSON.stringify(before));
  await page.waitForTimeout(1_500);

  await page.reload();
  await page.getByRole('button', { name: '审阅', exact: true }).click();
  await expect(page.getByText('1 / 3')).toBeVisible({ timeout: 15_000 });
  expect(await settledBox(page, '金额')).toBe(arranged);
});
