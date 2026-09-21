#!/usr/bin/env node
// Scores a filled task CSV against golden.csv field by field (DC_P2_00_DESIGN_BASELINE, F2).
// Usage: node .doveloop/scripts/score-human-baseline.mjs <task> <filled.csv>
//   <task> is extraction | cleaning | classification
// Matching is exact after trimming; multi-value fields ("|" separated) compare as sets.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveFeatureDir } from './lib/feature-dir.mjs';

const [task, filledPath] = process.argv.slice(2);
if (!task || !filledPath) { console.error('usage: score-human-baseline.mjs <task> <filled.csv>'); process.exit(64); }
const TARGETS = {
  extraction: ['品牌', '净含量数值', '净含量单位', '生产日期', '保质期天数', '价格元', '产地省份'],
  cleaning: ['公司名称规范', '联系电话规范', '省份', '城市', '金额元'],
  classification: ['主类别', '情绪', '标签'],
};
if (!TARGETS[task]) { console.error(`unknown task ${task}`); process.exit(64); }

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const normalize = (field, value) => {
  const v = (value ?? '').trim();
  if (field === '标签') return v.split(/[|,，、]/).map((s) => s.trim()).filter(Boolean).sort().join('|');
  if (['净含量数值', '保质期天数', '价格元', '金额元'].includes(field) && v !== '' && !Number.isNaN(Number(v))) return String(Number(v));
  return v;
};

const golden = parseCsv(readFileSync(join(process.cwd(), resolveFeatureDir('DC_P2_00_DESIGN_BASELINE'), 'baseline/tasks', task, 'golden.csv'), 'utf8'));
const filled = new Map(parseCsv(readFileSync(filledPath, 'utf8')).map((r) => [r['编号'], r]));
const perField = Object.fromEntries(TARGETS[task].map((f) => [f, { correct: 0, total: 0 }]));
const mistakes = [];
let missingRows = 0;
for (const g of golden) {
  const f = filled.get(g['编号']);
  if (!f) { missingRows++; continue; }
  for (const field of TARGETS[task]) {
    perField[field].total++;
    if (normalize(field, f[field]) === normalize(field, g[field])) perField[field].correct++;
    else if (mistakes.length < 50) mistakes.push({ id: g['编号'], field, expected: g[field], actual: f[field] ?? '' });
  }
}
const totals = Object.values(perField).reduce((a, v) => ({ correct: a.correct + v.correct, total: a.total + v.total }), { correct: 0, total: 0 });
const pct = (c, t) => (t ? Math.round((c / t) * 1000) / 10 : null);
console.log(JSON.stringify({
  task,
  goldenRows: golden.length,
  missingRows,
  fieldAccuracyPct: Object.fromEntries(Object.entries(perField).map(([k, v]) => [k, pct(v.correct, v.total)])),
  overallAccuracyPct: pct(totals.correct, totals.total),
  firstMistakes: mistakes.slice(0, 20),
}, null, 2));
