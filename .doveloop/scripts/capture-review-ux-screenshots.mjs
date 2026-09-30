#!/usr/bin/env node
// Captures current-state screenshots for the review UX gap list (DC_P2_00_DESIGN_BASELINE, E1).
//
// Requires a running local instance at BASE_URL (default http://localhost:3100) backed by an isolated
// database, with the project created by import-human-baseline-task.mjs (extraction) and the one created by
// collect-engineering-baseline.mjs (phase2-baseline-300x60).
//
// Every shot opens a fresh tab: consecutive edits in one tab freeze the page (see baseline/engineering.md),
// and project pages ask for confirmation on unload after any interaction, so dialogs are accepted and recorded.
// To show that an edited cell carries no attribution, the script writes one value into the extraction project.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { launchChrome, openPage, waitFor, sleep, click, pressKey } from './lib/cdp.mjs';
import { resolveFeatureDir } from './lib/feature-dir.mjs';

const ROOT = process.cwd();
const BASE = process.env.BASE_URL || 'http://localhost:3100';
const OUT = join(ROOT, resolveFeatureDir('DC_P2_00_DESIGN_BASELINE', ROOT), 'screenshots');
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(chromePath)) throw new Error(`Chrome not found: ${chromePath}`);
mkdirSync(OUT, { recursive: true });

const login = await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@test.com', password: '123456' }) })).json();
const projects = await (await fetch(`${BASE}/api/projects`, { headers: { Authorization: `Bearer ${login.accessToken}` } })).json();
const list = Array.isArray(projects) ? projects : projects.projects || projects.data || [];
const byName = (n) => list.find((p) => p.name === n)?.id;
const extractionId = byName('human-baseline-extraction');
const tableId = byName('phase2-baseline-300x60');
if (!extractionId || !tableId) throw new Error(`projects not found: extraction=${extractionId} table=${tableId}`);
const user = { id: login.id, email: login.email, name: login.name, avatar: login.avatar, isAdmin: login.isAdmin };

const chrome = await launchChrome({ chromePath, port: 9555 });
const shots = [];
const dialogs = [];
const skipped = [];

async function withPage(label, fn) {
  const page = await openPage(chrome.port);
  const off = page.on('Page.javascriptDialogOpening', (p) => {
    dialogs.push({ during: label, type: p.type, message: p.message });
    page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  });
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Page.navigate', { url: `${BASE}/api/health` });
    await sleep(300);
    await page.evaluate(`localStorage.setItem('data_canvas_token', ${JSON.stringify(login.accessToken)}); localStorage.setItem('data_canvas_refresh_token', ${JSON.stringify(login.refreshToken)}); localStorage.setItem('data-canvas-user-session', ${JSON.stringify(JSON.stringify(user))}); true`);
    return await fn(page);
  } catch (error) {
    skipped.push({ step: label, reason: String(error.message || error).slice(0, 200) });
    return null;
  } finally {
    off();
    await page.closeTarget();
  }
}

const shot = async (page, file, gaps, note) => {
  await sleep(700);
  const s = await page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, file), Buffer.from(s.data, 'base64'));
  shots.push({ file, gaps, note });
};
const open = async (page, url, readyExpr) => {
  await page.send('Page.navigate', { url });
  const ready = await waitFor(page, readyExpr, { timeoutMs: 30000 });
  if (ready === null) throw new Error(`page not ready: ${url}`);
  await sleep(500);
};
const tableReady = (tag) => `[...document.querySelectorAll('.rdg-cell')].some((c) => (c.textContent || '').includes(${JSON.stringify(tag)})) || null`;
const rectOf = (page, expr) => page.evaluate(`(() => { const e = (${expr}); if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => (e.innerText || e.textContent || '').trim() === ${JSON.stringify(text)} && e.getBoundingClientRect().width > 0)`;
const cellIn = (rowTag, header) => `(() => {
  const h = [...document.querySelectorAll('[role="columnheader"]')].find((x) => (x.textContent || '').trim().endsWith(${JSON.stringify(header)}));
  const col = h && h.getAttribute('aria-colindex');
  const row = [...document.querySelectorAll('.rdg-row')].find((r) => (r.textContent || '').includes(${JSON.stringify(rowTag)}));
  return col && row ? row.querySelector('[aria-colindex="' + col + '"]') : null;
})()`;
const hover = (page, p) => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });

// 1. Image field in the table
await withPage('media-image', async (page) => {
  await open(page, `${BASE}/${extractionId}?mode=build`, tableReady('EX-001'));
  await shot(page, '01-table-image-field.png', ['media-preview'], '抽取项目的构建视图：图片字段在单元格里显示为文件地址文本，没有缩略图。');
});

// 2. Markdown fields in the table
await withPage('media-markdown', async (page) => {
  await open(page, `${BASE}/${tableId}?mode=build`, tableReady('R001-F01'));
  await page.evaluate(`(() => { const g = document.querySelector('.rdg'); if (g) g.scrollLeft = g.scrollWidth; return true; })()`);
  await sleep(900);
  await shot(page, '02-table-markdown-field.png', ['media-preview'], '300×60 项目滚动到最右侧：Markdown 字段 F57–F60 在单元格中显示原始标记文本。');
});

