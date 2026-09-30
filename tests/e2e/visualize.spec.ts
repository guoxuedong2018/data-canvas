import { expect, test } from '@playwright/test';
import { activate, addWidget, choose, openAnalysis } from './fixtures';

// Core flow 6 of 7: build a KPI card and a bar chart in Visualize; both survive a reload.
test('分析视图新建 KPI 与柱状图，刷新后仍在', async ({ page }) => {
  await openAnalysis(page, 'viz');

  await addWidget(page, 'KPI 卡片');
  await choose(page, '选择字段', '金额');
  // Wait for the panel's own autosave to reach the card before closing: closing
  // sooner loses the change, which is pinned as B2 in known-defects.spec.ts.
  await expect(page.getByText('请配置数据字段')).toHaveCount(0);
  await page.getByRole('button', { name: '完成', exact: true }).click();

  await addWidget(page, '柱状图');
  await choose(page, '选择分类字段', '状态');
  await choose(page, '选择数值字段', '金额');
  // The bar chart's category axis shows both status values.
  await expect(page.getByText('待审', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('已审', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '完成', exact: true }).click();

  // The board autosaves 1.5 s after the last change.
  await page.waitForTimeout(2_500);
  await page.reload();
  await activate(page.getByRole('button', { name: '分析', exact: true }));
  await expect(page.getByRole('button', { name: '配置' })).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByText('请配置数据字段')).toHaveCount(0);
  await expect(page.getByText('待审', { exact: true }).first()).toBeVisible();
});
