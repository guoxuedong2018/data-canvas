import { type Locator, type Page, expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { DEMO_PROJECT, activate, openProject, signIn } from './fixtures';

// F3: the code behind Review, Visualize, the Markdown renderer, the Python editor, the
// AI panel and spreadsheet import loads on demand. On a throttled profile each of them
// shows a placeholder that fills the final box while it loads (never a blank area), and
// nothing moves when the content arrives (layout shift score 0). Chunks requested after
// the Build view is up are held back 800 ms so every placeholder is really on screen.
// Works on the demo project without saving anything.
//
// The score is judged at the precision Lighthouse and web-vitals report it (0.000). Two
// content-internal adjustments remain below that: CodeMirror re-measures its line height
// after mounting (~0.00016) and the review canvas re-measures its width (~0.000003).
// Both happen with or without lazy loading; eagerly loaded they fell inside the 500 ms
// after the click that the metric ignores. A placeholder of the wrong size scores 0.01+.

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 165,
    downloadThroughput: (9 * 1000 * 1000) / 8,
    uploadThroughput: (1.5 * 1000 * 1000) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

async function holdLateChunks(page: Page) {
  await page.route('**/_next/static/chunks/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
}

const layoutShift = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);

/** The placeholder shows at once, fills its container, and gives way to the content. */
async function expectPlaceholderThen(page: Page, content: Locator, shot: string) {
  const placeholder = page.locator('[aria-busy="true"]').first();
  await expect(placeholder.or(content)).toBeVisible({ timeout: 300 });
  await expect(placeholder).toBeVisible();
  const fills = await placeholder.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const parent = el.parentElement as HTMLElement;
    const style = getComputedStyle(parent);
    const contentWidth =
      parent.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    return Math.abs(box.width - contentWidth) <= 1 && box.height > 0;
  });
  expect(fills, 'the placeholder fills the width of its container').toBe(true);
  await test.info().attach(shot, { body: await page.screenshot(), contentType: 'image/png' });
  await expect(content).toBeVisible({ timeout: 30_000 });
}

test('限速下按需加载：每个加载过程都有占位，没有白屏，布局不位移', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean }>) {
        if (!entry.hadRecentInput) w.__cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await signIn(page);
  await throttle(page);
  await openProject(page, DEMO_PROJECT);
  await expect(page.getByRole('gridcell', { name: '样例 甲', exact: true })).toBeVisible({ timeout: 30_000 });
  await holdLateChunks(page);
  const before = await layoutShift(page);

  // Review, then the Markdown renderer inside it.
  await activate(page.getByRole('button', { name: '审阅', exact: true }));
  await expectPlaceholderThen(page, page.getByText('1 / 3'), 'review-placeholder');
  await expect(page.locator('strong', { hasText: '甲' }).first()).toBeVisible({ timeout: 30_000 });

  // Visualize.
  await activate(page.getByRole('button', { name: '分析', exact: true }));
  await expectPlaceholderThen(page, page.getByRole('button', { name: '添加图表' }), 'visualize-placeholder');

  // Python editor and AI panel of an unsaved draft workflow.
  await activate(page.getByRole('button', { name: '构建', exact: true }));
  await expect(page.getByRole('gridcell', { name: '样例 甲', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: '工作流', exact: true }).click();
  await page.getByRole('button', { name: '新建工作流' }).click();
  await expectPlaceholderThen(page, page.locator('.cm-editor'), 'python-editor-placeholder');
  await page.getByRole('button', { name: 'AI 助手' }).click();
  await expectPlaceholderThen(page, page.getByPlaceholder(/描述需求/), 'ai-panel-placeholder');
  await page.keyboard.press('Escape');

  const shift = (await layoutShift(page)) - before;
  await test.info().attach('layout-shift', { body: String(shift), contentType: 'text/plain' });
  expect(shift, 'layout shift while views and panels loaded, at 3 decimals').toBeLessThan(0.0005);

  // Spreadsheet import reads the file with xlsx, which loads on the first spreadsheet.
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Data').addRows([
    ['列甲', '列乙'],
    ['一', '二'],
  ]);
  const buffer = Buffer.from(await book.xlsx.writeBuffer());
  await page.getByRole('button', { name: '导入数据', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: '选择 Excel 或 CSV 文件' }).click();
  await (await chooser).setFiles({
    name: 'gates.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  });
  await expect(dialog.getByText('列甲').first()).toBeVisible({ timeout: 30_000 });
});
