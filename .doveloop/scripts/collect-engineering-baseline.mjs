#!/usr/bin/env node
// Phase-2 engineering baseline collector (DC_P2_00_DESIGN_BASELINE, acceptance F1).
//
// Usage:
//   node .doveloop/scripts/collect-engineering-baseline.mjs [--skip-build] [--skip-perf]
//        [--samples 12] [--warmups 2] [--compare <engineering.json>] [--out <dir>] [--render-only]
//
// Environment for the performance section:
//   BASELINE_DATABASE_URL  isolated database (never the working database)
//   JWT_SECRET             shared by the Next.js app and the WebSocket server
//   CHROME_PATH            defaults to the macOS Google Chrome location
//   APP_PORT / WS_PORT     default 3100 / 3001 (the client falls back to ws://localhost:3001)
//
// The "static" section must be byte-identical across reruns on the same commit;
// --compare exits non-zero when it is not. Timings live outside "static".
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { cpus, totalmem, platform, release, arch } from 'node:os';
import { join, relative, dirname, resolve, basename } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createContext, runInContext } from 'node:vm';
import { launchChrome, openPage, waitFor, pressKey, click, sleep } from './lib/cdp.mjs';
import { summarize, prng } from './lib/stats.mjs';
import { resolveFeatureDir } from './lib/feature-dir.mjs';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const OUT_DIR = option('--out', null) ?? `${resolveFeatureDir('DC_P2_00_DESIGN_BASELINE', ROOT)}/baseline`;
const SAMPLES = Number(option('--samples', '12'));
const WARMUPS = Number(option('--warmups', '2'));
const GIANT_FILES = [
  'src/components/CanvasView.tsx',
  'src/lib/store.ts',
  'src/components/widgets/MarkdownWidget.tsx',
  'src/components/visualize/WidgetConfigPanel.tsx',
  'src/components/FieldConfigPanel.tsx',
  'src/lib/collaborationManager.ts',
];
const commands = [];
const cleanups = [];
const WATCHDOG_MIN = Number(option('--watchdog-min', '20'));

function sh(cmd, argv, { env = {}, purpose, record = true } = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, argv, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  const entry = { command: [cmd, ...argv].join(' '), purpose, exitCode: res.status };
  if (record) commands.push(entry);
  return { ...res, durationMs: Date.now() - started, entry };
}

function countLines(file) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  return text.length === 0 ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

function walk(dir, predicate, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, predicate, acc);
    else if (predicate(p)) acc.push(p);
  }
  return acc;
}

// ---------------------------------------------------------------- static ---
function collectTypecheck() {
  const res = sh('./node_modules/.bin/tsc', ['--noEmit'], { purpose: 'TypeScript 类型检查' });
  const out = `${res.stdout}${res.stderr}`;
  return { command: res.entry.command, exitCode: res.status, errorCount: (out.match(/error TS\d+/g) || []).length };
}

