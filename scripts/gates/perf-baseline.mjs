#!/usr/bin/env node
// Performance gate (DC_P2_01_QUALITY_GATES, T5; verification id perf-baseline).
//
//   node scripts/gates/perf-baseline.mjs [--record [--runs 5]] [--samples 12] [--warmups 2]
//
// Protocol copied from 00's engineering-baseline collector (since removed) so the
// numbers stay comparable: the seeded 300x60 project with 00's exact dataset, 1440x900,
// warm-up runs discarded, a new tab per sample, nearest-rank p95. Three metrics:
//   buildFirstInteractive  navigation start -> 10 rows rendered and R001-F01 managed by React
//   cellEditOpen           Enter keydown -> editor focused, next frame (includes the lock round trip)
//   cellTypingFeedback     'x' keydown -> the character rendered, next frame
// plus buildFirstInteractive under a throttled profile (4x CPU, "Fast 4G" as defined below).
//
// Thresholds (ADR-12): same machine profile, each p95 within 1.25x of the recorded
// baseline; throttled first interactive p95 at most 2000 ms. --record writes the
// baseline for this machine profile into scripts/gates/baselines/perf.json. With --runs N
// the whole sampling runs N times and the baseline is the median p95; a metric whose
// p95 spread across the runs ((max - min) / median) exceeds 25% is stored as
// "report": its relative threshold is printed but does not fail. CI records with
// --runs 5 because shared runners fluctuate; the absolute limit always blocks.
// Needs the gate services up (node scripts/gates/serve.mjs up), or starts them itself.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { arch, cpus, platform, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { ROOT, readBaseline, writeBaseline } from './lib/baseline.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const gates = JSON.parse(readFileSync(join(HERE, 'gates.config.json'), 'utf8'));
const BASE = `http://127.0.0.1:${process.env.GATES_APP_PORT || gates.appPort}`;
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const option = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : d;
};
const SAMPLES = option('--samples', 12);
const WARMUPS = option('--warmups', 2);
const PROJECT = 'seed-project-perf';
const ACCOUNT = { email: 'gates-a@test.local', password: 'gates-pw-a' };
const RELATIVE_LIMIT = 1.25;
const THROTTLED_LIMIT_MS = 2000;
// Chrome DevTools' "Fast 4G" preset: 9 Mbps down, 1.5 Mbps up, 60 ms RTT, which DevTools
// applies with its 2.75x latency adjustment. Written down here so the number is
// reproducible whatever the preset is called in a future Chrome.
const THROTTLE = { cpuRate: 4, latencyMs: 165, downloadBps: (9 * 1000 * 1000) / 8, uploadBps: (1.5 * 1000 * 1000) / 8 };

const RUNS = args.includes('--record') ? option('--runs', 1) : 1;
const MAX_DISPERSION = 0.25;
const RELATIVE_METRICS = ['buildFirstInteractive', 'cellEditOpen', 'cellTypingFeedback'];
// GitHub assigns runners with different CPU models, so the CI profile leaves the model
// and memory out; the runs/dispersion rule above absorbs the variation instead.
const NODE_MAJOR = process.versions.node.split('.')[0];
const PROFILE = process.env.CI
  ? `ci-${platform()}-${arch()}-${cpus().length}c-node${NODE_MAJOR}`
  : `${platform()}-${arch()}-${cpus()[0]?.model?.replace(/\s+/g, ' ').trim()}-${cpus().length}c-${Math.round(totalmem() / 2 ** 30)}g-node${NODE_MAJOR}`;

const READY_SCRIPT = `(() => {
  const isReactManaged = (el) => Object.keys(el).some((k) => k.startsWith('__reactFiber'));
  const check = () => {
    if (window.__dcReady) return;
    if (document.querySelectorAll('.rdg-row').length >= 10) {
      for (const c of document.querySelectorAll('.rdg-cell')) {
        if (c.textContent && c.textContent.includes('R001-F01') && isReactManaged(c)) { window.__dcReady = performance.now(); return; }
      }
    }
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
})()`;

