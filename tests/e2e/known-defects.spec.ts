import { type Page, expect, test } from '@playwright/test';
import {
  addWidget,
  cell,
  choose,
  editCell,
  flowProject,
  openAnalysis,
  openEditor,
  openProject,
  signIn,
} from './fixtures';

// Known product defects, asserted as the correct behaviour and marked as expected to
// fail. When a defect is fixed the test starts passing, Playwright reports an
// unexpected pass, and the gate fails until the marker is removed. Each one has a
// control test below that exercises the same controls without the defect's trigger,
// so a broken selector cannot masquerade as the known failure.
//
// Several tests below share the defects project. They sit in one group that runs in
// order: a project update from one (B2 adds a chart) reloads the rows under another
// (the table tests), which on 2026-09-26 turned B3 into a flaky A1 failure.

test.describe('已知缺陷（预期失败）', () => {
  test('B1：1440×900 下分析标签不被“支持”按钮遮挡，可以直接点击', async ({ page }) => {
    test.fail(true, 'found 2026-09-24 by 01: the support button overlaps the 分析 tab and intercepts pointer events');
    await signIn(page);
    await openProject(page, flowProject('viz'));
    await page.getByRole('button', { name: '分析', exact: true }).click({ timeout: 5_000 });
    await expect(page.getByRole('button', { name: '添加图表' })).toBeVisible();
  });
});

test.describe('已知缺陷的对照组', () => {
  test('B1 对照：键盘可以切到分析视图', async ({ page }) => {
    await signIn(page);
    await openProject(page, flowProject('viz'));
    const tab = page.getByRole('button', { name: '分析', exact: true });
    await tab.focus();
    await tab.press('Enter');
    await expect(page.getByRole('button', { name: '添加图表' })).toBeVisible();
  });
});

// 00 recorded A1 (the Build table stops responding on the third consecutive edit
// cycle) with its own CDP harness. With real browser input it reproduces neither on
// the current build nor on the build before 01's scaffold cleanup (checked 2026-09-24),
// so it is kept as a regression guard with 00's protocol instead of an expected failure.
test('A1 回归：300×60 项目里同一标签页连续编辑 5 次，页面始终响应', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await openProject(page, { id: 'seed-project-perf', name: 'phase2-baseline-300x60' });
  for (let round = 1; round <= 5; round++) {
    await page
      .getByRole('gridcell', { name: /^R\d{3}-F02 / })
      .nth(round)
      .click();
    await page.keyboard.press('Enter');
    const editor = page.locator('textarea:focus');
    await expect(editor).toBeVisible({ timeout: 10_000 });
    await editor.type('x');
    await page.keyboard.press('Escape');
    const answered = await Promise.race([
      page.evaluate(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 10_000)),
    ]);
    expect(answered, `the page stopped answering after edit round ${round}`).toBe(true);
  }
  await expect(page.getByRole('gridcell', { name: /^R\d{3}-F02 / }).first()).toBeVisible();
});

test.describe('defects 项目（按顺序运行）', () => {
  test.describe.configure({ mode: 'default' });

  test('B2：改完图表字段立即点“完成”，改动也会保留', async ({ page }) => {
    test.fail(
      true,
      'found 2026-09-24 by 01: WidgetConfigPanel loses a change when 完成 is clicked within its 300 ms autosave debounce',
    );
    await openAnalysis(page, 'defects');
    await addWidget(page, 'KPI 卡片');
    await choose(page, '选择字段', '金额');
    await page.getByRole('button', { name: '完成', exact: true }).click();
    await expect(page.getByText('请配置数据字段')).toHaveCount(0, { timeout: 3_000 });
  });

  // Typing in a cell and pressing Esc, then saving another cell within 5 s: the save
  // refreshes the rows and the cancelled text comes back in the first cell. It is
  // never saved, so the page now disagrees with the server and with other users.
  test('B3：按 Esc 取消的输入，不会在保存别的单元格后重新出现', async ({ page }) => {
    test.fail(
      true,
      'found 2026-09-26 by 01: TextEditor records every keystroke as an optimistic update and keeps it when the edit is cancelled; the next rows update within 5 s overlays the cancelled text (mergeExternalData)',
    );
    await cancelThenSaveAnother(page, 'x');
  });

  test('B3 对照：不输入就按 Esc，再保存别的单元格，原值不变', async ({ page }) => {
    await cancelThenSaveAnother(page, '');
  });

  // Keeps the small-project editor path covered.
  test('A1 回归：小项目连续编辑两次后表格仍能响应', async ({ page }) => {
    await signIn(page);
    await openProject(page, flowProject('defects'));
    for (let round = 1; round <= 2; round++) {
      const editor = await openEditor(page, '样例 乙');
      await editor.type('x');
      await page.keyboard.press('Escape');
    }
    // Responsiveness, checked on a cell the rounds did not touch: whether the cancelled
    // text shows up again in 样例 乙 is B3's question, not this one's.
    await openEditor(page, '样例 丙');
    await page.keyboard.press('Escape');
    await expect(cell(page, '样例 丙')).toBeVisible();
  });
});

async function cancelThenSaveAnother(page: Page, typed: string) {
  await signIn(page);
  await openProject(page, flowProject('defects'));
  const editor = await openEditor(page, '样例 乙');
  if (typed) await editor.type(typed);
  await page.keyboard.press('Escape');
  await expect(cell(page, '样例 乙')).toBeVisible();
  try {
    await editCell(page, '样例 丙', '样例 丙*');
    await expect(cell(page, '样例 乙')).toBeVisible({ timeout: 2_000 });
  } finally {
    // Put the other cell back so repeated runs start from the seeded values.
    await editCell(page, '样例 丙*', '样例 丙');
  }
}
