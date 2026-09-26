#!/usr/bin/env node
// Layer boundaries (DC_P2_01_QUALITY_GATES, T3; verification id arch-boundaries).
//
//   node scripts/gates/arch-boundaries.mjs [--update | --init] [--list]
//
// Scans UI code (src/components and src/app, API routes excluded) with the TypeScript
// compiler API and counts, per file and rule:
//   no-collab-manager-in-ui   an import of src/lib/collaborationManager
//   no-transport-in-ui        new WebSocket(...) or new EventSource(...)
//   no-interval-in-ui         setInterval(...), including window.setInterval
// Existing violations are listed in .doveloop/baselines/boundaries.json and may only
// disappear; a new one fails the gate. The rules tighten as 02 and 03 deliver.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { ROOT, compareCounts, flag, lowered, readBaseline, writeBaseline } from './lib/baseline.mjs';

const IN_SCOPE = (file) =>
  /^src\/(components|app)\//.test(file) &&
  !file.startsWith('src/app/api/') &&
  /\.(ts|tsx)$/.test(file) &&
  !/\.test\.tsx?$/.test(file);
const ADVICE = {
  'no-collab-manager-in-ui':
    'components do not talk to the realtime transport; go through src/lib (03 provides the realtime entry)',
  'no-transport-in-ui': 'only the realtime layer under src/lib creates WebSocket or EventSource connections',
  'no-interval-in-ui': 'polling timers live in src/lib; components subscribe to data instead',
};

function scan(file, text) {
  const hits = [];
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
    .filter(IN_SCOPE);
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
  `[arch-boundaries] ${total} known violations in UI code; ${worse.length ? `${worse.length} new or grown` : 'none new'}`,
);
if (worse.length) console.log('单跑：node scripts/gates/arch-boundaries.mjs --list');
process.exit(worse.length ? 1 : 0);
