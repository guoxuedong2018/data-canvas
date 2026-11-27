#!/usr/bin/env node
// Brings up the system under test for the gates (DC_P2_01_QUALITY_GATES).
//
//   node scripts/gates/serve.mjs prepare   # migrate + seed, then build once
//   node scripts/gates/serve.mjs up        # prepare, then start Next and the WS server
//   node scripts/gates/serve.mjs build     # only the production build, with the gate environment
//   node scripts/gates/serve.mjs check     # just report whether the preconditions hold
//
// --reuse-build (prepare, up) skips the build when .next/BUILD_ID exists. Only
// run-all.mjs passes it, right after its own `build`: the client bundle inlines
// NEXT_PUBLIC_WS_PORT, so a build made with another environment cannot be reused.
//
// Playwright's webServer, the performance run and the bundle budget all go through
// this file so the production build happens once per gate run. Every environment
// variable the services need is passed to the child process; no .env file is read or
// written, and the development database is refused outright.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const config = JSON.parse(readFileSync(join(HERE, 'gates.config.json'), 'utf8'));
const DEV_DATABASE = config.devDatabase;

export const APP_PORT = Number(process.env.GATES_APP_PORT || config.appPort);
export const WS_PORT = Number(process.env.GATES_WS_PORT || config.wsPort);
export const DATABASE_URL =
  process.env.GATES_DATABASE_URL || `postgresql://${process.env.USER}@localhost:5432/${config.database}?schema=public`;
export const BASE_URL = `http://127.0.0.1:${APP_PORT}`;

// A fixed secret keeps tokens comparable across a run; it never leaves this machine
// and is not a production credential.
const JWT_SECRET = process.env.GATES_JWT_SECRET || 'gates-local-only-secret';

export const childEnv = {
  ...process.env,
  DATABASE_URL,
  JWT_SECRET,
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  // Override any local .env NEXT_PUBLIC_WS_URL so the gate bundle always talks to the gate WS port.
  NEXT_PUBLIC_WS_URL: `ws://127.0.0.1:${WS_PORT}`,
  NEXT_PUBLIC_WS_PORT: String(WS_PORT),
  WS_PORT: String(WS_PORT),
  LOCAL_STORAGE_DIR: join(ROOT, '.next', 'gates-uploads'),
  // Browser source maps for bundle-budget's module attribution (see next.config.js).
  GATES_BUNDLE_SOURCEMAPS: '1',
};

const say = (msg) => console.log(`[gates] ${msg}`);

function fail(message) {
  console.error(`[gates] ${message}`);
  process.exit(2);
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: childEnv, stdio: 'inherit', ...opts });
  if (res.status !== 0) fail(`${cmd} ${args.join(' ')} exited with ${res.status}`);
  return res;
}

export function portOpen(port) {
  return new Promise((done) => {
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
}

async function waitFor(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.status < 500) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

export function assertPreconditions() {
  const name = new URL(DATABASE_URL).pathname.replace(/^\//, '').split('?')[0];
  if (name === DEV_DATABASE) fail(`refusing to use the development database "${DEV_DATABASE}"; set GATES_DATABASE_URL`);
  // psql rejects Prisma's ?schema= parameter, so probe with a plain libpq URL.
  const probeUrl = new URL(DATABASE_URL);
  probeUrl.search = '';
  const probe = spawnSync('psql', [probeUrl.toString(), '-Atc', 'select 1'], { encoding: 'utf8' });
  if (probe.status !== 0) {
    fail(
      `cannot reach database ${name}: ${(probe.stderr || '').trim()}\n` + `         create it with: createdb ${name}`,
    );
  }
  return name;
}

const REUSE_BUILD = process.argv.includes('--reuse-build');

function build() {
  run('npm', ['run', 'build']);
  if (!existsSync(join(ROOT, '.next', 'BUILD_ID'))) fail('the build produced no .next/BUILD_ID');
}

async function prepare() {
  const name = assertPreconditions();
  say(`database ${name}`);
  run('./node_modules/.bin/prisma', ['migrate', 'deploy']);
  run('./node_modules/.bin/tsx', ['prisma/seed.ts']);
  if (REUSE_BUILD && existsSync(join(ROOT, '.next', 'BUILD_ID'))) say('reusing the existing build');
  else build();
}

async function up() {
  for (const port of [APP_PORT, WS_PORT]) {
    if (await portOpen(port))
      fail(`port ${port} is already in use; stop that process or set GATES_APP_PORT / GATES_WS_PORT`);
  }
  await prepare();
  const app = spawn('./node_modules/.bin/next', ['start', '-H', '127.0.0.1', '-p', String(APP_PORT)], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'inherit',
  });
  const ws = spawn('./node_modules/.bin/tsx', ['server/websocket-server.ts'], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'inherit',
  });
  const stop = () => {
    app.kill('SIGTERM');
    ws.kill('SIGTERM');
  };
  process.on('SIGINT', () => {
    stop();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    stop();
    process.exit(143);
  });
  if (!(await waitFor(BASE_URL))) {
    stop();
    fail(`the app did not answer on ${BASE_URL}`);
  }
  say(`app on ${BASE_URL}, websocket on ${WS_PORT}`);
}

const command = process.argv[2] || 'check';
if (command === 'check') {
  assertPreconditions();
  say('preconditions ok');
} else if (command === 'build') build();
else if (command === 'prepare') await prepare();
else if (command === 'up') await up();
else fail(`unknown command "${command}"; use check, prepare, build or up`);
