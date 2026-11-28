#!/usr/bin/env node
// One entry point for all of 01's gates (DC_P2_01_QUALITY_GATES, E1): npm run gates.
//
//   npm run gates                        # every gate, fastest first, then one summary
//   npm run gates -- --only perf-baseline,e2e-smoke
//   npm run gates -- --skip perf-baseline
//   npm run gates -- --ci                # also writes the GitHub step summary and annotations
//
// GATES below is the only registry: order, command and timeout. A failing gate does not
// stop the ones after it. Each gate's full output goes to .gates/logs/<id>.log and the
// summary repeats the tail of every failure with the command that reruns it alone.
//
// The production build runs once, with the gate environment (the client bundle inlines
// the WebSocket port), and the browser gates reuse it through one set of services.
// Visual regression runs before smoke: the smoke flows add projects to the sidebar.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LOGS = join(ROOT, '.gates', 'logs');
const gatesConfig = JSON.parse(readFileSync(join(HERE, 'gates.config.json'), 'utf8'));
const APP_PORT = Number(process.env.GATES_APP_PORT || gatesConfig.appPort);
const WS_PORT = Number(process.env.GATES_WS_PORT || gatesConfig.wsPort);

const MINUTE = 60_000;
const GATES = [
  { id: 'typecheck', command: './node_modules/.bin/tsc --noEmit', timeoutMs: 5 * MINUTE },
  { id: 'base-hygiene', command: 'node scripts/gates/base-hygiene.mjs', timeoutMs: 2 * MINUTE },
  { id: 'biome-ratchet', command: 'node scripts/gates/biome-ratchet.mjs', timeoutMs: 5 * MINUTE },
  { id: 'size-ratchet', command: 'node scripts/gates/size-ratchet.mjs', timeoutMs: 2 * MINUTE },
  { id: 'arch-boundaries', command: 'node scripts/gates/arch-boundaries.mjs', timeoutMs: 2 * MINUTE },
  { id: 'ui-quality', command: 'node scripts/gates/ui-quality.mjs', timeoutMs: 2 * MINUTE },
  { id: 'unit-tests', command: './node_modules/.bin/vitest run', timeoutMs: 10 * MINUTE },
  { id: 'production-build', command: 'npm run build', timeoutMs: 10 * MINUTE },
  { id: 'bundle-budget', command: 'node scripts/gates/bundle-budget.mjs', timeoutMs: 10 * MINUTE },
  { id: 'visual-regression', command: './node_modules/.bin/playwright test --project=visual', timeoutMs: 15 * MINUTE },
  { id: 'perf-baseline', command: 'node scripts/gates/perf-baseline.mjs', timeoutMs: 10 * MINUTE },
  { id: 'e2e-smoke', command: './node_modules/.bin/playwright test --project=smoke', timeoutMs: 15 * MINUTE },
  { id: 'api-contract', command: './node_modules/.bin/playwright test --project=api', timeoutMs: 10 * MINUTE },
];
const ORDER = GATES.map((g) => g.id);
const NEEDS_SERVICES = new Set(['visual-regression', 'perf-baseline', 'e2e-smoke', 'api-contract']);
// The listed production-build is a plain `npm run build`; here it is built with the gate
// environment so bundle-budget and the browser gates can reuse it. The rerun hint keeps
// the listed command.
const RUNNER_COMMAND = { 'production-build': 'node scripts/gates/serve.mjs build' };
const USES_BUILD = new Set(['bundle-budget', ...NEEDS_SERVICES]);
const TAIL_LINES = 25;

