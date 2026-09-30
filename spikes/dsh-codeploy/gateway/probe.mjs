// In-container probe for the DC_P2_00 co-deploy spike. Runs inside the gateway container, which
// is the only component on both runtime networks, and talks to runtimes directly to test the
// launch-token exchange, cookie binding and the /api trust fence. Prints one JSON object.
// Usage: node probe.mjs <runtime-authority> [other-runtime-authority]
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const USERS = JSON.parse(process.env.GATEWAY_USERS || '[]');
const [A, B] = process.argv.slice(2);
const userOf = (runtime) => USERS.find((u) => u.runtime === runtime);
const cookieName = (authority) => `dsh-auth-${createHash('sha256').update(authority).digest('base64url')}`;

function request(runtime, { method = 'GET', path = '/', host = runtime, headers = {}, body } = {}) {
  const [h, p] = runtime.split(':');
  return new Promise((resolve, reject) => {
    const r = http.request({ host: h, port: Number(p), method, path, headers: { host, ...headers, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}) } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', reject);
    r.end(body);
  });
}
const describe = (runtime, headers, host = runtime) => request(runtime, {
  method: 'POST', path: '/api/settings/describe', host,
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify({ type: 'client-request', rpcId: `probe-${Date.now()}`, method: 'settings/describe', payload: { args: {} } }),
});
async function exchange(runtime, host = runtime) {
  const token = readFileSync(join(userOf(runtime).launchDir, 'token'), 'utf8').trim();
  const r = await request(runtime, { path: `/?token=${encodeURIComponent(token)}`, host });
  const [pair = '', ...attributes] = String((r.headers['set-cookie'] || [])[0] || '').split(';').map((s) => s.trim());
  const at = pair.indexOf('=');
  return { status: r.status, location: r.headers.location, pair, name: pair.slice(0, at), value: pair.slice(at + 1), attributes: attributes.map((a) => a.split('=')[0]) };
}

const out = { runtime: A };
out.apiWithoutCookie = (await describe(A, {})).status;
out.exchangeWithWrongToken = (await request(A, { path: '/?token=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })).status;
const ex = await exchange(A);
out.exchange = { status: ex.status, location: ex.location, cookieNameMatchesAuthority: ex.name === cookieName(A), attributes: ex.attributes };
out.apiWithCookieTrustedHost = (await describe(A, { cookie: ex.pair })).status;
out.apiWithCookieRewrittenOrigin = (await describe(A, { cookie: ex.pair, origin: `http://${A}`, 'sec-fetch-site': 'same-origin' })).status;
out.apiWithCookieForeignOrigin = (await describe(A, { cookie: ex.pair, origin: 'http://127.0.0.1:8480' })).status;
out.apiWithCookieCrossSiteMarker = (await describe(A, { cookie: ex.pair, 'sec-fetch-site': 'cross-site' })).status;
const unlisted = 'dsh-unlisted:3080';
const exU = await exchange(A, unlisted);
out.unlistedHostExchange = exU.status;
out.apiWithCookieUnlistedHost = (await describe(A, { cookie: exU.pair }, unlisted)).status;
out.cookieReplayedUnderLoopbackAuthority = (await describe(A, { cookie: `${cookieName('127.0.0.1:3080')}=${ex.value}` }, '127.0.0.1:3080')).status;
if (B) {
  out.otherRuntime = B;
  out.cookieOnOtherRuntimeOriginalName = (await describe(B, { cookie: ex.pair })).status;
  out.cookieOnOtherRuntimeRenamed = (await describe(B, { cookie: `${cookieName(B)}=${ex.value}` })).status;
}
console.log(JSON.stringify(out));