function collectBiome() {
  // The summary reporter of Biome 1.9.4 lists only part of the rules and its per-rule counts vary
  // between runs, so counts come from the JSON reporter, one entry per diagnostic.
  const res = sh('./node_modules/.bin/biome', ['check', 'src', 'server', 'scripts', '--reporter=json', '--max-diagnostics=100000'], { purpose: 'Biome 静态检查按规则计数（JSON 报告逐条统计）' });
  const start = res.stdout.indexOf('{');
  const parsed = start >= 0 ? JSON.parse(res.stdout.slice(start)) : { summary: {}, diagnostics: [] };
  const rules = {};
  for (const d of parsed.diagnostics) {
    const r = (rules[d.category] ||= { total: 0, errors: 0, warnings: 0, infos: 0 });
    r.total += 1;
    if (d.severity === 'error' || d.severity === 'fatal') r.errors += 1;
    else if (d.severity === 'warning') r.warnings += 1;
    else r.infos += 1;
  }
  const summary = parsed.summary || {};
  const sortedRules = Object.fromEntries(Object.entries(rules).sort(([a], [b]) => a.localeCompare(b)));
  return {
    command: res.entry.command,
    exitCode: res.status,
    biomeVersion: spawnSync('./node_modules/.bin/biome', ['--version'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().replace(/^Version:\s*/, ''),
    filesChecked: (summary.changed ?? 0) + (summary.unchanged ?? 0),
    errors: summary.errors ?? null,
    warnings: summary.warnings ?? null,
    diagnosticsNotPrinted: summary.diagnosticsNotPrinted ?? null,
    rules: sortedRules,
  };
}
function collectSourceSizes() {
  const giantFiles = GIANT_FILES.map((file) => ({ file, lines: countLines(file) }));
  const all = walk(join(ROOT, 'src'), (p) => /\.(ts|tsx)$/.test(p)).map((p) => ({ file: relative(ROOT, p), lines: countLines(relative(ROOT, p)) }));
  all.sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
  return { giantFiles, sourceFileCount: all.length, sourceLineCount: all.reduce((n, f) => n + f.lines, 0), largestSourceFiles: all.slice(0, 10) };
}

let buildDurationMs = null;
function collectBuild(skip) {
  let build = { skipped: true };
  if (!skip) {
    const res = sh('npm', ['run', 'build'], { env: { NEXT_TELEMETRY_DISABLED: '1' }, purpose: 'Next.js 生产构建' });
    const out = `${res.stdout}\n${res.stderr}`;
    const routes = [...out.matchAll(/^[┌├└]\s+([○ƒ●◐λ])\s+(\S+)/gm)].map((m) => ({ route: m[2], kind: m[1] === '○' ? 'static' : 'dynamic' }));
    build = {
      skipped: false,
      command: res.entry.command,
      exitCode: res.status,
      bundler: /Turbopack/.test(out) ? 'turbopack' : 'webpack',
      typeValidationSkipped: /Skipping validation of types/.test(out),
      routeCount: routes.length,
      pageRoutes: routes.filter((r) => !r.route.startsWith('/api/')),
    };
    buildDurationMs = res.durationMs;
  }
  return build;
}

function collectFirstLoadJs() {
  const next = join(ROOT, '.next');
  const manifest = JSON.parse(readFileSync(join(next, 'build-manifest.json'), 'utf8'));
  const rootMain = manifest.rootMainFiles || [];
  const pageManifests = walk(join(next, 'server/app'), (p) => p.endsWith('page_client-reference-manifest.js'));
  const sizeOf = (file) => { const buf = readFileSync(join(next, file)); return { raw: buf.length, gzip: gzipSync(buf, { level: 9 }).length }; };
  const routes = pageManifests.map((file) => {
    const ctx = {}; ctx.globalThis = ctx; createContext(ctx); runInContext(readFileSync(file, 'utf8'), ctx);
    const key = Object.keys(ctx.__RSC_MANIFEST)[0];
    const entry = ctx.__RSC_MANIFEST[key].entryJSFiles || {};
    const files = [...new Set([...rootMain, ...Object.values(entry).flat()])].sort();
    let raw = 0; let gzip = 0;
    for (const f of files) { const s = sizeOf(f); raw += s.raw; gzip += s.gzip; }
    return { route: key.replace(/\/page$/, '') || '/', files: files.length, rawBytes: raw, gzipBytes: gzip };
  }).sort((a, b) => a.route.localeCompare(b.route));
  const chunks = readdirSync(join(next, 'static/chunks')).filter((f) => f.endsWith('.js')).map((f) => ({ file: `static/chunks/${f}`, ...sizeOf(`static/chunks/${f}`) }));
  chunks.sort((a, b) => b.raw - a.raw || a.file.localeCompare(b.file));
  return {
    method: '按 .next/server/app/**/page_client-reference-manifest.js 的 entryJSFiles 与 build-manifest.json 的 rootMainFiles 去重求和；不含仅供旧浏览器加载的 polyfill；gzip 为 level 9。',
    routes,
    clientChunks: { count: chunks.length, totalRawBytes: chunks.reduce((n, c) => n + c.raw, 0), totalGzipBytes: chunks.reduce((n, c) => n + c.gzip, 0), largest: chunks.slice(0, 5).map((c) => ({ file: c.file, rawBytes: c.raw, gzipBytes: c.gzip })) },
  };
}

// ------------------------------------------------------------ performance ---
const FIELD_PLAN = [
  ...Array.from({ length: 40 }, (_, i) => ({ type: 'text', index: i + 1 })),
  ...Array.from({ length: 12 }, (_, i) => ({ type: 'number', index: 41 + i })),
  ...Array.from({ length: 4 }, (_, i) => ({ type: 'url', index: 53 + i })),
  ...Array.from({ length: 4 }, (_, i) => ({ type: 'markdown', index: 57 + i })),
].map((f) => ({ ...f, name: `F${String(f.index).padStart(2, '0')}` }));
const DATASET = { rows: 300, fields: FIELD_PLAN.length, seed: 20260915, projectName: 'phase2-baseline-300x60' };
const WORDS = ['数据', '画布', '审核', '标注', '样本', '规则', '批次', '字段', '记录', '结果', '质检', '清洗'];

function datasetCsv() {
  const rand = prng(DATASET.seed);
  const esc = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [FIELD_PLAN.map((f) => f.name).join(',')];
  for (let r = 1; r <= DATASET.rows; r++) {
    const row = FIELD_PLAN.map((f) => {
      const tag = `R${String(r).padStart(3, '0')}-${f.name}`;
      if (f.type === 'number') return String(Math.round(rand() * 100000) / 100);
      if (f.type === 'url') return `https://example.com/${tag.toLowerCase()}`;
      if (f.type === 'markdown') return `**${tag}** ${WORDS[Math.floor(rand() * WORDS.length)]}`;
      return `${tag} ${WORDS[Math.floor(rand() * WORDS.length)]}${WORDS[Math.floor(rand() * WORDS.length)]}`;
    });
    lines.push(row.map(esc).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function startProcess(cmd, argv, env, label) {
  const child = spawn(cmd, argv, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const log = [];
  const push = (chunk) => { log.push(chunk.toString()); if (log.length > 400) log.shift(); };
  child.stdout.on('data', push); child.stderr.on('data', push);
  const alive = () => { try { process.kill(-child.pid, 0); return true; } catch { return false; } };
  const stop = async () => {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { return; }
    for (let i = 0; i < 20 && alive(); i++) await sleep(100);
    if (alive()) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }
  };
  return { child, label, log, stop };
}

async function waitHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { const res = await fetch(url); if (res.status < 500) return true; } catch { /* not ready */ }
    await sleep(500);
  }
  return false;
}

async function api(base, path, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  return json;
}

function findString(value, predicate) {
  if (typeof value === 'string') return predicate(value) ? value : null;
  if (value && typeof value === 'object') for (const v of Object.values(value)) { const hit = findString(v, predicate); if (hit) return hit; }
  return null;
}

async function prepareDataset(base) {
  const login = await api(base, '/api/auth/login', { method: 'POST', body: { email: 'a@test.com', password: '123456' } });
  const jwt = login.accessToken;
  const listed = await api(base, '/api/v1/projects', { token: await ensureApiKey(base, jwt) });
  const apiKey = await ensureApiKey(base, jwt);
  const projects = Array.isArray(listed?.data) ? listed.data : (listed?.data?.items || []);
  let project = projects.find((p) => p.name === DATASET.projectName);
  if (!project) {
    const created = await api(base, '/api/v1/projects', { method: 'POST', token: apiKey, headers: { 'Idempotency-Key': `baseline-create-${DATASET.seed}` }, body: { name: DATASET.projectName, owners: [login.email], fields: FIELD_PLAN.map((f) => ({ name: f.name, type: f.type })) } });
    const id = created?.data?.id || created?.id;
    const form = new FormData();
    form.append('file', new Blob([datasetCsv()], { type: 'text/csv' }), 'baseline-300x60.csv');
    form.append('mode', 'append');
    form.append('createFields', 'false');
    await api(base, `/api/v1/projects/${id}/data/import`, { method: 'POST', token: apiKey, headers: { 'Idempotency-Key': `baseline-import-${DATASET.seed}` }, body: form });
    project = { id, name: DATASET.projectName };
  }
  const integrity = await verifyDataset(base, apiKey, project.id);
  return { login, projectId: project.id, integrity };
}

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) { if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Compares the stored project with the generated CSV and restores it with a replace import when
// any cell differs, so every run measures exactly the generated dataset.
async function verifyDataset(base, apiKey, projectId) {
  const expected = parseCsv(datasetCsv());
  const header = expected[0];
  const exportRows = async () => {
    const res = await fetch(`${base}/api/v1/projects/${projectId}/data/export?format=csv`, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) throw new Error(`导出数据集失败：${res.status}`);
    const rows = parseCsv(await res.text());
    const idx = header.map((name) => rows[0].indexOf(name));
    if (idx.some((i) => i < 0)) throw new Error('导出结果缺少数据集字段');
    return rows.slice(1).filter((r) => r.length > 1).map((r) => idx.map((i) => r[i] ?? ''));
  };
  const diff = (actual) => {
    const want = new Map(expected.slice(1).map((r) => [r[0], r]));
    let mismatchedCells = Math.abs(actual.length - (expected.length - 1)) * header.length;
    for (const r of actual) {
      const w = want.get(r[0]);
      if (!w) { mismatchedCells += header.length; continue; }
      for (let i = 0; i < header.length; i++) if (w[i] !== r[i]) mismatchedCells += 1;
    }
    return mismatchedCells;
  };
  const before = diff(await exportRows());
  let repaired = false;
  if (before > 0) {
    const form = new FormData();
    form.append('file', new Blob([datasetCsv()], { type: 'text/csv' }), 'baseline-300x60.csv');
    form.append('mode', 'replace');
    form.append('createFields', 'false');
    await api(base, `/api/v1/projects/${projectId}/data/import`, { method: 'POST', token: apiKey, headers: { 'Idempotency-Key': `baseline-repair-${Date.now()}` }, body: form });
    repaired = true;
  }
  const after = repaired ? diff(await exportRows()) : 0;
  if (after > 0) throw new Error(`数据集修复后仍有 ${after} 个单元格与生成数据不一致`);
  return { mismatchedCellsBeforeRun: before, repairedWithReplaceImport: repaired, verifiedCells: (expected.length - 1) * header.length };
}

let cachedKey = null;
async function ensureApiKey(base, jwt) {
  if (cachedKey) return cachedKey;
  const created = await api(base, '/api/v1/auth/keys', { method: 'POST', token: jwt, body: { name: 'phase2-baseline', expiresInDays: 7 } });
  cachedKey = created?.data?.key || created?.data?.plaintext || findString(created, (s) => /^[a-z]{2,4}_[A-Za-z0-9]{16,}$/.test(s));
  if (!cachedKey) throw new Error('API key plaintext not found in create response');
  return cachedKey;
}

const READY_SCRIPT = `(() => {
  const isReactManaged = (el) => Object.keys(el).some((k) => k.startsWith('__reactFiber'));
  const check = () => {
    if (window.__dcReady) return;
    if (document.querySelectorAll('.rdg-row').length >= 10) {
      for (const c of document.querySelectorAll('.rdg-cell')) {
        if (c.textContent && c.textContent.includes('R001-F01') && isReactManaged(c)) {
          const nav = performance.getEntriesByType('navigation')[0];
          window.__dcReady = performance.now();
          window.__dcNav = nav ? { responseEnd: nav.responseEnd, domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd } : null;
          return;
        }
      }
    }
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
})();`;

// Picks the F02 cell of the n-th fully visible data row (wrapping around) and returns its
// centre and tag. Grid row order does not follow the R-number in the tag, so cells are chosen
// by on-screen position instead of by row number.
async function pickVisibleCell(page, ordinal, timeoutMs = 8000) {
  // .rdg-row uses display: contents and has no box of its own, so candidates are the F02 cells themselves.
  const expr = `(() => {
    const cells = [...document.querySelectorAll('.rdg-cell')]
      .map((cell) => ({ cell, tag: ((cell.textContent || '').match(/R\\d{3}-F02/) || [])[0], box: cell.getBoundingClientRect() }))
      .filter(({ tag, box }) => tag && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth)
      .sort((a, b) => a.box.top - b.box.top);
    if (cells.length < 2) return null;
    const { box, tag } = cells[${ordinal} % cells.length];
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, tag, visibleRows: cells.length };
  })()`;
  return waitFor(page, expr, { timeoutMs, intervalMs: 100 });
}

async function measurePerformance() {
  const dbUrl = process.env.BASELINE_DATABASE_URL;
  if (!dbUrl) return { status: 'blocked', reason: '未设置 BASELINE_DATABASE_URL，拒绝在非隔离数据库上测量。' };
  const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chromePath)) return { status: 'blocked', reason: `找不到 Chrome：${chromePath}` };
  const appPort = Number(process.env.APP_PORT || 3100);
  const wsPort = Number(process.env.WS_PORT || 3001);
  const jwtSecret = process.env.JWT_SECRET || 'phase2-baseline-local-only';
  const base = `http://localhost:${appPort}`;
  const env = { DATABASE_URL: dbUrl, JWT_SECRET: jwtSecret, NEXT_TELEMETRY_DISABLED: '1' };
  const ws = startProcess('./node_modules/.bin/tsx', ['server/websocket-server.ts'], { ...env, WS_PORT: String(wsPort) }, 'websocket');
  const app = startProcess('./node_modules/.bin/next', ['start', '-p', String(appPort)], { ...env, NODE_ENV: 'production' }, 'next');
  cleanups.push(() => app.stop(), () => ws.stop());
  const watchdog = setTimeout(async () => {
    console.error(`[watchdog] performance section exceeded ${WATCHDOG_MIN} minutes; stopping child processes`);
    for (const fn of cleanups) { try { await fn(); } catch { /* ignore */ } }
    process.exit(4);
  }, WATCHDOG_MIN * 60000);
  commands.push({ command: `tsx server/websocket-server.ts (WS_PORT=${wsPort})`, purpose: '性能测量用 WebSocket 服务' });
  commands.push({ command: `next start -p ${appPort}`, purpose: '性能测量用生产服务' });
  let chrome = null;
  const failures = [];
  let currentStep = 'start';
  const step = (name) => { currentStep = name; if (process.env.DEBUG_BASELINE) console.error(`[step ${new Date().toISOString().slice(11, 19)}] ${name}`); };
  try {
    step('wait app health');
    if (!(await waitHttp(`${base}/api/health`, 60000))) throw new Error(`生产服务未就绪：${app.log.slice(-5).join('')}`);
    if (!(await waitHttp(`http://localhost:${wsPort}`, 30000))) throw new Error('WebSocket 服务未就绪');
    step('prepare dataset');
    const { login, projectId, integrity } = await prepareDataset(base);
    step('launch chrome');
    chrome = await launchChrome({ chromePath });
    cleanups.push(() => chrome.close());
    const freshPage = async ({ ready = false, cacheDisabled = false } = {}) => {
      const p = await openPage(chrome.port);
      await p.send('Page.enable'); await p.send('Runtime.enable'); await p.send('Network.enable');
      await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      if (ready) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: READY_SCRIPT });
      if (cacheDisabled) { await p.send('Network.clearBrowserCache'); await p.send('Network.setCacheDisabled', { cacheDisabled: true }); }
      return p;
    };
    step('navigate health and set session');
    const setup = await freshPage();
    await setup.send('Page.navigate', { url: `${base}/api/health` });
    await sleep(500);
    const user = { id: login.id, email: login.email, name: login.name, avatar: login.avatar, isAdmin: login.isAdmin };
    await setup.evaluate(`localStorage.setItem('data_canvas_token', ${JSON.stringify(login.accessToken)}); localStorage.setItem('data_canvas_refresh_token', ${JSON.stringify(login.refreshToken)}); localStorage.setItem('data-canvas-user-session', ${JSON.stringify(JSON.stringify(user))}); true`);
    await setup.closeTarget();
    const url = `${base}/${projectId}?mode=build`;

    step('first interactive loop');
    const firstInteractive = [];
    const navTimings = [];
    for (let i = 0; i < WARMUPS + SAMPLES; i++) {
      step(`first interactive sample ${i}`);
      const p = await freshPage({ ready: true, cacheDisabled: true });
      try {
        await p.send('Page.navigate', { url });
        const ready = await waitFor(p, 'window.__dcReady ?? null', { timeoutMs: 45000, intervalMs: 50 });
        if (ready === null) { failures.push({ metric: 'buildFirstInteractive', run: i, reason: '45 秒内未出现由 React 管理的首行数据' }); continue; }
        await sleep(1500);
        const nav = await p.evaluate(`(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { responseEnd: Math.round(n.responseEnd), domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), scriptTransferKB: Math.round(performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script').reduce((a, r) => a + (r.transferSize || 0), 0) / 1024) } : null; })()`);
        if (i >= WARMUPS) { firstInteractive.push(Math.round(ready * 10) / 10); navTimings.push(nav); }
      } finally { await p.closeTarget(); }
    }

    step('edit loop');
    const editOpen = [];
    const targets = [];
    const typing = [];
    const probe = `(() => { window.__probe = {}; const cap = (e) => { if (e.key === 'Enter') window.__probe.enterAt = e.timeStamp; if (e.key === 'x') window.__probe.keyAt = e.timeStamp; }; window.removeEventListener('keydown', window.__probeListener, true); window.__probeListener = cap; window.addEventListener('keydown', cap, true); return true; })()`;
    const openedExpr = `(() => { const a = document.activeElement; if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && window.__probe.enterAt) return new Promise((res) => requestAnimationFrame(() => res(performance.now() - window.__probe.enterAt))); return null; })()`;
    const typedExpr = `(() => { const a = document.activeElement; if (a && typeof a.value === 'string' && a.value.endsWith('x') && window.__probe.keyAt) return new Promise((res) => requestAnimationFrame(() => res(performance.now() - window.__probe.keyAt))); return null; })()`;
    // Each edit sample uses a fresh tab: consecutive edits in one tab degrade and are
    // measured separately as consecutiveEditStability.
    for (let i = 0; i < WARMUPS + SAMPLES; i++) {

      step(`edit sample ${i}`);
      const p = await freshPage({ ready: true });
      try {
        await p.send('Page.navigate', { url });
        const ready = await waitFor(p, 'window.__dcReady ?? null', { timeoutMs: 45000, intervalMs: 50 });
        if (ready === null) { failures.push({ metric: 'cellEdit', run: i, reason: '页面未就绪' }); continue; }
        const rect = await pickVisibleCell(p, 1 + i);
        if (!rect) { failures.push({ metric: 'cellEdit', run: i, reason: '8 秒内视口中没有可用的 F02 单元格' }); continue; }
        targets.push({ run: i, cell: rect.tag });
        await click(p, rect.x, rect.y);
        await sleep(150);
        await p.evaluate(probe);
        await pressKey(p, { key: 'Enter', code: 'Enter', keyCode: 13 });
        const opened = await waitFor(p, openedExpr, { timeoutMs: 10000, intervalMs: 10 });
        if (opened === null) { failures.push({ metric: 'cellEditOpen', run: i, reason: '10 秒内编辑器未获得焦点' }); continue; }
        await pressKey(p, { key: 'x', code: 'KeyX', text: 'x', keyCode: 88 });
        const typed = await waitFor(p, typedExpr, { timeoutMs: 5000, intervalMs: 5 });
        if (typed === null) failures.push({ metric: 'cellTypingFeedback', run: i, reason: '5 秒内输入字符未渲染' });
        if (i >= WARMUPS) { editOpen.push(Math.round(opened * 10) / 10); if (typed !== null) typing.push(Math.round(typed * 10) / 10); }
        await pressKey(p, { key: 'Escape', code: 'Escape', keyCode: 27 });
        await sleep(200);
      } catch (err) {
        failures.push({ metric: 'cellEdit', run: i, reason: String(err.message || err).slice(0, 160) });
      } finally { await p.closeTarget(); }
    }

    step('consecutive edit stability');
    const CYCLES = 5;
    const stability = { cycles: CYCLES, unresponsiveThresholdMs: 10000, results: [], hung: false, hungAtCycle: null };
    const probePage = await openPage(chrome.port);
    try {
      await probePage.send('Page.enable'); await probePage.send('Runtime.enable');
      await probePage.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await probePage.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await probePage.send('Page.navigate', { url });
      await waitFor(probePage, `[...document.querySelectorAll('.rdg-cell')].some((c) => (c.textContent || '').includes('R001-F01')) || null`, { timeoutMs: 45000 });
      for (let c = 0; c < CYCLES; c++) {

        const t0 = Date.now();
        let responsive = true;
        let r = null;
        try {
          r = await pickVisibleCell(probePage, 2 + c, 10000);
          if (!r) {
            // A page that stopped responding also makes the lookup fail; a CDP timeout here marks it as hung.
            await probePage.evaluate('1', stability.unresponsiveThresholdMs);
            throw new Error('10 秒内视口中没有可用的 F02 单元格');
          }
          await click(probePage, r.x, r.y); await sleep(150);
          await pressKey(probePage, { key: 'Enter', code: 'Enter', keyCode: 13 }); await sleep(300);
          await pressKey(probePage, { key: 'x', code: 'KeyX', text: 'x', keyCode: 88 }); await sleep(200);
          await pressKey(probePage, { key: 'Escape', code: 'Escape', keyCode: 27 }); await sleep(300);
          await probePage.evaluate('1', stability.unresponsiveThresholdMs);
        } catch (err) {
          const message = String(err.message || err);
          const timedOut = /CDP timeout|timed out/i.test(message);
          responsive = !timedOut;
          stability.results.push({ cycle: c, durationMs: Date.now() - t0, responsive, error: message.slice(0, 160) });
          if (timedOut) { stability.hung = true; stability.hungAtCycle = c; }
          break;
        }
        stability.results.push({ cycle: c, durationMs: Date.now() - t0, responsive, cell: r.tag });
      }
    } finally { await probePage.closeTarget(); }
    return {
      status: 'measured',
      environment: { chrome: chrome.version.Browser, mode: '无头模式，开启焦点模拟', viewport: '1440x900', deviceScaleFactor: 1, network: '本机回环，未节流', cpuThrottling: '无' },
      dataset: { ...DATASET, projectId, fieldTypes: { text: 40, number: 12, url: 4, markdown: 4 }, source: '脚本内确定性生成，seed 固定', integrity },
      protocol: {
        warmups: WARMUPS,
        samples: SAMPLES,
        buildFirstInteractive: '每次清空 HTTP 缓存并禁用缓存后导航到 /{projectId}?mode=build；从导航开始计时，到表格至少渲染 10 行、出现首行 F01 的数据、且该单元格已由 React 管理为止。每次同时记录 Navigation Timing 与脚本传输量作对照。',
        server: 'next start 启动生产构建；next.config 为 standalone 输出，next start 会打印兼容性警告但正常提供服务，与容器内 standalone 服务的差异未测量。',
        target: '单元格按屏幕位置选取：第 n 次运行取视口内第 n+1 个完整可见、且含行列标签的 F02 单元格（超出数量时回绕），实际选中的单元格记录在 targets。只有完整可见的单元格才能保证点击落在目标上。',
        datasetIntegrity: '测量前导出项目数据与生成数据逐格比对，不一致时以 replace 模式重新导入，并在 dataset.integrity 中记录比对结果。',
        cellEditOpen: '选中 F02 列的单元格后按 Enter，从 keydown 事件到编辑器获得焦点后的下一帧。包含向 WebSocket 服务申请单元格锁的往返。',
        cellTypingFeedback: '编辑器获得焦点后按下 x，从 keydown 事件到输入框的值出现该字符后的下一帧。纯本地反馈，不含保存。每次测量后按 Escape 退出编辑。进入编辑与输入反馈的每个样本都先重新加载页面。',
        consecutiveEditStability: '在同一页面上连续做 5 次“单击、Enter、输入 x、Escape”，每次之后检查页面能否在 10 秒内响应一次求值；失去响应即记录并关闭该标签。',
        percentile: 'nearest-rank',
      },
      metrics: {
        buildFirstInteractive: { unit: 'ms', samples: firstInteractive, ...summarize(firstInteractive), navigationTimings: navTimings },
        cellEditOpen: { unit: 'ms', samples: editOpen, ...summarize(editOpen), targets },
        cellTypingFeedback: { unit: 'ms', samples: typing, ...summarize(typing) },
        consecutiveEditStability: stability,
      },
      failures,
    };
  } catch (error) {
    return { status: 'failed', reason: `[${currentStep}] ${String(error.message || error).slice(0, 500)}`, failures, logs: { next: app.log.slice(-8).join('').slice(-2000), websocket: ws.log.slice(-8).join('').slice(-2000) } };
  } finally {
    clearTimeout(watchdog);
    if (chrome) await chrome.close();
    await Promise.all([app.stop(), ws.stop()]);
  }
}

