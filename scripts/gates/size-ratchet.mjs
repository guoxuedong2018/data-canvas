#!/usr/bin/env node
// Line-count ratchet (DC_P2_01_QUALITY_GATES, T2; verification id size-ratchet).
//
//   node scripts/gates/size-ratchet.mjs [--update | --init]
//
// Every source file over the limit is listed in scripts/gates/baselines/size.json with its
// line count and may only shrink; any other source file must stay within the limit.
// The six giant files named by the program are always tracked, whatever their size.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, compareCounts, flag, lowered, readBaseline, writeBaseline } from './lib/baseline.mjs';

const LIMIT = 600;
const GIANTS = [
  'src/lib/store.ts',
  'src/components/CanvasView.tsx',
  'src/components/FieldConfigPanel.tsx',
  'src/components/visualize/WidgetConfigPanel.tsx',
  'src/components/widgets/MarkdownWidget.tsx',
  'src/lib/collaborationManager.ts',
];

function measure() {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'server', 'scripts', 'tests'],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));
  const counts = {};
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(ROOT, file), 'utf8');
    } catch {
      continue;
    } // deleted but still in the index
    const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    if (lines > LIMIT || GIANTS.includes(file)) counts[file] = lines;
  }
  return counts;
}

const counts = measure();
const baseline = readBaseline('size');

if (flag('--init')) {
  if (baseline) {
    console.error('[size-ratchet] a baseline already exists; use --update to lower it');
    process.exit(2);
  }
  const file = writeBaseline('size', { limit: LIMIT, giants: GIANTS, files: counts });
  console.log(`[size-ratchet] baseline written for ${Object.keys(counts).length} files -> ${file}`);
  process.exit(0);
}
if (!baseline) {
  console.error('[size-ratchet] no baseline yet; record it with --init after the mechanical fix');
  process.exit(2);
}

if (flag('--update')) {
  try {
    writeBaseline('size', { ...baseline, files: lowered(baseline.files, counts) });
    console.log('[size-ratchet] baseline lowered');
    process.exit(0);
  } catch (error) {
    console.error(`[size-ratchet] ${error.message}`);
    process.exit(1);
  }
}

const { worse, better } = compareCounts(baseline.files, counts);
for (const w of worse) {
  console.log(
    w.isNew
      ? `FAIL [new-file-over-limit] ${w.key}: ${w.after} lines, limit ${LIMIT}; split it before it grows further`
      : `FAIL [file-grew] ${w.key}: baseline ${w.before} lines, now ${w.after}`,
  );
}
if (better.length) console.log(`[size-ratchet] ${better.length} file(s) shrank; lower the baseline with --update`);
console.log(
  `[size-ratchet] ${Object.keys(counts).length} tracked files; ${worse.length ? `${worse.length} problem(s)` : 'none grew'}`,
);
if (worse.length) console.log('单跑：node scripts/gates/size-ratchet.mjs');
process.exit(worse.length ? 1 : 0);