// 00's picker: an F02 cell wholly inside the viewport, the ordinal-th from the top.
// .rdg-row uses display: contents, so the candidates are the cells themselves.
async function pickVisibleCell(page, ordinal) {
  const handle = await page.waitForFunction(
    (n) => {
      const cells = [...document.querySelectorAll('.rdg-cell')]
        .map((cell) => ({ tag: /R\d{3}-F02/.test(cell.textContent || ''), box: cell.getBoundingClientRect() }))
        .filter(
          ({ tag, box }) =>
            tag &&
            box.height > 0 &&
            box.top >= 0 &&
            box.bottom <= innerHeight &&
            box.left >= 0 &&
            box.right <= innerWidth,
        )
        .sort((a, b) => a.box.top - b.box.top);
      if (cells.length < 2) return null;
      const { box } = cells[n % cells.length];
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    },
    ordinal,
    { timeout: 8_000, polling: 100 },
  );
  return handle.jsonValue();
}

const nearestRank = (sorted, p) =>
  sorted.length ? sorted[Math.min(Math.max(Math.ceil((p / 100) * sorted.length), 1), sorted.length) - 1] : null;
const summarize = (samples) => {
  const s = [...samples].sort((a, b) => a - b);
  const r = (v) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    count: s.length,
    min: r(s[0] ?? null),
    p50: r(nearestRank(s, 50)),
    p95: r(nearestRank(s, 95)),
    max: r(s.at(-1) ?? null),
    samples: s.map(r),
  };
};

async function appUp() {
  try {
    return (await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(2000) })).status < 500;
  } catch {
    return false;
  }
}

async function ensureServices() {
  if (await appUp()) return null;
  const child = spawn('node', [join(HERE, 'serve.mjs'), 'up'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (await appUp()) return child;
    await new Promise((r) => setTimeout(r, 1000));
  }
  child.kill('SIGTERM');
  throw new Error('the gate services did not come up; run node scripts/gates/serve.mjs up to see why');
}

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ACCOUNT),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  return res.json();
}

async function measure() {
  const services = await ensureServices();
  const browser = await chromium.launch();
  const rounds = [];
  try {
    const session = await login();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    const user = {
      id: session.id,
      email: session.email,
      name: session.name,
      avatar: session.avatar,
      isAdmin: session.isAdmin,
    };
    await context.addInitScript(
      ({ access, refresh, user }) => {
        localStorage.setItem('data_canvas_token', access);
        localStorage.setItem('data_canvas_refresh_token', refresh);
        localStorage.setItem('data-canvas-user-session', JSON.stringify(user));
      },
      { access: session.accessToken, refresh: session.refreshToken, user },
    );
    await context.addInitScript(READY_SCRIPT);
    for (let run = 0; run < RUNS; run++) {
      if (RUNS > 1) process.stdout.write(`[perf-baseline] run ${run + 1}/${RUNS} `);
      rounds.push(await round(context));
    }
    return rounds;
  } finally {
    await browser.close();
    if (services) services.kill('SIGTERM');
  }
}

