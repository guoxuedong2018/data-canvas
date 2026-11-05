#!/usr/bin/env node
// Bundle budget (DC_P2_01_QUALITY_GATES, T4; verification id bundle-budget).
//
//   node scripts/gates/bundle-budget.mjs [--reuse-build] [--init | --update]
//
// Builds with the gate environment (node scripts/gates/serve.mjs build) unless
// --reuse-build is given, then measures the client output the way 00 did: a route's
// First Load JS is build-manifest.json's rootMainFiles plus the entryJSFiles of its
// page_client-reference-manifest.js, deduplicated, gzip level 9, polyfills excluded.
// Four checks:
//   1. no single chunk loaded up front by /[projectId] is over 800 KB raw
//   2. /[projectId] First Load JS is at most 820 KB gzip (00 measured 1368 KB; -40%)
//   3. none of the heavy libraries in DESIGN section 8's split table is in the
//      /[projectId] first load (attributed through the source maps)
//   4. no on-demand chunk (loaded by no route up front) is bigger than the ceiling in
//      scripts/gates/baselines/bundle.json; --init records it, --update may only lower it
// When check 1 or 2 fails, the largest modules of the offending chunks are listed from
// the source maps that only the gate build emits (see next.config.js).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { ROOT, flag, readBaseline, writeBaseline } from './lib/baseline.mjs';

const KB = 1024;
const ROUTE = '/[projectId]';
const CHUNK_LIMIT = 800 * KB;
const FIRST_LOAD_LIMIT = 820 * KB;
// DESIGN section 8's split points: spreadsheets, the code editor and the AI panel's
// pinyin-pro, the Markdown stack, the canvas layout library and the charts.
const ON_DEMAND_ONLY = [
  { group: 'exceljs', re: /^exceljs$/ },
  { group: 'xlsx', re: /^xlsx$/ },
  { group: 'code editor (@codemirror, @lezer, @uiw)', re: /^@(codemirror|lezer|uiw)\// },
  { group: 'pinyin-pro', re: /^pinyin-pro$/ },
  {
    group: 'Markdown stack (katex, highlight.js, unified, remark, rehype, micromark, mdast, hast)',
    re: /^(katex|highlight\.js|unified|react-markdown)$|^(remark|rehype|micromark|mdast|hast)(-|$)/,
  },
  { group: 'react-grid-layout', re: /^react-grid-layout$/ },
  { group: 'recharts', re: /^recharts$/ },
];
const NEXT = join(ROOT, '.next');
const kb = (bytes) => `${(bytes / KB).toFixed(1)} KB`;

if (!flag('--reuse-build') || !existsSync(join(NEXT, 'BUILD_ID'))) {
  const res = spawnSync('node', [join(ROOT, 'scripts/gates/serve.mjs'), 'build'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    console.error(`${res.stdout}\n${res.stderr}`.trim().split('\n').slice(-20).join('\n'));
    console.error('[bundle-budget] the build failed');
    process.exit(2);
  }
}

// ---- sizes ---------------------------------------------------------------------
const MAP_COMMENT = /\n\/\/# sourceMappingURL=(\S+)\s*$/;
const chunkCache = new Map();
function chunk(file) {
  if (!chunkCache.has(file)) {
    const text = readFileSync(join(NEXT, file), 'utf8');
    const mapName = text.match(MAP_COMMENT)?.[1] ?? null;
    // Sizes leave out the source-map comment, which only the gate build adds.
    const code = mapName ? text.replace(MAP_COMMENT, '') : text;
    const buf = Buffer.from(code, 'utf8');
    chunkCache.set(file, {
      file,
      code,
      mapFile: mapName ? join(dirname(file), mapName) : null,
      raw: buf.length,
      gzip: gzipSync(buf, { level: 9 }).length,
    });
  }
  return chunkCache.get(file);
}

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, keep, out);
    else if (keep(full)) out.push(full);
  }
  return out;
}

const manifest = JSON.parse(readFileSync(join(NEXT, 'build-manifest.json'), 'utf8'));
const rootMain = manifest.rootMainFiles || [];
const routes = new Map();
for (const file of walk(join(NEXT, 'server/app'), (p) => p.endsWith('page_client-reference-manifest.js'))) {
  const ctx = {};
  ctx.globalThis = ctx;
  createContext(ctx);
  runInContext(readFileSync(file, 'utf8'), ctx);
  const key = Object.keys(ctx.__RSC_MANIFEST)[0];
  const entry = ctx.__RSC_MANIFEST[key].entryJSFiles || {};
  routes.set(key.replace(/\/page$/, '') || '/', [...new Set([...rootMain, ...Object.values(entry).flat()])].sort());
}
if (!routes.has(ROUTE)) {
  console.error(`[bundle-budget] no client manifest for ${ROUTE}; is .next a complete build?`);
  process.exit(2);
}

