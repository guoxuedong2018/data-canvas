import { type Page, expect, test } from '@playwright/test';
import { DEMO_PROJECT, activate, openProject, signIn } from '../e2e/fixtures';

// Visual baselines (DC_P2_01_QUALITY_GATES, T5): the login page and the three views of
// the seeded demo project, which no flow edits. Fonts render differently per OS, so
// baselines are stored per platform (snapshotPathTemplate in playwright.config.ts).
// Updating a baseline needs a before/after comparison in the pull request and the
// user's confirmation.

const stable = async (page: Page) => {
  await page.addStyleTag({
    content:
      '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }',
  });
  await page.evaluate(() => document.fonts.ready);
};

test('登录页', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await stable(page);
  await expect(page.getByRole('dialog')).toHaveScreenshot('login-dialog.png');
});

test.describe('演示项目的三个视图', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await openProject(page, DEMO_PROJECT);
  });

  test('构建', async ({ page }) => {
    await expect(page.getByRole('gridcell', { name: '样例 甲', exact: true })).toBeVisible();
    await stable(page);
    await expect(page).toHaveScreenshot('build.png', { mask: [page.getByRole('button', { name: '账号菜单' })] });
  });

  test('审阅', async ({ page }) => {
    await page.getByRole('button', { name: '审阅', exact: true }).click();
    await expect(page.getByText('1 / 3')).toBeVisible();
    await stable(page);
    await expect(page).toHaveScreenshot('review.png', { mask: [page.getByRole('button', { name: '账号菜单' })] });
  });

  test('分析', async ({ page }) => {
    await activate(page.getByRole('button', { name: '分析', exact: true }));
    await expect(page.getByRole('button', { name: '添加图表' })).toBeVisible();
    await stable(page);
    await expect(page).toHaveScreenshot('visualize.png', { mask: [page.getByRole('button', { name: '账号菜单' })] });
  });
});