const args = process.argv.slice(2);
const listOption = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1]
    ? new Set(
        args[i + 1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
    : null;
};
const CI = args.includes('--ci');
const only = listOption('--only');
const skip = listOption('--skip') || new Set();
for (const id of [...(only || []), ...skip]) {
  if (!ORDER.includes(id)) {
    console.error(`[gates] unknown gate "${id}"; gates are: ${ORDER.join(', ')}`);
    process.exit(2);
  }
}

const portOpen = (port) =>
  new Promise((done) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.on('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.on('error', () => done(false));
    socket.setTimeout(500, () => {
      socket.destroy();
      done(false);
    });
  });

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

function runCommand(command, logFile, timeoutMs) {
  const [cmd, ...cmdArgs] = command.split(/\s+/);
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(cmd, cmdArgs, {
      cwd: ROOT,
      env: { ...process.env, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const collect = (chunk) => {
      output += chunk;
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => {
      output += `\n[gates] timed out after ${seconds(timeoutMs)}\n`;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      writeFileSync(logFile, output);
      done({ code, output, ms: Date.now() - started });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      output += `\n[gates] could not start ${cmd}: ${err.message}\n`;
      writeFileSync(logFile, output);
      done({ code: 127, output, ms: Date.now() - started });
    });
  });
}

// One set of services for all browser gates. Returns a stop function, or an error string.
async function startServices(reuseBuild) {
  for (const port of [APP_PORT, WS_PORT]) {
    if (await portOpen(port)) {
      return {
        error: `port ${port} is already in use; stop that process (lsof -tiTCP:${port} -sTCP:LISTEN | xargs kill) so the gates can seed and start their own services`,
      };
    }
  }
  const logFile = join(LOGS, 'services.log');
  const serveArgs = [join(HERE, 'serve.mjs'), 'up', ...(reuseBuild ? ['--reuse-build'] : [])];
  const child = spawn('node', serveArgs, { cwd: ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (c) => {
    output += c;
  });
  child.stderr.on('data', (c) => {
    output += c;
  });
  let exited = null;
  child.on('close', (code) => {
    exited = code;
  });
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline && exited === null) {
    if (/\[gates\] app on /.test(output)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!/\[gates\] app on /.test(output)) {
    child.kill('SIGTERM');
    writeFileSync(logFile, output);
    return { error: `the services did not come up (see ${logFile})` };
  }
  const stop = async () => {
    child.kill('SIGTERM');
    for (let i = 0; i < 40 && ((await portOpen(APP_PORT)) || (await portOpen(WS_PORT))); i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    writeFileSync(logFile, output);
  };
  return { stop };
}

mkdirSync(LOGS, { recursive: true });
const selected = GATES.filter(({ id }) => (!only || only.has(id)) && !skip.has(id));
const results = [];
const startedAt = Date.now();
let services = null;
let builtThisRun = false;

console.log(`[gates] ${selected.length} gates: ${selected.map((g) => g.id).join(', ')}`);
try {
  for (const gate of selected) {
    const { id } = gate;
    const rerun = gate.command;
    if (USES_BUILD.has(id) && selected.some((g) => g.id === 'production-build') && !builtThisRun) {
      results.push({ id, status: 'FAIL', ms: 0, rerun, detail: ['not run: the production build failed in this run'] });
      console.log(`[gates] ${id}: not run, the build failed`);
      continue;
    }
    if (NEEDS_SERVICES.has(id) && !services) {
      process.stdout.write('[gates] starting services ... ');
      const t = Date.now();
      services = await startServices(builtThisRun);
      console.log(services.error ? 'failed' : seconds(Date.now() - t));
    }
    if (NEEDS_SERVICES.has(id) && services.error) {
      results.push({ id, status: 'FAIL', ms: 0, rerun, detail: [services.error] });
      console.log(`[gates] ${id}: not run, services unavailable`);
      continue;
    }
    process.stdout.write(`[gates] ${id} ... `);
    let command = RUNNER_COMMAND[id] || gate.command;
    if (id === 'bundle-budget' && builtThisRun) command += ' --reuse-build';
    const logFile = join(LOGS, `${id}.log`);
    const { code, output, ms } = await runCommand(command, logFile, gate.timeoutMs);
    const passed = code === 0;
    if (id === 'production-build') builtThisRun = passed;
    console.log(`${passed ? 'PASS' : 'FAIL'} ${seconds(ms)}`);
    const tail = output
      .split('\n')
      .map((l) => l.trimEnd())
      .filter(Boolean)
      .slice(-TAIL_LINES);
    results.push({ id, status: passed ? 'PASS' : 'FAIL', ms, rerun, log: logFile, detail: passed ? [] : tail });
  }
} finally {
  if (services?.stop) await services.stop();
}

const totalMs = Date.now() - startedAt;
const failed = results.filter((r) => r.status !== 'PASS');
const relLog = (file) => file?.replace(`${ROOT}/`, '');

const table = [
  '| gate | result | time |',
  '| --- | --- | --- |',
  ...results.map((r) => `| ${r.id} | ${r.status} | ${seconds(r.ms)} |`),
  `| total | ${failed.length ? `${failed.length} failed` : 'all passed'} | ${seconds(totalMs)} |`,
];
console.log(`\n${table.join('\n')}`);

for (const r of failed) {
  console.log(`\n── ${r.id} (${r.status}) ─────────────────────────────`);
  for (const line of r.detail) console.log(`  ${line}`);
  if (r.log) console.log(`  full log: ${relLog(r.log)}`);
  if (r.rerun) console.log(`  rerun alone: ${r.rerun}`);
}

writeFileSync(
  join(ROOT, '.gates', 'summary.json'),
  `${JSON.stringify({ totalMs, results: results.map(({ detail, ...r }) => ({ ...r, log: relLog(r.log) })) }, null, 2)}\n`,
);

if (CI) {
  for (const r of failed) {
    const message = `${r.detail.slice(-3).join(' / ')}${r.rerun ? ` — rerun: ${r.rerun}` : ''}`.replace(
      /[\r\n%]/g,
      ' ',
    );
    console.log(`::error title=gate ${r.id}::${message}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Gates\n\n${table.join('\n')}\n`);
}

process.exit(failed.length ? 1 : 0);
