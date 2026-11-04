#!/usr/bin/env node
// Biome ratchet (DC_P2_01_QUALITY_GATES, T1; verification id biome-ratchet).
//
//   node scripts/gates/biome-ratchet.mjs            check against scripts/gates/baselines/lint.json
//   node scripts/gates/biome-ratchet.mjs --update   lower the baseline (never raises)
//   node scripts/gates/biome-ratchet.mjs --init     write the first baseline (only when none exists)
//
// Counts come from Biome's JSON report, diagnostic by diagnostic and grouped by rule,
// the same way 00 counted them, so the numbers stay comparable with 00's 1239.
import { spawnSync } from 'node:child_process';
import { ROOT, compareCounts, flag, lowered, readBaseline, writeBaseline } from './lib/baseline.mjs';

const PATHS = ['src', 'server', 'scripts', 'tests'];

function measure() {
  const res = spawnSync(
    './node_modules/.bin/biome',
    ['check', ...PATHS, '--reporter=json', '--max-diagnostics=100000'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  const start = res.stdout.indexOf('{');
  if (start < 0) throw new Error(`biome produced no JSON report: ${res.stderr.slice(0, 500)}`);
  const report = JSON.parse(res.stdout.slice(start));
  const counts = {};
  const byFile = {};
  for (const d of report.diagnostics || []) {
    if (d.severity !== 'error') continue;
    const rule = d.category || 'unknown';
    counts[rule] = (counts[rule] || 0) + 1;
    const path = d.location?.path?.file || '?';
    byFile[rule] ||= {};
    byFile[rule][path] = (byFile[rule][path] || 0) + 1;
  }
  return { counts, byFile, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}

const { counts, byFile, total } = measure();
const baseline = readBaseline('lint');

if (flag('--init')) {
  if (baseline) {
    console.error('[biome-ratchet] a baseline already exists; use --update to lower it');
    process.exit(2);
  }
  const file = writeBaseline('lint', { biomeVersion: '1.9.4', paths: PATHS, total, rules: counts, files: byFile });
  console.log(
    `[biome-ratchet] baseline written: ${total} errors across ${Object.keys(counts).length} rules -> ${file}`,
  );
  process.exit(0);
}
if (!baseline) {
  console.error('[biome-ratchet] no baseline yet; record it with --init after the mechanical fix');
  process.exit(2);
}

if (flag('--update')) {
  try {
    const rules = lowered(baseline.rules, counts);
    writeBaseline('lint', { ...baseline, total, rules, files: byFile });
    console.log(`[biome-ratchet] baseline lowered to ${total}`);
    process.exit(0);
  } catch (error) {
    console.error(`[biome-ratchet] ${error.message}`);
    process.exit(1);
  }
}

const { worse, better } = compareCounts(baseline.rules, counts);
for (const w of worse) {
  // Name the files where this rule's count went up, so the failure points at the change.
  const before = baseline.files?.[w.key] || {};
  const grown = Object.entries(byFile[w.key] || {})
    .filter(([file, n]) => n > (before[file] || 0))
    .map(([file, n]) => `${file} (${before[file] || 0} -> ${n})`);
  console.log(
    `FAIL [${w.key}] baseline ${w.before}, now ${w.after}${grown.length ? `\n     ${grown.slice(0, 5).join('\n     ')}` : ''}`,
  );
}
if (better.length) console.log(`[biome-ratchet] ${better.length} rule(s) improved; lower the baseline with --update`);
console.log(
  `[biome-ratchet] ${total} errors (baseline ${baseline.total}); ${worse.length ? `${worse.length} rule(s) got worse` : 'no rule got worse'}`,
);
if (worse.length)
  console.log('单跑：node scripts/gates/biome-ratchet.mjs；查看诊断：./node_modules/.bin/biome check <file>');
process.exit(worse.length ? 1 : 0);