async function round(context) {
  const failures = [];
  const url = `${BASE}/${PROJECT}?mode=build`;

  // Like 00: first-interactive samples load cold (cache cleared and disabled); edit
  // samples keep the cache, since they measure the editor rather than the load.
  const freshPage = async ({ cold = true, throttled = false } = {}) => {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    if (cold) {
      await cdp.send('Network.clearBrowserCache');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    }
    if (throttled) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE.cpuRate });
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: THROTTLE.latencyMs,
        downloadThroughput: THROTTLE.downloadBps,
        uploadThroughput: THROTTLE.uploadBps,
      });
    }
    return page;
  };
  const readyAt = (page, timeout) =>
    page.waitForFunction(() => window.__dcReady ?? null, null, { timeout, polling: 50 }).then((h) => h.jsonValue());

  const firstInteractive = [];
  const throttledFirstInteractive = [];
  const editOpen = [];
  const typing = [];
  for (let i = 0; i < WARMUPS + SAMPLES; i++) {
    // unthrottled first interactive
    let page = await freshPage();
    try {
      await page.goto(url);
      const t = await readyAt(page, 45_000);
      await page.waitForTimeout(1500);
      if (i >= WARMUPS) firstInteractive.push(t);
    } catch (e) {
      failures.push({ metric: 'buildFirstInteractive', run: i, reason: String(e.message).slice(0, 120) });
    } finally {
      await page.close();
    }

    // throttled first interactive
    page = await freshPage({ throttled: true });
    try {
      await page.goto(url, { timeout: 120_000 });
      const t = await readyAt(page, 120_000);
      await page.waitForTimeout(1500);
      if (i >= WARMUPS) throttledFirstInteractive.push(t);
    } catch (e) {
      failures.push({ metric: 'throttledFirstInteractive', run: i, reason: String(e.message).slice(0, 120) });
    } finally {
      await page.close();
    }

    // edit open and typing feedback, on a fresh tab like 00
    page = await freshPage({ cold: false });
    try {
      await page.goto(url);
      await readyAt(page, 45_000);
      const box = await pickVisibleCell(page, 1 + i);
      await page.mouse.click(box.x, box.y);
      await page.waitForTimeout(150);
      await page.evaluate(() => {
        window.__probe = {};
        window.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Enter') window.__probe.enterAt = e.timeStamp;
            if (e.key === 'x') window.__probe.keyAt = e.timeStamp;
          },
          true,
        );
      });
      await page.keyboard.press('Enter');
      const opened = await page
        .waitForFunction(
          () => {
            const a = document.activeElement;
            if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && window.__probe.enterAt) {
              return new Promise((res) => requestAnimationFrame(() => res(performance.now() - window.__probe.enterAt)));
            }
            return null;
          },
          null,
          { timeout: 10_000, polling: 10 },
        )
        .then((h) => h.jsonValue());
      await page.keyboard.press('x');
      const typed = await page
        .waitForFunction(
          () => {
            const a = document.activeElement;
            if (a && typeof a.value === 'string' && a.value.endsWith('x') && window.__probe.keyAt) {
              return new Promise((res) => requestAnimationFrame(() => res(performance.now() - window.__probe.keyAt)));
            }
            return null;
          },
          null,
          { timeout: 5_000, polling: 5 },
        )
        .then((h) => h.jsonValue());
      if (i >= WARMUPS) {
        editOpen.push(opened);
        typing.push(typed);
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    } catch (e) {
      failures.push({ metric: 'cellEdit', run: i, reason: String(e.message).slice(0, 120) });
    } finally {
      await page.close();
    }
    process.stdout.write('.');
  }
  process.stdout.write('\n');

  const measured = {
    buildFirstInteractive: summarize(firstInteractive),
    cellEditOpen: summarize(editOpen),
    cellTypingFeedback: summarize(typing),
    throttledBuildFirstInteractive: summarize(throttledFirstInteractive),
  };
  return { measured, failures };
}

const rounds = await measure();
const METRICS = Object.keys(rounds[0].measured);
const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round(((s[s.length / 2 - 1] + s[s.length / 2]) / 2) * 10) / 10;
};
// The result of this invocation: per metric, the median p95 over the runs (one run in check mode).
const p95Runs = Object.fromEntries(METRICS.map((k) => [k, rounds.map((r) => r.measured[k].p95)]));
const result = Object.fromEntries(METRICS.map((k) => [k, median(p95Runs[k])]));
const dispersion = Object.fromEntries(
  METRICS.map((k) => {
    const v = p95Runs[k];
    return [k, v.length > 1 ? Math.round(((Math.max(...v) - Math.min(...v)) / median(v)) * 1000) / 1000 : null];
  }),
);

const baseline = readBaseline('perf') || { profiles: {} };
const zeroZero = { buildFirstInteractive: 358.4, cellEditOpen: 50.3, cellTypingFeedback: 16.3 }; // 00, commit 012802a, same Apple M4 host
const problems = [];
const reports = [];
rounds.forEach((r, n) => {
  for (const f of r.failures) problems.push(`sample failed [${f.metric}] run ${n + 1} sample ${f.run}: ${f.reason}`);
  for (const [key, m] of Object.entries(r.measured))
    if (m.count < SAMPLES) problems.push(`${key}: only ${m.count}/${SAMPLES} valid samples in run ${n + 1}`);
});

