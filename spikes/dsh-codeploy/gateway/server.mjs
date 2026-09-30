// Agent gateway prototype for the DC_P2_00 co-deploy spike (not product code, no dependencies).
//
// Public listener (published to the host):
//   - signs users in with their Data Canvas account and keeps a gateway session cookie;
//   - exchanges each runtime's launch token for the dsh cookie server-side and never returns it;
//   - proxies HTTP and WebSocket traffic to the user's own dsh runtime, rewriting Host and Origin
//     to the runtime authority and attaching the held dsh cookie.
// Internal listener (reachable only from runtime networks):
//   - emulates the scoped-token Data Canvas API that DC_P2_04 will build: it verifies the token,
//     enforces the project set and row limit, and forwards to Data Canvas API v1 with the user's
//     Data Canvas API key, which never leaves the gateway.
import http from 'node:http';
import net from 'node:net';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC_PORT = Number(process.env.GATEWAY_PUBLIC_PORT || 8080);
const INTERNAL_PORT = Number(process.env.GATEWAY_INTERNAL_PORT || 8081);
const DC_ORIGIN = (process.env.DC_ORIGIN || '').replace(/\/+$/, '');
const USERS = JSON.parse(process.env.GATEWAY_USERS || '[]');
const TOKEN_TTL_SECONDS = Number(process.env.SCOPED_TOKEN_TTL_SECONDS || 900);
const TOKEN_MAX_ROWS = Number(process.env.SCOPED_TOKEN_MAX_ROWS || 50);
const SESSION_COOKIE = 'dcgw_session';
const signingKey = randomBytes(32);
const sessions = new Map();
const principals = new Map();
const dshCookies = new Map();

const log = (event, fields = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...fields }));
const sendJson = (res, status, value, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(value));
};
const readRaw = (req, limit) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
const cookieValue = (header, name) => {
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
};
const writeAtomic = (file, content) => {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, content, { mode: 0o600 });
  renameSync(tmp, file);
};
const findApiKey = (value) => {
  if (typeof value === 'string') return /^[a-z]{2,4}_[A-Za-z0-9]{16,}$/.test(value) ? value : null;
  if (value && typeof value === 'object') for (const v of Object.values(value)) { const found = findApiKey(v); if (found) return found; }
  return null;
};

async function dc(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${DC_ORIGIN}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

function mintScopedToken(principal) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    v: 1,
    sub: principal.userId,
    email: principal.email,
    runtime: principal.runtime.split(':')[0],
    projects: principal.projects.map((p) => p.id),
    scope: ['project:read'],
    maxRows: TOKEN_MAX_ROWS,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `dcst1.${body}.${createHmac('sha256', signingKey).update(body).digest('base64url')}`;
}

function verifyScopedToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'dcst1') return null;
  const expected = createHmac('sha256', signingKey).update(parts[1]).digest();
  const actual = Buffer.from(parts[2], 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
  if (claims?.v !== 1 || !Array.isArray(claims.projects) || typeof claims.exp !== 'number') return null;
  if (claims.exp <= Math.floor(Date.now() / 1000)) return null;
  return claims;
}

async function waitForFile(file, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) { const text = readFileSync(file, 'utf8').trim(); if (text) return text; }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${file}`);
}

async function dshCookie(runtime, force) {
  if (!force && dshCookies.has(runtime)) return dshCookies.get(runtime);
  const user = USERS.find((u) => u.runtime === runtime);
  const token = await waitForFile(join(user.launchDir, 'token'), 180000);
  const [host, port] = runtime.split(':');
  const result = await new Promise((resolve, reject) => {
    const r = http.request({ host, port: Number(port), method: 'GET', path: `/?token=${encodeURIComponent(token)}`, headers: { host: runtime } }, (res) => {
      res.resume();
      resolve({ status: res.statusCode, location: res.headers.location, setCookie: res.headers['set-cookie'] || [] });
    });
    r.on('error', reject);
    r.end();
  });
  const [pair = '', ...attributes] = (result.setCookie[0] || '').split(';').map((s) => s.trim());
  const name = pair.split('=')[0];
  log('dsh-token-exchange', {
    runtime,
    status: result.status,
    location: result.location,
    cookieNamePrefix: name ? name.slice(0, 9) : null,
    attributes: attributes.map((a) => a.split('=')[0]),
    secureAttribute: attributes.some((a) => a.toLowerCase() === 'secure'),
    forced: Boolean(force),
  });
  if (result.status !== 303 || !name.startsWith('dsh-auth-')) throw new Error(`dsh token exchange failed for ${runtime}: HTTP ${result.status}`);
  dshCookies.set(runtime, pair);
  return pair;
}

const DROP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'cookie', 'origin', 'referer', 'sec-fetch-site', 'content-length']);
function upstreamHeaders(src, runtime, cookie, upgrade = false) {
  const out = {};
  for (const [k, v] of Object.entries(src)) if (!DROP.has(k)) out[k] = v;
  out.host = runtime;
  out.cookie = cookie;
  if (src.origin) out.origin = `http://${runtime}`;
  if (src.referer) { try { const r = new URL(src.referer); out.referer = `http://${runtime}${r.pathname}${r.search}`; } catch { /* drop */ } }
  if (upgrade) { out.connection = 'Upgrade'; out.upgrade = src.upgrade; }
  return out;
}