// 3. Edit one extraction cell and commit it, then look at it from a fresh tab
const edited = await withPage('edit-cell', async (page) => {
  await open(page, `${BASE}/${extractionId}?mode=build`, tableReady('EX-001'));
  const target = await rectOf(page, cellIn('EX-001', '品牌'));
  if (!target) throw new Error('brand cell of EX-001 not found');
  await click(page, target.x, target.y);
  await sleep(200);
  await pressKey(page, { key: 'Enter', code: 'Enter', keyCode: 13 });
  await sleep(400);
  await page.send('Input.insertText', { text: '山川食品' });
  await sleep(300);
  await pressKey(page, { key: 'Enter', code: 'Enter', keyCode: 13 });
  await sleep(2500);
  return true;
});

await withPage('edited-cell-hover', async (page) => {
  await open(page, `${BASE}/${extractionId}?mode=build`, tableReady('EX-001'));
  const target = await rectOf(page, cellIn('EX-001', '品牌'));
  if (target) { await hover(page, target); await sleep(1500); }
  await shot(page, '03-edited-cell-hover.png', ['attribution-old-value'], `EX-001 的品牌刚被写入“山川食品”${edited ? '' : '（写入步骤失败，见 skipped）'}：悬停时没有写入人、运行、时间或旧值，单元格上也没有任何标记。`);
});

// 4. History drawer after the edit
await withPage('history', async (page) => {
  await open(page, `${BASE}/${extractionId}?mode=build`, tableReady('EX-001'));
  const btn = await rectOf(page, byText('button', '历史'));
  if (!btn) throw new Error('history button not found');
  await click(page, btn.x, btn.y);
  await sleep(1500);
  await shot(page, '04-history-drawer.png', ['attribution-old-value', 'run-revert'], '历史抽屉：只有导入这类批量操作及其快照回滚，刚才的单元格修改没有记录，也没有按一次运行整体撤销的入口。');
});

// 5. Filter popover
await withPage('filter', async (page) => {
  await open(page, `${BASE}/${tableId}?mode=build`, tableReady('R001-F01'));
  const btn = await rectOf(page, byText('button', 'Filter'));
  if (!btn) throw new Error('filter button not found');
  await click(page, btn.x, btn.y);
  await sleep(1000);
  await shot(page, '05-filter-popover.png', ['filter-by-run'], '筛选面板：只能按字段值筛选，没有按写入人、按一次运行或按最近被 agent 修改筛选。');
});

// 6. Column header and field configuration
await withPage('column-header', async (page) => {
  await open(page, `${BASE}/${tableId}?mode=build`, tableReady('R001-F01'));
  const headerExpr = `[...document.querySelectorAll('[role="columnheader"]')].find((x) => (x.textContent || '').trim().endsWith('F03'))`;
  const header = await rectOf(page, headerExpr);
  if (!header) throw new Error('column header F03 not found');
  await click(page, header.x, header.y);
  await sleep(800);
  const config = await rectOf(page, `${headerExpr}?.querySelector('[title="配置字段"]')`);
  if (!config) throw new Error('field config button not found in header F03');
  await click(page, config.x, config.y);
  await sleep(1200);
  await shot(page, '06-field-config-panel.png', ['column-stats', 'conditional-format'], '列头只提供“配置字段”入口，打开后是字段类型与选项配置：没有分布、空值数、唯一值数等列统计，也没有条件格式。');
});

// 7. Row index column
await withPage('row-index', async (page) => {
  await open(page, `${BASE}/${tableId}?mode=build`, tableReady('R001-F01'));
  const idx = await rectOf(page, `[...document.querySelectorAll('.rdg-row')][2]?.querySelector('[aria-colindex="2"]')`);
  if (idx) { await hover(page, idx); await sleep(1000); }
  await shot(page, '07-row-index.png', ['row-drag-sort', 'row-detail'], '悬停第 3 行的行号：只出现“在此行下方插入新行”按钮；点击行号会切到审阅视图，但表格内没有行详情侧栏，也没有行拖拽手柄（只有列头可拖拽）。');
});

// 8. Context menu on a cell
await withPage('cell-context-menu', async (page) => {
  await open(page, `${BASE}/${tableId}?mode=build`, tableReady('R001-F01'));
  const cell = await rectOf(page, `[...document.querySelectorAll('.rdg-cell')].find((c) => (c.textContent || '').includes('R003-F02'))`);
  if (!cell) throw new Error('cell R003-F02 not found');
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cell.x, y: cell.y, button: 'right', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cell.x, y: cell.y, button: 'right', clickCount: 1 });
  await sleep(1000);
  await shot(page, '08-cell-context-menu.png', ['attribution-old-value', 'row-detail'], '在单元格上右键后的现状：没有查看修改记录、旧值或打开行详情的入口。');
});

// 9. Review canvas
await withPage('review-canvas', async (page) => {
  await open(page, `${BASE}/${extractionId}?mode=review`, `document.querySelector('img') ? true : null`);
  await shot(page, '09-review-canvas.png', ['review-diff', 'media-preview'], '审阅画布的默认布局：逐条查看记录，不区分由谁写入的字段，不显示与旧值的差异，也不能逐字段回退；经 API v1 创建的图片字段没有设置图片组件，画布里同样显示为地址文本。');
});

await chrome.close();
writeFileSync(join(OUT, 'index.json'), `${JSON.stringify({
  capturedAt: new Date().toISOString(),
  baseUrl: BASE,
  viewport: '1440x900',
  projects: { extraction: 'human-baseline-extraction', table: 'phase2-baseline-300x60' },
  sideEffects: ['在 human-baseline-extraction 项目 EX-001 的品牌字段写入“山川食品”，用于展示修改后无署名'],
  dialogs,
  skipped,
  shots,
}, null, 2)}\n`);
console.log(JSON.stringify({ shots: shots.map((s) => s.file), dialogs: dialogs.length, skipped }));
if (skipped.length) process.exitCode = 1;