const reference = baseline.profiles?.[PROFILE];
if (reference && !flag('--record')) {
  for (const key of RELATIVE_METRICS) {
    const limit = Math.round(reference.p95[key] * RELATIVE_LIMIT * 10) / 10;
    if (result[key] <= limit) continue;
    const line = `${key}: p95 ${result[key]} ms > ${limit} ms (1.25x the recorded ${reference.p95[key]} ms)`;
    if (reference.relative?.[key] === 'report')
      reports.push(`${line}; report only, the recorded runs spread ${Math.round(reference.dispersion[key] * 100)}%`);
    else problems.push(line);
  }
}
if (result.throttledBuildFirstInteractive > THROTTLED_LIMIT_MS) {
  const line = `throttledBuildFirstInteractive: p95 ${result.throttledBuildFirstInteractive} ms > ${THROTTLED_LIMIT_MS} ms`;
  // A profile can record that the absolute limit only reports there (the CI runners, by the
  // user's decision of 2026-09-27: 2 vCPUs shared by app, WebSocket server, database and
  // browser measure contention rather than the target device). It blocks everywhere else.
  if (reference?.absolute === 'report')
    reports.push(`${line}; report only on this profile (${reference.absoluteReason})`);
  else problems.push(line);
}

console.log(`[perf-baseline] profile ${PROFILE}${RUNS > 1 ? `, median of ${RUNS} runs` : ''}`);
console.log('| metric | p50 | p95 | 00 baseline p95 | recorded p95 (this profile) |');
console.log('| --- | --- | --- | --- | --- |');
for (const key of METRICS) {
  const p50 = median(rounds.map((r) => r.measured[key].p50));
  const spread =
    dispersion[key] === null ? '' : ` (runs ${p95Runs[key].join(' / ')}, spread ${Math.round(dispersion[key] * 100)}%)`;
  console.log(
    `| ${key} | ${p50} | ${result[key]}${spread} | ${zeroZero[key] ?? '—'} | ${reference?.p95?.[key] ?? '—'} |`,
  );
}

if (flag('--record')) {
  if (problems.some((p) => p.startsWith('sample failed') || p.includes('valid samples'))) {
    console.error('[perf-baseline] refusing to record a baseline from an incomplete run');
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  baseline.profiles ||= {};
  baseline.profiles[PROFILE] = {
    recordedAt: new Date().toISOString(),
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
    protocol: {
      samples: SAMPLES,
      warmups: WARMUPS,
      runs: RUNS,
      viewport: '1440x900',
      dataset: '00 300x60, seed 20260915',
      percentile: 'nearest-rank',
      throttle: THROTTLE,
    },
    p95: result,
    dispersion,
    relative: Object.fromEntries(
      RELATIVE_METRICS.map((k) => [k, dispersion[k] !== null && dispersion[k] > MAX_DISPERSION ? 'report' : 'enforce']),
    ),
    p95Runs,
    samples: Object.fromEntries(METRICS.map((k) => [k, rounds.at(-1).measured[k].samples])),
    // A decision about the absolute limit survives re-recording.
    ...(reference?.absolute ? { absolute: reference.absolute, absoluteReason: reference.absoluteReason } : {}),
  };
  writeBaseline('perf', {
    relativeLimit: RELATIVE_LIMIT,
    throttledLimitMs: THROTTLED_LIMIT_MS,
    maxDispersion: MAX_DISPERSION,
    zeroZero,
    profiles: baseline.profiles,
  });
  console.log(`[perf-baseline] recorded the baseline for ${PROFILE}`);
}
if (!reference && !flag('--record'))
  console.log(
    '[perf-baseline] no baseline for this machine profile yet; only the absolute throttled limit was checked. Record one with --record.',
  );
for (const r of reports) console.log(`REPORT ${r}`);
for (const p of problems) console.log(`FAIL ${p}`);
if (problems.length) console.log('单跑：node scripts/gates/perf-baseline.mjs');
process.exit(problems.length ? 1 : 0);
