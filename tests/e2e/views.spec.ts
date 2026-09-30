import { expect, test } from '@playwright/test';
import { activate, signIn } from './fixtures';

// Core flow 2 of 7: create a project and switch between the three views.
test('创建项目并切换构建、审阅、分析三个视图', async ({ page }) => {
  await signIn(page);
  const name = `门禁新建-${Date.now()}`;

  await page.getByRole('button', { name: '新建项目' }).first().click();
  await page.getByPlaceholder('项目名称...').fill(name);
  await page.getByRole('button', { name: '创建', exact: true }).click();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  // Each view is recognised by a control that only it renders.
  // A new project has no rows yet, so Review shows its empty state instead of the canvas.
  await page.getByRole('button', { name: '审阅', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '分享', exact: true }).or(page.getByText('No data available')),
  ).toBeVisible();

  // Keyboard activation: at 1440x900 the support button covers part of the 分析 tab and
  // swallows pointer clicks. That defect is pinned separately in known-defects.spec.ts.
  await activate(page.getByRole('button', { name: '分析', exact: true }));
  await expect(page.getByRole('button', { name: '添加图表' }).or(page.getByText('暂无数据可视化'))).toBeVisible();

  await page.getByRole('button', { name: '构建', exact: true }).click();
  await expect(page.getByRole('button', { name: '添加字段' })).toBeVisible();
});