const routeFiles = routes.get(ROUTE).map(chunk);
const firstLoadGzip = routeFiles.reduce((n, c) => n + c.gzip, 0);
const largestUpFront = [...routeFiles].sort((a, b) => b.raw - a.raw)[0];
const upFrontAnywhere = new Set([...routes.values()].flat());
const onDemand = readdirSync(join(NEXT, 'static/chunks'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `static/chunks/${f}`)
  .filter((f) => !upFrontAnywhere.has(f))
  .map(chunk)
  .sort((a, b) => b.raw - a.raw);
const largestOnDemand = onDemand[0] ?? null;

// ---- module attribution from source maps -----------------------------------------
const B64 = Object.fromEntries(
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]),
);
function decodeVlq(segment) {
  const out = [];
  let value = 0;
  let shift = 0;
  for (const ch of segment) {
    const digit = B64[ch];
    value += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else {
      out.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0;
      shift = 0;
    }
  }
  return out;
}

/** Characters of generated code per source module, from a standard (non-indexed) v3 map. */
function attribute(c) {
  if (!c.mapFile || !existsSync(join(NEXT, c.mapFile))) return null;
  const map = JSON.parse(readFileSync(join(NEXT, c.mapFile), 'utf8'));
  if (!map.mappings) return null;
  const sizes = new Map();
  const add = (name, n) => {
    if (n > 0) sizes.set(name, (sizes.get(name) || 0) + n);
  };
  const codeLines = c.code.split('\n');
  const mapLines = map.mappings.split(';');
  let source = 0;
  codeLines.forEach((line, l) => {
    const segments = [];
    let column = 0;
    for (const s of (mapLines[l] || '').split(',')) {
      if (!s) continue;
      const d = decodeVlq(s);
      column += d[0];
      if (d.length > 1) source += d[1];
      segments.push({ column, name: d.length > 1 ? map.sources[source] : '(unmapped)' });
    }
    add('(unmapped)', segments.length ? segments[0].column : line.length);
    segments.forEach((seg, i) => add(seg.name, (segments[i + 1]?.column ?? line.length) - seg.column));
  });
  return sizes;
}

const moduleName = (source) => source.replace(/^turbopack:\/\/\/\[project\]\//, '').replace(/^webpack:\/\/[^/]*\//, '');
const packageOf = (name) =>
  name.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1] ?? name.split('/').slice(0, 2).join('/');

function explain(chunks) {
  const lines = [];
  for (const c of chunks) {
    const sizes = attribute(c);
    lines.push(`  ${c.file}  ${kb(c.raw)} raw, ${kb(c.gzip)} gzip`);
    if (!sizes) {
      lines.push('    no source map; build with node scripts/gates/serve.mjs build to list its modules');
      continue;
    }
    const byPackage = new Map();
    for (const [source, n] of sizes) {
      const pkg = packageOf(moduleName(source));
      byPackage.set(pkg, (byPackage.get(pkg) || 0) + n);
    }
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
    lines.push(
      `    packages: ${top(byPackage, 8)
        .map(([p, n]) => `${p} ${kb(n)}`)
        .join(', ')}`,
    );
    for (const [source, n] of top(sizes, 10)) lines.push(`    ${kb(n).padStart(9)}  ${moduleName(source)}`);
  }
  return lines;
}

// ---- heavy libraries in the first load ----------------------------------------------
function packagesUpFront() {
  const sizes = new Map();
  for (const c of routeFiles) {
    const attributed = attribute(c);
    if (!attributed) return null;
    for (const [source, n] of attributed) {
      const pkg = packageOf(moduleName(source));
      sizes.set(pkg, (sizes.get(pkg) || 0) + n);
    }
  }
  return sizes;
}
const upFrontPackages = packagesUpFront();
// [group, bytes] for every split-point group still present in the first load.
function heavyGroups(packages) {
  const groups = new Map();
  for (const [pkg, n] of packages) {
    const hit = ON_DEMAND_ONLY.find(({ re }) => re.test(pkg));
    if (hit) groups.set(hit.group, (groups.get(hit.group) || 0) + n);
  }
  return [...groups].sort((a, b) => b[1] - a[1]);
}
const heavyUpFront = upFrontPackages ? heavyGroups(upFrontPackages) : null;