// ---------------------------------------------------------------- output ---
function fmtKB(bytes) { return `${(bytes / 1024).toFixed(1)} KB`; }

function renderMarkdown(report) {
  const s = report.static; const p = report.performance;
  const L = [
    '# 工程基线', '',
    '> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F1',
    `> 由 \`.doveloop/scripts/collect-engineering-baseline.mjs\` 生成；commit ${report.meta.commit}；分支 ${report.meta.branch}`,
    `> 产品代码是否有未提交改动：${report.meta.productCodeDirty ? '是' : '否'}`, '',
    '## 环境', '', '| 项 | 值 |', '| --- | --- |',
    ...Object.entries(report.environment).map(([k, v]) => `| ${k} | ${v} |`), '',
    '## 静态指标', '', '重跑脚本时本节数值必须完全一致，可用 `--compare` 校验。', '',
    '| 指标 | 数值 | 命令 |', '| --- | --- | --- |',
    `| tsc 错误数 | ${s.typecheck.errorCount}，退出码 ${s.typecheck.exitCode} | \`${s.typecheck.command}\` |`,
    `| Biome 错误数 | ${s.biome.errors}，警告 ${s.biome.warnings}，检查 ${s.biome.filesChecked} 个文件 | \`${s.biome.command}\` |`,
    `| src 下 TS/TSX 文件 | ${s.sources.sourceFileCount} 个，共 ${s.sources.sourceLineCount} 行 | 脚本内统计 |`,
    `| 构建 | 退出码 ${s.build.exitCode ?? '跳过'}，${s.build.bundler ?? ''}，跳过类型校验：${s.build.typeValidationSkipped ? '是' : '否'} | \`${s.build.command ?? '已跳过'}\` |`,
    `| 客户端 chunk | ${s.firstLoadJs.clientChunks.count} 个，原始 ${fmtKB(s.firstLoadJs.clientChunks.totalRawBytes)}，gzip ${fmtKB(s.firstLoadJs.clientChunks.totalGzipBytes)} | 构建产物统计 |`,
    '', '### 巨型文件行数', '', '| 文件 | 行数 |', '| --- | --- |', ...s.sources.giantFiles.map((f) => `| ${f.file} | ${f.lines} |`),
    '', '### 各页面路由首屏 JS', '', s.firstLoadJs.method, '', '| 路由 | 文件数 | 原始 | gzip |', '| --- | --- | --- | --- |',
    ...s.firstLoadJs.routes.map((r) => `| ${r.route} | ${r.files} | ${fmtKB(r.rawBytes)} | ${fmtKB(r.gzipBytes)} |`),
    '', '### 最大的客户端 chunk', '', '| 文件 | 原始 | gzip |', '| --- | --- | --- |',
    ...s.firstLoadJs.clientChunks.largest.map((c) => `| ${c.file} | ${fmtKB(c.rawBytes)} | ${fmtKB(c.gzipBytes)} |`),
    '', '### Biome 按规则计数', '', '| 规则 | 错误 | 警告 |', '| --- | --- | --- |',
    ...Object.entries(s.biome.rules).map(([rule, v]) => `| ${rule} | ${v.errors} | ${v.warnings} |`),
    '', '## 性能指标', '',
  ];
  if (p.status !== 'measured') {
    L.push(`状态：${p.status}。原因：${p.reason}`);
  } else {
    L.push('| 指标 | 样本数 | p50 | p95 | 最小 | 最大 |', '| --- | --- | --- | --- | --- | --- |');
    const names = { buildFirstInteractive: 'Build 首屏可交互', cellEditOpen: '进入单元格编辑，含锁往返', cellTypingFeedback: '单格输入反馈' };
    for (const [k, v] of Object.entries(p.metrics)) if (names[k]) L.push(`| ${names[k]} | ${v.count} | ${v.p50} ms | ${v.p95} ms | ${v.min} ms | ${v.max} ms |`);
    const st = p.metrics.consecutiveEditStability;
    if (st) {
      L.push('', '### 同页连续编辑稳定性', '', st.hung ? `结论：同一标签内第 ${st.hungAtCycle + 1} 次编辑循环时页面失去响应。` : `结论：${st.results.length} 次编辑循环均保持响应。`, '',
        '| 循环 | 单元格 | 耗时 | 是否响应 | 错误 |', '| --- | --- | --- | --- | --- |',
        ...st.results.map((r) => `| ${r.cycle + 1} | ${r.cell ?? ''} | ${r.durationMs} ms | ${r.responsive ? '是' : '否'} | ${r.error ?? ''} |`));
      if (st.hung) L.push('', '这是产品缺陷，不是测量误差：每个新标签内的单次编辑循环从未复现失去响应，所以上表的进入编辑与输入反馈样本每次都重新加载页面。根因不在 00 的范围内定位，需要单独排查修复。');
    }
    L.push('', '### 测量口径', '', ...Object.entries(p.protocol).map(([k, v]) => `- **${k}**：${v}`), '', '### 环境与数据集', '', ...Object.entries(p.environment).map(([k, v]) => `- ${k}：${v}`), `- 数据集：${p.dataset.rows} 行 × ${p.dataset.fields} 列，seed ${p.dataset.seed}，项目 ${p.dataset.projectName}`,
      ...(p.dataset.integrity ? [`- 数据集核对：测量前逐格比对 ${p.dataset.integrity.verifiedCells} 个单元格，与生成数据不一致 ${p.dataset.integrity.mismatchedCellsBeforeRun} 个，${p.dataset.integrity.repairedWithReplaceImport ? '已用 replace 导入恢复并复核一致' : '无需恢复'}`] : []), '', `失败或超时的运行：${p.failures.length} 次。原始样本与实际选中的单元格见 engineering.json。`);
  }
  L.push('', '## 执行过的命令', '', '| 命令 | 用途 | 退出码 |', '| --- | --- | --- |', ...report.commands.map((c) => `| \`${c.command}\` | ${c.purpose} | ${c.exitCode ?? ''} |`));
  return `${L.join('\n')}\n`;
}

