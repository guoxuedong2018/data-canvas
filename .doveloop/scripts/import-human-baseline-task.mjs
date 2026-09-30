#!/usr/bin/env node
// Imports a human-baseline task kit into a running local Data Canvas (DC_P2_00_DESIGN_BASELINE, F2 and E1).
// Usage: BASE_URL=http://localhost:3100 node .doveloop/scripts/import-human-baseline-task.mjs <extraction|cleaning|classification> [--name <project name>]
// Uses only public APIs: login, API key creation, file upload, API v1 project creation and import.
// Never point BASE_URL at a production instance.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { resolveFeatureDir } from './lib/feature-dir.mjs';

const ROOT = process.cwd();
const BASE = process.env.BASE_URL || 'http://localhost:3100';
const EMAIL = process.env.BASELINE_EMAIL || 'a@test.com';
const PASSWORD = process.env.BASELINE_PASSWORD || '123456';
const task = process.argv[2];
const nameIdx = process.argv.indexOf('--name');
if (!['extraction', 'cleaning', 'classification'].includes(task)) { console.error('usage: import-human-baseline-task.mjs <extraction|cleaning|classification> [--name <project>]'); process.exit(64); }
const projectName = nameIdx > 0 ? process.argv[nameIdx + 1] : `human-baseline-${task}`;
const dir = join(ROOT, resolveFeatureDir('DC_P2_00_DESIGN_BASELINE', ROOT), 'baseline/tasks', task);

async function call(path, { method = 'GET', token, json, form, headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: json ? JSON.stringify(json) : form });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return body;
}

function parseCsvRows(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const toCsv = (rows) => `${rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n')}\n`;

const login = await call('/api/auth/login', { method: 'POST', json: { email: EMAIL, password: PASSWORD } });
const jwt = login.accessToken;
const keyRes = await call('/api/v1/auth/keys', { method: 'POST', token: jwt, json: { name: `import-${task}`, expiresInDays: 1 } });
const findKey = (v) => (typeof v === 'string' && /^[a-z]{2,4}_[A-Za-z0-9]{16,}$/.test(v) ? v : v && typeof v === 'object' ? Object.values(v).map(findKey).find(Boolean) : null);
const apiKey = keyRes?.data?.key || findKey(keyRes);
const { fields } = JSON.parse(readFileSync(join(dir, 'fields.json'), 'utf8'));
const created = await call('/api/v1/projects', { method: 'POST', token: apiKey, headers: { 'Idempotency-Key': `import-${task}-${Date.now()}` }, json: { name: projectName, owners: [EMAIL], fields: fields.map((f) => ({ name: f.name, type: f.type })) } });
const projectId = created?.data?.id || created?.id;

let rows = parseCsvRows(readFileSync(join(dir, 'dataset.csv'), 'utf8'));
let uploaded = 0;
if (task === 'extraction') {
  const header = rows[0]; const col = header.indexOf('标签图片');
  const images = new Set(readdirSync(join(dir, 'images')));
  for (const r of rows.slice(1)) {
    const file = r[col].replace(/^images\//, '');
    if (!images.has(file)) throw new Error(`missing image ${file}; run generate-human-baseline-tasks.mjs first`);
    const form = new FormData();
    form.append('file', new Blob([readFileSync(join(dir, 'images', file))], { type: 'image/png' }), file);
    form.append('projectId', projectId);
    const up = await call('/api/upload', { method: 'POST', token: jwt, form });
    r[col] = up.url; uploaded++;
  }
}
const form = new FormData();
form.append('file', new Blob([toCsv(rows)], { type: 'text/csv' }), `${task}.csv`);
form.append('mode', 'append');
form.append('createFields', 'false');
const imported = await call(`/api/v1/projects/${projectId}/data/import`, { method: 'POST', token: apiKey, headers: { 'Idempotency-Key': `import-${task}-rows-${Date.now()}` }, form });
console.log(JSON.stringify({ task, projectId, projectName, rows: rows.length - 1, uploadedImages: uploaded, import: imported?.data ?? imported }));