// ---- checks ------------------------------------------------------------------------
const baseline = readBaseline('bundle');
const checks = [
  {
    name: `${ROUTE} largest up-front chunk (raw)`,
    measured: kb(largestUpFront.raw),
    limit: `≤ ${kb(CHUNK_LIMIT)}`,
    ok: largestUpFront.raw <= CHUNK_LIMIT,
    note: largestUpFront.file,
  },
  {
    name: `${ROUTE} First Load JS (gzip)`,
    measured: kb(firstLoadGzip),
    limit: `≤ ${kb(FIRST_LOAD_LIMIT)}`,
    ok: firstLoadGzip <= FIRST_LOAD_LIMIT,
    note: `${routeFiles.length} files; 00: 1367.9 KB`,
  },
  {
    name: `heavy libraries in ${ROUTE} first load`,
    measured:
      heavyUpFront === null
        ? 'no source maps'
        : heavyUpFront.length
          ? kb(heavyUpFront.reduce((n, [, b]) => n + b, 0))
          : 'none',
    limit: 'none',
    ok: heavyUpFront !== null && heavyUpFront.length === 0,
    note:
      heavyUpFront === null
        ? 'the gate build emits them: node scripts/gates/serve.mjs build'
        : `${heavyUpFront.length} of ${ON_DEMAND_ONLY.length} split points`,
  },
];
const ceiling = baseline?.onDemandChunkMaxRawBytes;
checks.push({
  name: 'largest on-demand chunk (raw)',
  measured: largestOnDemand ? kb(largestOnDemand.raw) : 'none',
  limit: ceiling === undefined ? 'no baseline' : `≤ ${kb(ceiling)}`,
  ok: ceiling !== undefined && (largestOnDemand?.raw ?? 0) <= ceiling,
  note: largestOnDemand ? `${largestOnDemand.file}; ${onDemand.length} on-demand chunks` : '',
});

if (flag('--init') || flag('--update')) {
  const measured = largestOnDemand?.raw ?? 0;
  if (flag('--init') && baseline) {
    console.error('[bundle-budget] a baseline already exists; use --update to lower it');
    process.exit(2);
  }
  if (flag('--update') && !baseline) {
    console.error('[bundle-budget] no baseline yet; record it with --init');
    process.exit(2);
  }
  if (flag('--update') && measured > ceiling) {
    console.error(`[bundle-budget] refusing to raise the on-demand ceiling from ${kb(ceiling)} to ${kb(measured)}`);
    process.exit(2);
  }
  writeBaseline('bundle', {
    onDemandChunkMaxRawBytes: measured,
    largestOnDemandChunk: largestOnDemand ? { raw: largestOnDemand.raw, gzip: largestOnDemand.gzip } : null,
  });
  console.log(`[bundle-budget] on-demand chunk ceiling set to ${kb(measured)}`);
  checks[3] = { ...checks[3], limit: `≤ ${kb(measured)}`, ok: true };
}

console.log('| check | measured | limit | result | detail |');
console.log('| --- | --- | --- | --- | --- |');
for (const c of checks)
  console.log(
    `| ${c.name} | ${c.measured} | ${c.limit} | ${c.ok ? 'PASS' : 'FAIL'} | ${c.note.length > 120 ? `${c.note.slice(0, 117)}...` : c.note} |`,
  );

const failed = checks.filter((c) => !c.ok);
const explained = new Set();
if (!checks[0].ok) {
  const over = routeFiles.filter((c) => c.raw > CHUNK_LIMIT);
  for (const c of over) explained.add(c.file);
  console.log(`\nFAIL ${checks[0].name}: chunks over ${kb(CHUNK_LIMIT)}; their largest modules:`);
  for (const line of explain(over)) console.log(line);
}
if (!checks[1].ok) {
  const biggest = [...routeFiles].sort((a, b) => b.gzip - a.gzip).slice(0, 3);
  console.log(
    `\nFAIL ${checks[1].name}: the biggest up-front chunks are ${biggest.map((c) => `${c.file} (${kb(c.gzip)} gzip)`).join(', ')}`,
  );
  for (const line of explain(biggest.filter((c) => !explained.has(c.file)))) console.log(line);
}
if (!checks[2].ok && heavyUpFront) {
  console.log(
    `\nFAIL ${checks[2].name}: load these with next/dynamic or import() at the point of use (DESIGN section 8):`,
  );
  for (const [group, n] of heavyUpFront) console.log(`  ${kb(n).padStart(9)}  ${group}`);
}
if (!checks[3].ok) {
  if (ceiling === undefined)
    console.log(`\nFAIL ${checks[3].name}: no baseline yet; record it with --init once the lazy loading is in place`);
  else {
    console.log(`\nFAIL ${checks[3].name}: over the recorded ceiling; its largest modules:`);
    for (const line of explain([largestOnDemand])) console.log(line);
  }
}
if (failed.length) console.log('\n单跑：node scripts/gates/bundle-budget.mjs');
process.exit(failed.length ? 1 : 0);