function compareStatic(current, previousPath) {
  const previous = JSON.parse(readFileSync(previousPath, 'utf8'));
  const a = JSON.stringify(previous.static); const b = JSON.stringify(current.static);
  return { identical: a === b, previousCommit: previous.meta?.commit };
}

const git = (argv) => spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const chromeVersion = () => { const p = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; return existsSync(p) ? spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout.trim() : 'not found'; };
if (flag('--render-only')) {
  const outPath = resolve(ROOT, OUT_DIR);
  const existing = JSON.parse(readFileSync(join(outPath, 'engineering.json'), 'utf8'));
  writeFileSync(join(outPath, 'engineering.md'), renderMarkdown(existing));
  console.log(`已按 ${join(OUT_DIR, 'engineering.json')} 重新生成 engineering.md`);
  process.exit(0);
}

const report = {
  schemaVersion: 'engineering-baseline/1',
  featureKey: 'DC_P2_00_DESIGN_BASELINE',
  meta: { generatedAt: new Date().toISOString(), commit: git(['rev-parse', 'HEAD']), branch: git(['rev-parse', '--abbrev-ref', 'HEAD']), productCodeDirty: git(['status', '--porcelain', '--', 'src', 'server', 'prisma', 'package.json', 'package-lock.json']).length > 0 },
  environment: { os: `${platform()} ${release()} ${arch()}`, cpu: cpus()[0]?.model || 'unknown', cpuCount: cpus().length, memoryGB: Math.round(totalmem() / 1024 ** 3), node: process.version, npm: spawnSync('npm', ['-v'], { encoding: 'utf8' }).stdout.trim(), chrome: chromeVersion() },
  static: {},
  performance: null,
  commands,
};
report.static.typecheck = collectTypecheck();
report.static.biome = collectBiome();
report.static.sources = collectSourceSizes();
report.static.build = collectBuild(flag('--skip-build'));
report.static.firstLoadJs = collectFirstLoadJs();
report.timings = { buildDurationMs };
report.performance = flag('--skip-perf') ? { status: 'skipped', reason: '以 --skip-perf 运行' } : await measurePerformance();

