#!/usr/bin/env node
// One-command check for the dsh co-deploy spike (DC_P2_00_DESIGN_BASELINE F6; verification id spike-codeploy-check).
//
//   node spikes/dsh-codeploy/check.mjs [--keep] [--no-build] [--evidence <dir>]
//
// What it does:
//   1. starts its own Data Canvas (next start) on DC_PORT against the isolated database only;
//   2. creates three small fixture projects through the public API (idempotent);
//   3. builds and starts the compose environment from clean volumes;
//   4. runs checks C1–C5 from the FRS plus the topology questions Q2, Q4 and Q6;
//   5. writes result.json, logs and a screenshot to the evidence directory, then tears everything down.
//
// Environment:
//   BASELINE_DATABASE_URL  isolated database (default postgresql://<os user>@localhost:5432/data_canvas_p2_baseline?schema=public)
//   JWT_SECRET             Data Canvas JWT secret for the instance this script starts (default phase2-baseline-local-only)
//   DC_PORT                default 3190, must be free; SPIKE_GATEWAY_PORT default 8480; CHROME_PATH for the UI screenshot
// Exit codes: 0 all required checks passed, 1 a check failed, 2 blocked by a missing precondition.
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const option = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const PROJECT = 'dc-dsh-codeploy-spike';
const DC_PORT = Number(process.env.DC_PORT || 3190);
const GW_PORT = Number(process.env.SPIKE_GATEWAY_PORT || 8480);
const DB_URL = process.env.BASELINE_DATABASE_URL || `postgresql://${userInfo().username}@localhost:5432/data_canvas_p2_baseline?schema=public`;
const EVIDENCE = resolve(option('--evidence', join(tmpdir(), `dsh-codeploy-check-${new Date().toISOString().replace(/[:.]/g, '-')}`)));
const PASSWORD = '123456'; // seeded test accounts from prisma/init-data.sql in the isolated database
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const facts = { startedAt: new Date().toISOString() };
const cleanups = [];

const say = (msg) => console.log(`[spike] ${msg}`);
function record(id, title, checks) {
  const failed = Object.entries(checks).filter(([, c]) => !c.pass).map(([k]) => k);
  results.push({ id, title, status: failed.length ? 'fail' : 'pass', failed, checks });
  console.log(`${failed.length ? 'FAIL' : 'PASS'} ${id} ${title}${failed.length ? ` (failed: ${failed.join(', ')})` : ''}`);
}
const expect = (actual, predicate, expected) => ({ pass: Boolean(predicate(actual)), actual, expected });

// SPIKE_DOCKER_HOST lets the check talk to the daemon directly when Docker Desktop's API proxy misbehaves.
const DOCKER_ENV = process.env.SPIKE_DOCKER_HOST ? { DOCKER_HOST: process.env.SPIKE_DOCKER_HOST } : {};
function run(cmd, argv, opts = {}) {
  const env = { ...process.env, ...(cmd === 'docker' ? DOCKER_ENV : {}), ...(opts.env || {}) };
  const res = spawnSync(cmd, argv, { cwd: HERE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts, env });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}
const compose = (...argv) => run('docker', ['compose', '-p', PROJECT, '-f', join(HERE, 'compose.yaml'), ...argv], {
  env: { SPIKE_DC_ORIGIN: `http://host.docker.internal:${DC_PORT}`, SPIKE_GATEWAY_PORT: String(GW_PORT) },
});
const execIn = (service, script) => compose('exec', '-T', service, 'node', '-e', script);
const execJson = (service, script) => {
  const r = execIn(service, script);
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return { error: (r.stderr || r.stdout).slice(-400), status: r.status }; }
};

function httpCall({ port, path, method = 'GET', headers = {}, body }) {
  return new Promise((resolvePromise, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolvePromise({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error(`timeout ${method} ${path}`)));
    req.end(payload);
  });
}
const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const portOpen = (port) => new Promise((r) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); });
async function waitUntil(fn, timeoutMs, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) { const v = await fn().catch(() => null); if (v) return v; await sleep(intervalMs); }
  return null;
}

// ------------------------------------------------------------------ preconditions ---
class Blocked extends Error {}
function blocked(reason) {
  throw new Blocked(reason);
}