async function proxyHttp(req, res, session) {
  const body = await readRaw(req, 64 * 1024 * 1024);
  const [host, port] = session.runtime.split(':');
  const attempt = async (force) => {
    const headers = upstreamHeaders(req.headers, session.runtime, await dshCookie(session.runtime, force));
    if (body.length || !['GET', 'HEAD'].includes(req.method)) headers['content-length'] = String(body.length);
    return new Promise((resolve, reject) => {
      const up = http.request({ host, port: Number(port), method: req.method, path: req.url, headers }, resolve);
      up.on('error', reject);
      up.end(body);
    });
  };
  let up = await attempt(false);
  if (up.statusCode === 401) {
    up.resume();
    log('dsh-cookie-rejected', { runtime: session.runtime, path: req.url });
    up = await attempt(true);
  }
  const headers = { ...up.headers };
  delete headers['set-cookie'];
  res.writeHead(up.statusCode, headers);
  res.on('close', () => up.destroy());
  up.pipe(res);
}

function sessionOf(req) {
  const sid = cookieValue(req.headers.cookie, SESSION_COOKIE);
  return sid ? sessions.get(sid) : undefined;
}

const LOGIN_PAGE = `<!doctype html><meta charset="utf-8"><title>Data Canvas agent gateway (spike)</title>
<form id="f" style="font:14px system-ui;max-width:320px;margin:80px auto;display:grid;gap:8px">
<h3>Data Canvas agent gateway</h3><input name="email" placeholder="email"><input name="password" type="password" placeholder="password">
<button>Sign in</button><output id="o"></output></form>
<script>f.onsubmit=async(e)=>{e.preventDefault();const r=await fetch('/gateway/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:f.email.value,password:f.password.value})});if(r.ok)location.href='/';else o.textContent='sign-in failed: '+r.status}</script>`;

async function handleLogin(req, res) {
  let input;
  try { input = JSON.parse((await readRaw(req, 64 * 1024)).toString('utf8')); } catch { return sendJson(res, 400, { error: 'invalid_json' }); }
  const user = USERS.find((u) => u.email === input.email);
  if (!user) return sendJson(res, 403, { error: 'no_runtime_assigned' });
  const login = await dc('/api/auth/login', { method: 'POST', body: { email: input.email, password: input.password } });
  if (login.status !== 200 || !login.json?.accessToken) {
    log('gateway-login-rejected', { email: input.email, dcStatus: login.status });
    return sendJson(res, 401, { error: 'invalid_credentials' });
  }
  const userId = login.json.id || login.json.user?.id;
  let principal = principals.get(userId);
  if (!principal) {
    const created = await dc('/api/v1/auth/keys', { method: 'POST', token: login.json.accessToken, body: { name: 'dsh-codeploy-spike-gateway', expiresInDays: 1 } });
    const dcApiKey = created.json?.data?.key || findApiKey(created.json);
    if (!dcApiKey) return sendJson(res, 502, { error: 'dc_api_key_unavailable', dcStatus: created.status });
    principal = { userId, email: input.email, runtime: user.runtime, provisionDir: user.provisionDir, projectNames: user.projects, dcApiKey, projects: [] };
    principals.set(userId, principal);
  }
  const listed = await dc('/api/v1/projects', { token: principal.dcApiKey });
  const items = Array.isArray(listed.json?.data) ? listed.json.data : listed.json?.data?.items || [];
  principal.projects = principal.projectNames.map((n) => items.find((p) => p.name === n)).filter(Boolean).map((p) => ({ id: p.id, name: p.name }));
  writeAtomic(join(principal.provisionDir, 'dc-token'), mintScopedToken(principal));
  log('scoped-token-provisioned', { email: principal.email, runtime: principal.runtime, projects: principal.projects.map((p) => p.name), ttlSeconds: TOKEN_TTL_SECONDS, maxRows: TOKEN_MAX_ROWS });
  const sid = randomBytes(32).toString('base64url');
  sessions.set(sid, { userId, email: principal.email, runtime: user.runtime });
  log('gateway-login', { email: principal.email, runtime: user.runtime });
  sendJson(res, 200, { ok: true, email: principal.email, runtime: user.runtime.split(':')[0], projects: principal.projects }, {
    // Plain HTTP spike: production sets Secure behind TLS (topology.md 3.2).
    'set-cookie': `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax`,
  });
}

const publicServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://gateway.invalid');
    if (url.pathname === '/gateway/health') return sendJson(res, 200, { ok: true });
    if (url.pathname === '/gateway/login' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(LOGIN_PAGE); }
    if (url.pathname === '/gateway/login' && req.method === 'POST') return await handleLogin(req, res);
    const session = sessionOf(req);
    if (url.pathname === '/gateway/logout' && req.method === 'POST') {
      const sid = cookieValue(req.headers.cookie, SESSION_COOKIE); if (sid) sessions.delete(sid);
      return sendJson(res, 200, { ok: true }, { 'set-cookie': `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` });
    }
    if (!session) {
      if (req.method === 'GET' && String(req.headers.accept || '').includes('text/html')) { res.writeHead(302, { location: '/gateway/login' }); return res.end(); }
      return sendJson(res, 401, { error: 'sign_in_required' });
    }
    if (url.searchParams.has('token')) return sendJson(res, 400, { error: 'launch_tokens_are_not_accepted_from_browsers' });
    await proxyHttp(req, res, session);
  } catch (error) {
    log('proxy-error', { path: req.url, message: String(error.message || error) });
    if (!res.headersSent) sendJson(res, 502, { error: 'bad_gateway' }); else res.destroy();
  }
});

publicServer.on('upgrade', async (req, socket, head) => {
  const session = sessionOf(req);
  if (!session) {
    log('ws-rejected', { path: req.url, reason: 'sign_in_required' });
    socket.end('HTTP/1.1 401 Unauthorized\r\nconnection: close\r\ncontent-length: 0\r\n\r\n');
    return;
  }
  try {
    const cookie = await dshCookie(session.runtime, false);
    const [host, port] = session.runtime.split(':');
    const headers = upstreamHeaders(req.headers, session.runtime, cookie, true);
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (const [k, v] of Object.entries(headers)) for (const value of [].concat(v)) lines.push(`${k}: ${value}`);
    const upstream = net.connect(Number(port), host);
    const startedAt = Date.now();
    let bytesToRuntime = 0; let bytesToBrowser = 0; let status = null; let closed = false;
    upstream.on('connect', () => { upstream.write(`${lines.join('\r\n')}\r\n\r\n`); if (head?.length) upstream.write(head); });
    upstream.on('data', (chunk) => {
      bytesToBrowser += chunk.length;
      if (!status) { status = chunk.toString('latin1').split('\r\n')[0]; log('ws-upgrade', { email: session.email, runtime: session.runtime, path: req.url, upstreamStatus: status }); }
    });
    socket.on('data', (chunk) => { bytesToRuntime += chunk.length; });
    upstream.pipe(socket);
    socket.pipe(upstream);
    const close = () => {
      if (closed) return; closed = true;
      log('ws-closed', { email: session.email, runtime: session.runtime, path: req.url, durationMs: Date.now() - startedAt, bytesToRuntime, bytesToBrowser });
      socket.destroy(); upstream.destroy();
    };
    for (const s of [upstream, socket]) { s.on('close', close); s.on('error', close); }
  } catch (error) {
    log('ws-error', { path: req.url, message: String(error.message || error) });
    socket.end('HTTP/1.1 502 Bad Gateway\r\nconnection: close\r\ncontent-length: 0\r\n\r\n');
  }
});

const internalServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://gateway.invalid');
    if (url.pathname === '/health') return sendJson(res, 200, { ok: true });
    const m = /^\/dc\/v1\/projects\/([^/]+)(\/data)?$/.exec(url.pathname);
    if (req.method !== 'GET' || !m) return sendJson(res, 404, { error: 'route_not_allowed' });
    const claims = verifyScopedToken(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    if (!claims) { log('scope-deny', { path: url.pathname, reason: 'invalid_or_expired_token' }); return sendJson(res, 401, { error: 'invalid_token' }); }
    const projectId = decodeURIComponent(m[1]);
    if (!claims.projects.includes(projectId)) {
      log('scope-deny', { email: claims.email, runtime: claims.runtime, projectId, reason: 'project_out_of_scope' });
      return sendJson(res, 403, { error: 'project_out_of_scope' });
    }
    const principal = principals.get(claims.sub);
    if (!principal) return sendJson(res, 401, { error: 'principal_unknown' });
    const upstream = await dc(`/api/v1/projects/${encodeURIComponent(projectId)}${m[2] || ''}`, { token: principal.dcApiKey });
    const payload = upstream.json ?? { raw: upstream.text.slice(0, 2000) };
    let truncated = false;
    if (m[2] && Array.isArray(payload?.data?.rows) && payload.data.rows.length > claims.maxRows) {
      payload.data.rows = payload.data.rows.slice(0, claims.maxRows);
      truncated = true;
    }
    log('scope-allow', { email: claims.email, runtime: claims.runtime, projectId, route: m[2] ? 'data' : 'project', dcStatus: upstream.status, rows: payload?.data?.rows?.length ?? null, truncatedToMaxRows: truncated });
    sendJson(res, upstream.status, payload);
  } catch (error) {
    log('internal-error', { path: req.url, message: String(error.message || error) });
    sendJson(res, 502, { error: 'bad_gateway' });
  }
});

publicServer.listen(PUBLIC_PORT, '0.0.0.0', () => log('gateway-public-listening', { port: PUBLIC_PORT, users: USERS.map((u) => ({ email: u.email, runtime: u.runtime })) }));
internalServer.listen(INTERNAL_PORT, '0.0.0.0', () => log('gateway-internal-listening', { port: INTERNAL_PORT }));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { publicServer.close(); internalServer.close(); process.exit(0); });