const OUT_PATH = resolve(ROOT, OUT_DIR);
mkdirSync(OUT_PATH, { recursive: true });
const comparePath = option('--compare', null);
let compare = null;
if (comparePath) {
  compare = compareStatic(report, comparePath);
  const rel = relative(ROOT, resolve(ROOT, comparePath));
  report.meta.staticComparedWith = rel.startsWith('..') ? `仓库外的上一次运行结果（${basename(comparePath)}）` : rel;
  report.meta.staticIdentical = compare.identical;
}
if (!flag('--dry-run')) {
  writeFileSync(join(OUT_PATH, 'engineering.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(OUT_PATH, 'engineering.md'), renderMarkdown(report));
}
console.log(JSON.stringify({ out: OUT_DIR, commit: report.meta.commit, tscErrors: report.static.typecheck.errorCount, biomeErrors: report.static.biome.errors, buildExit: report.static.build.exitCode, routes: report.static.firstLoadJs.routes.length, largestChunkKB: Math.round(report.static.firstLoadJs.clientChunks.largest[0].rawBytes / 1024), performance: report.performance.status, perfReason: report.performance.reason, staticIdentical: compare?.identical ?? null }, null, 2));
if (compare && !compare.identical) process.exit(2);
if (report.performance.status === 'failed') process.exit(3);
