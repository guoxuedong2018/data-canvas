#!/usr/bin/env node
// Layer boundaries (DC_P2_01_QUALITY_GATES, T3; verification id arch-boundaries).
//
//   node scripts/gates/arch-boundaries.mjs [--update | --init | --adopt <rule>] [--list]
//
// Scans source with the TypeScript compiler API and counts, per file and rule. In UI code
// (src/components and src/app, API routes excluded):
//   no-collab-manager-in-ui   an import of src/lib/collaborationManager
//   no-transport-in-ui        new WebSocket(...) or new EventSource(...)
//   no-interval-in-ui         setInterval(...), including window.setInterval
// In all of src except the operations core (DC_P2_02):
//   no-cell-write-outside-core  a CellData write method (x.cellData.create/update/upsert/delete...)
//                               or a raw execute ($executeRaw, $executeRawUnsafe) touching "CellData"
// Existing violations are listed in scripts/gates/baselines/boundaries.json and may only
// disappear; a new one fails the gate. A rule added later enters the baseline once, with
// the violations it finds that day (--adopt); the rules tighten as 02 and 03 deliver.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { ROOT, args, compareCounts, flag, lowered, readBaseline, writeBaseline } from './lib/baseline.mjs';

const SOURCE = (file) => /^src\//.test(file) && /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file);
const UI = (file) => SOURCE(file) && /^src\/(components|app)\//.test(file) && !file.startsWith('src/app/api/');
const OUTSIDE_CORE = (file) => SOURCE(file) && !file.startsWith('src/lib/operations/');
const CELL_WRITES = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
]);
const ADVICE = {
  'no-collab-manager-in-ui':
    'components do not talk to the realtime transport; go through src/lib (03 provides the realtime entry)',
  'no-transport-in-ui': 'only the realtime layer under src/lib creates WebSocket or EventSource connections',
  'no-interval-in-ui': 'polling timers live in src/lib; components subscribe to data instead',
  'no-cell-write-outside-core':
    'cell values are written by the operations core (src/lib/operations): call writeCells or another operation',
};

function scan(file, text) {
  const hits = [];
  const ui = UI(file);
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      CELL_WRITES.has(node.expression.name.text) &&
      ts.isPropertyAccessExpression(node.expression.expression) &&
      node.expression.expression.name.text === 'cellData' &&
      OUTSIDE_CORE(file)
    )
      hits.push({ rule: 'no-cell-write-outside-core', line: line(node) });
    // Raw SQL: $executeRaw`...` or $executeRawUnsafe('...') that touches "CellData"
    let rawText;
    if (ts.isTaggedTemplateExpression(node) && ts.isPropertyAccessExpression(node.tag)) {
      if (node.tag.name.text === '$executeRaw') rawText = node.template.getText(source);
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      if (node.expression.name.text === '$executeRawUnsafe') rawText = node.arguments[0]?.getText(source);
    }
    if (rawText?.includes('"CellData"') && OUTSIDE_CORE(file))
      hits.push({ rule: 'no-cell-write-outside-core', line: line(node) });
    if (!ui) {
      ts.forEachChild(node, visit);
      return;
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      /(^|\/)collaborationManager$/.test(node.moduleSpecifier.text)
    )
      hits.push({ rule: 'no-collab-manager-in-ui', line: line(node) });
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      /(^|\/)collaborationManager$/.test(node.arguments[0].text)
    )
      hits.push({ rule: 'no-collab-manager-in-ui', line: line(node) });
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ['WebSocket', 'EventSource'].includes(node.expression.text)
    )
      hits.push({ rule: 'no-transport-in-ui', line: line(node) });
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : '';
      if (name === 'setInterval') hits.push({ rule: 'no-interval-in-ui', line: line(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

function measure() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => UI(file) || OUTSIDE_CORE(file));
  const counts = {};
  const lines = {};
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(ROOT, file), 'utf8');
    } catch {
      continue;
    }
    for (const hit of scan(file, text)) {
      const key = `${hit.rule} ${file}`;
      counts[key] = (counts[key] || 0) + 1;
      (lines[key] ||= []).push(hit.line);
    }
  }
  return { counts, lines };
}

const { counts, lines } = measure();
const baseline = readBaseline('boundaries');

if (flag('--list')) {
  for (const [key, n] of Object.entries(counts)) console.log(`${key}  x${n}  lines ${lines[key].join(',')}`);
  process.exit(0);
}
if (flag('--init')) {
  if (baseline) {
    console.error('[arch-boundaries] a baseline already exists; use --update to lower it');
    process.exit(2);
  }
  const file = writeBaseline('boundaries', { rules: Object.keys(ADVICE), violations: counts });
  console.log(
    `[arch-boundaries] baseline written: ${Object.values(counts).reduce((a, b) => a + b, 0)} existing violations -> ${file}`,
  );
  process.exit(0);
}
if (!baseline) {
  console.error('[arch-boundaries] no baseline yet; record it with --init');
  process.exit(2);
}
if (flag('--adopt')) {
  const rule = args[args.indexOf('--adopt') + 1];
  if (!ADVICE[rule] || baseline.rules.includes(rule)) {
    console.error('[arch-boundaries] --adopt takes a rule that is defined and not yet in the baseline');
    process.exit(2);
  }
  const adopted = Object.fromEntries(Object.entries(counts).filter(([key]) => key.startsWith(`${rule} `)));
  writeBaseline('boundaries', {
    rules: [...baseline.rules, rule],
    violations: { ...baseline.violations, ...adopted },
  });
  console.log(`[arch-boundaries] ${rule} adopted with ${Object.keys(adopted).length} existing violation group(s)`);
  process.exit(0);
}
if (flag('--update')) {
  try {
    writeBaseline('boundaries', { ...baseline, violations: lowered(baseline.violations, counts) });
    console.log('[arch-boundaries] baseline lowered');
    process.exit(0);
  } catch (error) {
    console.error(`[arch-boundaries] ${error.message}`);
    process.exit(1);
  }
}

const { worse, better } = compareCounts(baseline.violations, counts);
for (const w of worse) {
  const [rule, file] = w.key.split(' ');
  console.log(`FAIL [${rule}] ${file}:${lines[w.key].join(',')} (${w.before} -> ${w.after})\n     ${ADVICE[rule]}`);
}
if (better.length)
  console.log(`[arch-boundaries] ${better.length} violation group(s) fixed; lower the baseline with --update`);
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log(
  `[arch-boundaries] ${total} known violations; ${worse.length ? `${worse.length} new or grown` : 'none new'}`,
);
if (worse.length) console.log('单跑：node scripts/gates/arch-boundaries.mjs --list');
process.exit(worse.length ? 1 : 0);