async function startDataCanvas() {
  const dbName = new URL(DB_URL).pathname.replace(/^\//, '');
  if (!dbName || dbName === 'data_canvas') blocked(`refusing to use database "${dbName}"; set BASELINE_DATABASE_URL to an isolated database`);
  if (!existsSync(join(ROOT, '.next', 'BUILD_ID'))) blocked('no Next.js production build; run `npm run build` in the repository first');
  if (await portOpen(DC_PORT)) blocked(`port ${DC_PORT} is already in use; set DC_PORT to a free port`);
  const env = { ...process.env, DATABASE_URL: DB_URL, JWT_SECRET: process.env.JWT_SECRET || 'phase2-baseline-local-only', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', LOCAL_STORAGE_DIR: join(EVIDENCE, 'dc-uploads') };
  const child = spawn(join(ROOT, 'node_modules/.bin/next'), ['start', '-p', String(DC_PORT)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const out = [];
  child.stdout.on('data', (d) => out.push(d.toString())); child.stderr.on('data', (d) => out.push(d.toString()));
  cleanups.push(async () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } await sleep(2000); try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } });
  const ok = await waitUntil(async () => (await httpCall({ port: DC_PORT, path: '/api/health' })).status === 200, 90000);
  if (!ok) blocked(`Data Canvas did not become healthy on port ${DC_PORT}: ${out.join('').slice(-800)}`);
  facts.dataCanvas = { port: DC_PORT, database: dbName, startedByCheck: true };
}

// ------------------------------------------------------------------ fixtures ---
const FIXTURES = {
  'a@test.com': [
    { name: 'spike-alice-in-scope', fields: [['编号', 'text'], ['品牌', 'text'], ['数量', 'number']], rows: [['SP-A-001', '山川食品', '3'], ['SP-A-002', '青禾', '5'], ['SP-A-003', '北岭', '7']] },
    { name: 'spike-alice-out-of-scope', fields: [['编号', 'text'], ['备注', 'text']], rows: [['SP-X-001', '不在令牌范围内']] },
  ],
  'b@test.com': [
    { name: 'spike-bob-project', fields: [['编号', 'text'], ['备注', 'text']], rows: [['SP-B-001', 'bob 的记录'], ['SP-B-002', 'bob 的第二条记录']] },
  ],
};
async function ensureFixtures() {
  const ids = {};
  for (const [email, projects] of Object.entries(FIXTURES)) {
    const login = json((await httpCall({ port: DC_PORT, path: '/api/auth/login', method: 'POST', body: { email, password: PASSWORD } })).text);
    if (!login?.accessToken) blocked(`cannot sign in ${email} in the isolated database; seed it with prisma/init-data.sql`);
    const keyRes = json((await httpCall({ port: DC_PORT, path: '/api/v1/auth/keys', method: 'POST', headers: { authorization: `Bearer ${login.accessToken}` }, body: { name: 'dsh-codeploy-spike-fixtures', expiresInDays: 1 } })).text);
    const apiKey = keyRes?.data?.key || JSON.stringify(keyRes).match(/"([a-z]{2,4}_[A-Za-z0-9]{16,})"/)?.[1];
    if (!apiKey) blocked(`cannot create an API key for ${email}`);
    const auth = { authorization: `Bearer ${apiKey}` };
    const listed = json((await httpCall({ port: DC_PORT, path: '/api/v1/projects', headers: auth })).text);
    const items = Array.isArray(listed?.data) ? listed.data : listed?.data?.items || [];
    for (const p of projects) {
      let id = items.find((x) => x.name === p.name)?.id;
      if (!id) {
        const created = json((await httpCall({ port: DC_PORT, path: '/api/v1/projects', method: 'POST', headers: { ...auth, 'idempotency-key': `spike-${p.name}-${Date.now()}` }, body: { name: p.name, owners: [email], fields: p.fields.map(([name, type]) => ({ name, type })) } })).text);
        id = created?.data?.id;
        if (!id) blocked(`cannot create fixture project ${p.name}: ${JSON.stringify(created).slice(0, 300)}`);
      }
      const data = json((await httpCall({ port: DC_PORT, path: `/api/v1/projects/${id}/data`, headers: auth })).text);
      if (!data?.data?.total) {
        const boundary = `----spike${randomBytes(8).toString('hex')}`;
        const csv = `${[p.fields.map((f) => f[0]), ...p.rows].map((r) => r.join(',')).join('\n')}\n`;
        const parts = [
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${p.name}.csv"\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n`,
          `--${boundary}\r\nContent-Disposition: form-data; name="mode"\r\n\r\nappend\r\n`,
          `--${boundary}\r\nContent-Disposition: form-data; name="createFields"\r\n\r\nfalse\r\n`,
          `--${boundary}--\r\n`,
        ];
        const imported = await httpCall({ port: DC_PORT, path: `/api/v1/projects/${id}/data/import`, method: 'POST', headers: { ...auth, 'idempotency-key': `spike-import-${p.name}-${Date.now()}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, body: parts.join('') });
        if (imported.status < 200 || imported.status >= 300) blocked(`cannot import fixture rows for ${p.name}: ${imported.status} ${imported.text.slice(0, 300)}`);
      }
      ids[p.name] = id;
    }
  }
  facts.fixtures = ids;
  return ids;
}

// ------------------------------------------------------------------ gateway helpers ---
// Every browser-side request to the gateway is issued from inside the gateway container against its
// public listener, so the check does not depend on host port publishing.
const IN_GATEWAY_HTTP = [
  "const http=require('http');const spec=JSON.parse(process.argv[1]);",
  "const body=spec.body===undefined?undefined:Buffer.from(typeof spec.body==='string'?spec.body:JSON.stringify(spec.body));",
  "const req=http.request({host:'127.0.0.1',port:8080,path:spec.path,method:spec.method||'GET',headers:{...(body?{'content-type':'application/json','content-length':body.length}:{}),...(spec.headers||{})}},(res)=>{const c=[];res.on('data',(d)=>c.push(d));res.on('end',()=>console.log(JSON.stringify({status:res.statusCode,headers:res.headers,text:Buffer.concat(c).toString('utf8')})));});",
  "req.on('error',(e)=>console.log(JSON.stringify({status:0,headers:{},text:String(e.message)})));req.setTimeout(60000,()=>req.destroy(new Error('timeout')));req.end(body);",
].join('');
async function gw(path, opts = {}) {
  const r = compose('exec', '-T', 'gateway', 'node', '-e', IN_GATEWAY_HTTP, JSON.stringify({ path, ...opts }));
  return json(r.stdout.trim().split('\n').pop()) || { status: 0, headers: {}, text: (r.stderr || r.stdout).slice(-400) };
}
async function gwLogin(email, password = PASSWORD) {
  const r = await gw('/gateway/login', { method: 'POST', body: { email, password } });
  const cookie = String((r.headers['set-cookie'] || [])[0] || '').split(';')[0];
  return { status: r.status, cookie, body: json(r.text) };
}
async function remote(cookie, method, argsValue) {
  const r = await gw(`/api/${method}`, { method: 'POST', headers: { cookie, origin: `http://127.0.0.1:${GW_PORT}`, 'sec-fetch-site': 'same-origin' }, body: { type: 'client-request', rpcId: randomUUID(), method, payload: { args: argsValue } } });
  return { status: r.status, body: json(r.text), text: r.text.slice(0, 600) };
}
const mockLog = () => execJson('mock-llm', "fetch('http://127.0.0.1:9000/__log').then(r=>r.text()).then(t=>console.log(t))");
const gatewayEvents = () => compose('logs', '--no-color', '--no-log-prefix', 'gateway').stdout.split('\n').map((l) => json(l.trim())).filter(Boolean);

async function promptAndWait(cookie, sessionId, tool, projectId) {
  const text = `SPIKE ${tool} {"projectId":"${projectId}"}`;
  const previous = mockLog();
  const afterSeq = Array.isArray(previous) ? previous.reduce((max, e) => Math.max(max, e.seq), 0) : 0;
  const sent = await remote(cookie, 'session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] } });
  const entry = await waitUntil(async () => {
    const entries = mockLog();
    if (!Array.isArray(entries)) return null;
    return entries.find((e) => e.seq > afterSeq && e.directive?.args?.includes(projectId) && e.toolResults?.length && e.answered?.startsWith('text:spike-done')) || null;
  }, 120000, 1500);
  return { sent, entry, afterSeq };
}

// ------------------------------------------------------------------ main ---
async function main() {
  mkdirSync(EVIDENCE, { recursive: true });
  say(`evidence directory: ${EVIDENCE}`);
  const docker = run('docker', ['version', '--format', '{{.Server.Version}}']);
  if (docker.status !== 0) blocked('Docker daemon is not running; start Docker Desktop');
  facts.docker = { server: docker.stdout.trim(), compose: run('docker', ['compose', 'version', '--short']).stdout.trim(), dockerHost: DOCKER_ENV.DOCKER_HOST ? 'raw daemon socket (SPIKE_DOCKER_HOST)' : 'default context' };

  await startDataCanvas();
  const ids = await ensureFixtures();
  say(`fixtures ready: ${JSON.stringify(ids)}`);

  compose('down', '-v', '--remove-orphans');
  const buildStart = Date.now();
  if (!flag('--no-build')) {
    const b = compose('build');
    facts.buildMs = Date.now() - buildStart;
    if (b.status !== 0) { writeFileSync(join(EVIDENCE, 'compose-build.log'), b.stdout + b.stderr); blocked('docker compose build failed; see compose-build.log'); }
  }
  const upStart = Date.now();
  const up = compose('up', '-d');
  if (up.status !== 0) { writeFileSync(join(EVIDENCE, 'compose-up.log'), up.stdout + up.stderr); blocked('docker compose up failed; see compose-up.log'); }
  cleanups.push(async () => {
    writeFileSync(join(EVIDENCE, 'compose-logs.txt'), compose('logs', '--no-color', '--timestamps').stdout.replace(/([?&]token=)[A-Za-z0-9_-]{20,}/g, '$1<redacted>'));
    if (!flag('--keep')) compose('down', '-v', '--remove-orphans');
  });

  const gatewayUp = await waitUntil(async () => (await gw('/gateway/health')).status === 200, 60000, 1500);
  const readiness = await waitUntil(async () => {
    const r = execJson('gateway', "const f=require('fs');const read=(u)=>{try{return JSON.parse(f.readFileSync('/launch/'+u+'/ready.json','utf8'))}catch{return null}};console.log(JSON.stringify({alice:read('alice'),bob:read('bob')}))");
    return r?.alice?.ready && r?.bob?.ready ? r : null;
  }, 300000, 2000);
  facts.coldStart = { composeUpToHealthyGatewayMs: gatewayUp ? Date.now() - upStart : null, runtimes: readiness };
  // Printing the launch URL is not enough: the plugin tree keeps loading afterwards, so require
  // both runtimes to still be running a few seconds later.
  let runtimesStayUp = false;
  if (readiness) {
    await sleep(8000);
    const states = compose('ps', '-a', '--format', '{{.Service}} {{.State}}').stdout;
    runtimesStayUp = /dsh-alice running/.test(states) && /dsh-bob running/.test(states);
    facts.runtimeStatesAfterReady = states.trim().split('\n');
  }
  if (!gatewayUp || !readiness || !runtimesStayUp) {
    for (const s of ['gateway', 'dsh-alice', 'dsh-bob']) facts[`logTail_${s}`] = compose('logs', '--no-color', '--tail', '60', s).stdout.slice(-4000);
    record('C0', '环境启动', { gatewayHealthy: expect(Boolean(gatewayUp), Boolean, true), runtimesReady: expect(readiness, Boolean, 'both runtimes printed a launch URL'), runtimesStayUp: expect(runtimesStayUp, Boolean, 'both runtimes still running 8 s after ready') });
    return;
  }
  say(`runtimes ready: alice ${readiness.alice.readyMs} ms, bob ${readiness.bob.readyMs} ms`);

  // C1 gateway opens the dsh UI as the signed-in user
  const anonHtml = await gw('/', { headers: { accept: 'text/html' } });
  const anonApi = await gw('/api/settings/describe', { method: 'POST', body: { type: 'client-request', rpcId: 'anon', method: 'settings/describe', payload: { args: {} } } });
  const badLogin = await gwLogin('a@test.com', 'wrong-password');
  const alice = await gwLogin('a@test.com');
  const bob = await gwLogin('b@test.com');
  const aliceIndex = await gw('/', { headers: { accept: 'text/html', cookie: alice.cookie } });
  const aliceDescribe = await remote(alice.cookie, 'settings/describe', {});
  const bobDescribe = await remote(bob.cookie, 'settings/describe', {});
  const indexSetCookies = [].concat(aliceIndex.headers['set-cookie'] || []);
  record('C1', '网关以登录用户身份打开 dsh 界面', {
    anonymousPageRedirectsToLogin: expect({ status: anonHtml.status, location: anonHtml.headers.location }, (a) => a.status === 302 && a.location === '/gateway/login', '302 to /gateway/login'),
    anonymousApiRejected: expect(anonApi.status, (s) => s === 401, 401),
    wrongPasswordRejected: expect(badLogin.status, (s) => s === 401, 401),
    aliceSignedIn: expect({ status: alice.status, runtime: alice.body?.runtime, projects: alice.body?.projects?.map((p) => p.name) }, (a) => a.status === 200 && a.runtime === 'dsh-alice', 'dsh-alice'),
    bobSignedIn: expect({ status: bob.status, runtime: bob.body?.runtime }, (a) => a.status === 200 && a.runtime === 'dsh-bob', 'dsh-bob'),
    aliceGetsDshIndex: expect({ status: aliceIndex.status, contentType: aliceIndex.headers['content-type'], title: /<title>([^<]*)<\/title>/.exec(aliceIndex.text)?.[1] ?? null, hasBoot: aliceIndex.text.includes('__DSH_BOOT__') }, (a) => a.status === 200 && String(a.contentType).includes('text/html') && a.hasBoot, 'dsh index with __DSH_BOOT__'),
    dshCookieNeverReachesBrowser: expect(indexSetCookies.filter((c) => c.startsWith('dsh-auth-')).length, (n) => n === 0, 0),
    aliceApiThroughGateway: expect({ status: aliceDescribe.status, ok: aliceDescribe.body?.result?.ok }, (a) => a.status === 200 && a.ok === true, '200 ok'),
    bobApiThroughGateway: expect({ status: bobDescribe.status, ok: bobDescribe.body?.result?.ok }, (a) => a.status === 200 && a.ok === true, '200 ok'),
  });

  // C2 launch-token exchange and C3 trusted hosts, probed from inside the gateway container
  const probe = (a, b) => { const r = compose('exec', '-T', 'gateway', 'node', '/opt/gateway/probe.mjs', a, ...(b ? [b] : [])); return json(r.stdout.trim().split('\n').pop()) || { error: r.stderr.slice(-400) }; };
  const pa = probe('dsh-alice:3080', 'dsh-bob:3080');
  facts.probeAlice = pa;
  const events = gatewayEvents();
  const exchanges = events.filter((e) => e.event === 'dsh-token-exchange');
  const runtimeLogs = compose('logs', '--no-color', 'dsh-alice', 'dsh-bob').stdout;
  record('C2', '启动令牌交换', {
    gatewayExchangedForAlice: expect(exchanges.find((e) => e.runtime === 'dsh-alice:3080'), (e) => e?.status === 303 && e.attributes.includes('HttpOnly') && e.attributes.includes('SameSite'), '303 with HttpOnly and SameSite'),
    gatewayExchangedForBob: expect(exchanges.find((e) => e.runtime === 'dsh-bob:3080'), (e) => e?.status === 303, 303),
    dshCookieNotSecure: expect(exchanges.find((e) => e.runtime === 'dsh-alice:3080')?.secureAttribute, (v) => v === false, false),
    apiWithoutCookieRejected: expect(pa.apiWithoutCookie, (s) => s === 401, 401),
    wrongLaunchTokenRejected: expect(pa.exchangeWithWrongToken, (s) => s === 401, 401),
    exchangeIssuesAuthorityBoundCookie: expect(pa.exchange, (x) => x?.status === 303 && x.cookieNameMatchesAuthority === true, '303, cookie name derived from authority'),
    cookieReplayUnderOtherAuthorityRejected: expect(pa.cookieReplayedUnderLoopbackAuthority, (s) => s === 401, 401),
    launchTokenRedactedInRuntimeLogs: expect({ redactedLines: (runtimeLogs.match(/token=<redacted>/g) || []).length, leaked: /[?&]token=[A-Za-z0-9_-]{40,}/.test(runtimeLogs) }, (x) => x.redactedLines >= 2 && !x.leaked, 'redacted, not leaked'),
  });
  record('C3', 'trustedHosts 生效', {
    declaredAuthorityAccepted: expect(pa.apiWithCookieTrustedHost, (s) => s === 200, 200),
    unlistedAuthorityRefused: expect({ exchange: pa.unlistedHostExchange, api: pa.apiWithCookieUnlistedHost }, (x) => x.exchange === 303 && x.api !== 200 && x.api !== 401, 'cookie issued but /api refused by the trust fence'),
    rewrittenOriginAccepted: expect(pa.apiWithCookieRewrittenOrigin, (s) => s === 200, 200),
    foreignOriginRefused: expect(pa.apiWithCookieForeignOrigin, (s) => s !== 200, 'not 200'),
    crossSiteMarkerRefused: expect(pa.apiWithCookieCrossSiteMarker, (s) => s !== 200, 'not 200'),
  });

  // C4 plugin tool reads fields and rows through the scoped token
  const created = await remote(alice.cookie, 'session/create', { request: {} });
  const aliceSession = created.body?.result?.value?.sessionId;
  facts.aliceSessionCreate = { status: created.status, text: created.text };
  const inScope = aliceSession ? await promptAndWait(alice.cookie, aliceSession, 'dc_query_rows', ids['spike-alice-in-scope']) : { sent: null, entry: null };
  const outScope = aliceSession ? await promptAndWait(alice.cookie, aliceSession, 'dc_query_rows', ids['spike-alice-out-of-scope']) : { sent: null, entry: null };
  const claims = execJson('gateway', "const t=require('fs').readFileSync('/provision/alice/dc-token','utf8').trim().split('.');console.log(JSON.stringify({prefix:t[0],claims:JSON.parse(Buffer.from(t[1],'base64url').toString())}))");
  const events4 = gatewayEvents();
  record('C4', '插件工具经作用域令牌读到项目字段与行', {
    sessionCreatedThroughGateway: expect({ status: created.status, sessionId: aliceSession }, (x) => x.status === 200 && Boolean(x.sessionId), 'session id'),
    promptAccepted: expect(inScope.sent?.body?.result, (r) => r?.ok === true, 'ok'),
    pluginToolsVisibleToModel: expect(inScope.entry?.dataCanvasTools, (t) => Array.isArray(t) && t.includes('dc_query_rows') && t.includes('dc_get_project'), ['dc_get_project', 'dc_query_rows']),
    toolResultHasFieldsAndRows: expect(inScope.entry ? { hasFieldName: inScope.entry.toolResults[0].includes('品牌'), hasRowValue: inScope.entry.toolResults[0].includes('SP-A-001') } : null, (x) => x?.hasFieldName && x?.hasRowValue, 'field 品牌 and row SP-A-001'),
    outOfScopeProjectRefused: expect(outScope.entry?.toolResults?.[0]?.slice(0, 200) ?? null, (t) => typeof t === 'string' && t.includes('403') && t.includes('project_out_of_scope'), '403 project_out_of_scope'),
    gatewayAuditAllow: expect(events4.find((e) => e.event === 'scope-allow' && e.projectId === ids['spike-alice-in-scope']), (e) => e?.dcStatus === 200, 'scope-allow with Data Canvas 200'),
    gatewayAuditDeny: expect(events4.find((e) => e.event === 'scope-deny' && e.projectId === ids['spike-alice-out-of-scope']), (e) => e?.reason === 'project_out_of_scope', 'scope-deny project_out_of_scope'),
    tokenIsScoped: expect(claims?.claims ? { prefix: claims.prefix, projects: claims.claims.projects, scope: claims.claims.scope, ttl: claims.claims.exp - claims.claims.iat, maxRows: claims.claims.maxRows, runtime: claims.claims.runtime } : claims, (c) => c?.prefix === 'dcst1' && c.projects.length === 1 && c.projects[0] === ids['spike-alice-in-scope'] && c.ttl === 900 && c.runtime === 'dsh-alice', 'one project, read scope, 900 s'),
  });

  // C5 isolation between the two users' runtimes
  const listCall = async (cookie) => {
    let r = await remote(cookie, 'session/list', { request: {} });
    if (r.status !== 200 || !r.body?.result?.ok) r = await remote(cookie, 'session/list', { _request: {} });
    return r;
  };
  const aliceList = await listCall(alice.cookie);
  const bobList = await listCall(bob.cookie);
  const idsOf = (r) => (r.body?.result?.value?.items || []).map((i) => i.sessionId);
  const bobCreated = await remote(bob.cookie, 'session/create', { request: {} });
  const bobSession = bobCreated.body?.result?.value?.sessionId;
  const bobForeign = bobSession ? await promptAndWait(bob.cookie, bobSession, 'dc_query_rows', ids['spike-alice-in-scope']) : { entry: null };
  const bobOwn = bobSession ? await promptAndWait(bob.cookie, bobSession, 'dc_query_rows', ids['spike-bob-project']) : { entry: null };
  const netProbe = (target) => execJson('dsh-alice', `const c=new AbortController();setTimeout(()=>c.abort(),5000);fetch(${JSON.stringify(target)},{signal:c.signal}).then(r=>console.log(JSON.stringify({reachable:true,status:r.status}))).catch(e=>console.log(JSON.stringify({reachable:false,code:e.cause?.code||e.name})))`);
  const tcpProbe = (host, port) => execJson('dsh-alice', `const s=require('net').connect(${port},${JSON.stringify(host)});const t=setTimeout(()=>{s.destroy();console.log(JSON.stringify({reachable:false,code:'TIMEOUT'}))},5000);s.on('connect',()=>{clearTimeout(t);s.destroy();console.log(JSON.stringify({reachable:true}))});s.on('error',e=>{clearTimeout(t);console.log(JSON.stringify({reachable:false,code:e.code}))})`);
  const digest = (service) => execJson(service, "const f=require('fs');const p=process.env.DSH_HOME+'/.credentials.yaml';try{console.log(JSON.stringify({exists:true,sha256:require('crypto').createHash('sha256').update(f.readFileSync(p)).digest('hex').slice(0,16)}))}catch(e){console.log(JSON.stringify({exists:false,code:e.code}))}");
  const mounts = (service) => {
    const id = compose('ps', '-q', service).stdout.trim();
    const inspected = json(run('docker', ['inspect', id]).stdout)?.[0];
    return {
      volumes: (inspected?.Mounts || []).map((m) => `${m.Name || m.Source}:${m.Destination}:${m.RW ? 'rw' : 'ro'}`).map((s) => s.replace(`${PROJECT}_`, '')),
      user: inspected?.Config?.User, readOnlyRootfs: inspected?.HostConfig?.ReadonlyRootfs, capDrop: inspected?.HostConfig?.CapDrop, securityOpt: inspected?.HostConfig?.SecurityOpt,
      nanoCpus: inspected?.HostConfig?.NanoCpus, memory: inspected?.HostConfig?.Memory, pidsLimit: inspected?.HostConfig?.PidsLimit, networks: Object.keys(inspected?.NetworkSettings?.Networks || {}).map((n) => n.replace(`${PROJECT}_`, '')),
    };
  };
  facts.containers = { 'dsh-alice': mounts('dsh-alice'), 'dsh-bob': mounts('dsh-bob'), gateway: mounts('gateway') };
  const credA = digest('dsh-alice');
  const credB = digest('dsh-bob');
  record('C5', '两个用户的运行时互相隔离', {
    aliceSeesOwnSession: expect({ status: aliceList.status, has: idsOf(aliceList).includes(aliceSession) }, (x) => x.has, true),
    bobDoesNotSeeAliceSession: expect({ status: bobList.status, ok: bobList.body?.result?.ok, count: idsOf(bobList).length, hasAlice: idsOf(bobList).includes(aliceSession) }, (x) => x.ok === true && !x.hasAlice, 'list ok without alice session'),
    aliceCookieRejectedByBobRuntime: expect({ originalName: pa.cookieOnOtherRuntimeOriginalName, renamed: pa.cookieOnOtherRuntimeRenamed }, (x) => x.originalName === 401 && x.renamed === 401, '401 and 401'),
    bobTokenCannotReadAliceProject: expect(bobForeign.entry?.toolResults?.[0]?.slice(0, 200) ?? null, (t) => typeof t === 'string' && t.includes('403'), '403'),
    bobTokenReadsOwnProject: expect(bobOwn.entry ? bobOwn.entry.toolResults[0].includes('SP-B-001') : null, (v) => v === true, true),
    separateCredentialStores: expect({ alice: credA, bob: credB }, (x) => x.alice?.exists && x.bob?.exists && x.alice.sha256 !== x.bob.sha256, 'both exist, different'),
    separateHomeVolumes: expect({ alice: facts.containers['dsh-alice'].volumes, bob: facts.containers['dsh-bob'].volumes }, (x) => x.alice.some((v) => v.startsWith('home-alice:')) && !x.alice.some((v) => v.includes('bob')) && x.bob.some((v) => v.startsWith('home-bob:')) && !x.bob.some((v) => v.includes('alice')), 'home-alice only / home-bob only'),
    aliceCannotReachBobRuntime: expect(netProbe('http://dsh-bob:3080/'), (r) => r?.reachable === false, 'unreachable'),
    aliceCannotReachInternet: expect(netProbe('https://registry.npmjs.org/'), (r) => r?.reachable === false, 'unreachable'),
    aliceCannotReachDataCanvasDirectly: expect(netProbe(`http://host.docker.internal:${DC_PORT}/api/health`), (r) => r?.reachable === false, 'unreachable'),
    aliceCannotReachPostgres: expect(tcpProbe('host.docker.internal', 5432), (r) => r?.reachable === false, 'unreachable'),
    aliceReachesScopedApiOnly: expect(netProbe('http://gateway:8081/health'), (r) => r?.reachable === true && r.status === 200, 'reachable 200'),
  });

  // Q2 WebSocket through the gateway (handshake and a held connection) and a real browser session
  const WS_PROBE = [
    "const http=require('http');const crypto=require('crypto');const cookie=process.argv[1];",
    "const req=http.request({host:'127.0.0.1',port:8080,path:'/api/remote.mux',headers:{connection:'Upgrade',upgrade:'websocket','sec-websocket-version':'13','sec-websocket-key':crypto.randomBytes(16).toString('base64'),cookie,origin:'http://127.0.0.1:8080'}});",
    "req.on('upgrade',(res,socket)=>{let closedEarly=false;socket.on('close',()=>{closedEarly=true;});setTimeout(()=>{console.log(JSON.stringify({status:res.statusCode,heldMs:5000,closedEarly}));socket.destroy();process.exit(0);},5000);});",
    "req.on('response',(res)=>{console.log(JSON.stringify({status:res.statusCode}));process.exit(0);});req.on('error',(e)=>{console.log(JSON.stringify({error:e.message}));process.exit(0);});req.end();",
  ].join('');
  const wsRun = compose('exec', '-T', 'gateway', 'node', '-e', WS_PROBE, alice.cookie);
  const ws = json(wsRun.stdout.trim().split('\n').pop()) || { error: wsRun.stderr.slice(-300) };
  const browser = await browserSession();
  const wsEvents = gatewayEvents().filter((e) => e.event === 'ws-upgrade' || e.event === 'ws-closed');
  facts.websocketEvents = wsEvents.slice(0, 20);
  record('Q2', '/api/remote.mux 的 WebSocket 经网关转发', {
    rawHandshakeThroughGateway: expect(ws, (x) => x.status === 101 && x.closedEarly === false, '101 and held for 5 s'),
    browserOpenedMuxThroughGateway: expect(browser.skipped ? { skipped: browser.skipped } : { sockets: browser.webSockets, framesReceived: browser.framesReceived }, (x) => x.skipped || (x.sockets?.some((u) => u.includes('/api/remote.mux')) && x.framesReceived > 0), 'mux socket with received frames'),
    gatewayLoggedUpgrade: expect(wsEvents.filter((e) => e.event === 'ws-upgrade').map((e) => e.upstreamStatus), (s) => s.some((x) => String(x).includes('101')), 'HTTP/1.1 101'),
  });
  facts.browser = browser;
  facts.pluginMount = 'dsh --profile web --patch runtime.patch.yml，插件以本地路径 ./plugin/index.mjs 插入，未使用 dsh plugin add';
  facts.versions = execJson('dsh-alice', "console.log(JSON.stringify({dsh:require('/opt/dsh/node_modules/@deepseek-ai/dsh/package.json').version,node:process.version}))");
  facts.images = Object.fromEntries(['dsh-runtime:0.1.5-rc.2', 'gateway:local', 'mock-llm:local'].map((t) => [t, Number(run('docker', ['image', 'inspect', '--format', '{{.Size}}', `${PROJECT}/${t}`]).stdout.trim()) || null]));
  facts.mockLlm = (mockLog() || []).map((e) => ({ seq: e.seq, answered: e.answered, toolCount: e.toolCount, dataCanvasTools: e.dataCanvasTools, directive: e.directive?.args ? `${e.directive.tool} ${e.directive.args}` : null, toolResultPreview: e.toolResults?.[0]?.slice(0, 160) ?? null }));
  facts.gatewayEvents = gatewayEvents().map((e) => ({ ...e, t: undefined }));
}

async function browserSession() {
  const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chromePath)) return { skipped: 'Chrome not found' };
  const hostHealth = await httpCall({ port: GW_PORT, path: '/gateway/health' }).catch((e) => ({ status: 0, text: e.message }));
  if (hostHealth.status !== 200) return { skipped: `gateway port ${GW_PORT} is not reachable from the host (${hostHealth.status || hostHealth.text}); published ports are unavailable in this Docker setup` };
  const { launchChrome, openPage, sleep: wait } = await import(pathToFileURL(join(ROOT, '.doveloop/scripts/lib/cdp.mjs')).href);
  const chrome = await launchChrome({ chromePath, port: 9777 });
  try {
    const page = await openPage(chrome.port);
    const webSockets = []; let framesReceived = 0; const apiStatuses = {};
    page.on('Network.webSocketCreated', (p) => webSockets.push(p.url));
    page.on('Network.webSocketFrameReceived', () => { framesReceived += 1; });
    page.on('Network.responseReceived', (p) => { const u = new URL(p.response.url); if (u.pathname.startsWith('/api/')) apiStatuses[u.pathname] = p.response.status; });
    await page.send('Page.enable'); await page.send('Runtime.enable'); await page.send('Network.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: `http://127.0.0.1:${GW_PORT}/gateway/login` });
    await wait(1000);
    const signedIn = await page.evaluate(`fetch('/gateway/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'a@test.com',password:${JSON.stringify(PASSWORD)}})}).then(r=>r.status)`);
    await page.send('Page.navigate', { url: `http://127.0.0.1:${GW_PORT}/` });
    const deadline = Date.now() + 45000;
    let textLength = 0;
    while (Date.now() < deadline) {
      textLength = await page.evaluate('document.body ? document.body.innerText.trim().length : 0').catch(() => 0);
      if (textLength > 20 && framesReceived > 0) break;
      await wait(500);
    }
    await wait(2500);
    const shot = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(EVIDENCE, 'dsh-ui-through-gateway-alice.png'), Buffer.from(shot.data, 'base64'));
    const title = await page.evaluate('document.title').catch(() => null);
    await page.closeTarget();
    return { signedIn, title, textLength, webSockets, framesReceived, apiStatuses, screenshot: 'dsh-ui-through-gateway-alice.png' };
  } finally { await chrome.close(); }
}

let exitCode = 1;
let status = 'failed';
let blockedReason;
try {
  await main();
  const required = ['C1', 'C2', 'C3', 'C4', 'C5'];
  exitCode = required.every((id) => results.find((r) => r.id === id)?.status === 'pass') ? 0 : 1;
  status = exitCode === 0 ? 'passed' : 'failed';
} catch (error) {
  if (error instanceof Blocked) {
    exitCode = 2; status = 'blocked'; blockedReason = error.message;
    console.error(`[spike] BLOCKED: ${error.message}`);
  } else {
    console.error(`[spike] ERROR ${error.stack || error}`);
    facts.error = String(error.stack || error).slice(0, 2000);
  }
} finally {
  for (const fn of cleanups.reverse()) { try { await fn(); } catch { /* keep tearing down */ } }
  facts.finishedAt = new Date().toISOString();
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(join(EVIDENCE, 'result.json'), `${JSON.stringify({ status, ...(blockedReason ? { reason: blockedReason } : {}), results, facts }, null, 2)}\n`);
  say(`result: ${status}; details in ${join(EVIDENCE, 'result.json')}`);
}
process.exit(exitCode);
