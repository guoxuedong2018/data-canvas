#!/usr/bin/env node
// Flakiness check for F1 (DC_P2_01_QUALITY_GATES): the smoke suite, N times in a row.
//
//   node scripts/gates/e2e-repeat.mjs [runs=5]
//
// Runs are sequential on purpose. `playwright test --repeat-each` schedules the copies
// of one test on parallel workers, and copies of the same flow then contend for the
// same seeded rows and cell locks, a collision that never happens in a real run. Five
// full runs in a row are what "five consecutive clean runs" means. Retries stay off.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const runs = Number(process.argv[2] || 5);
const results = [];
for (let run = 1; run <= runs; run++) {
  const started = Date.now();
  const res = spawnSync(
    './node_modules/.bin/playwright',
    ['test', '--project=smoke', '--retries=0', '--reporter=line'],
    { cwd: ROOT, encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 },
  );
  const out = `${res.stdout}\n${res.stderr}`;
  const summary = (out.match(/\d+ (passed|failed|flaky)[^\n]*/g) || []).join(', ');
  results.push({ run, status: res.status, seconds: Math.round((Date.now() - started) / 1000), summary });
  console.log(
    `[e2e-repeat] run ${run}/${runs}: ${res.status === 0 ? 'PASS' : 'FAIL'} in ${results.at(-1).seconds}s — ${summary}`,
  );
  if (res.status !== 0) {
    console.log(
      out
        .split('\n')
        .filter((l) => !l.startsWith('[WebServer]'))
        .slice(-60)
        .join('\n'),
    );
    console.log(
      `[e2e-repeat] stopped at run ${run}; rerun a single test with: ./node_modules/.bin/playwright test --project=smoke -g "<title>"`,
    );
    process.exit(1);
  }
}
console.log(`[e2e-repeat] ${runs}/${runs} consecutive runs clean`);
