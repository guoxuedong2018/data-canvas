#!/usr/bin/env node
// Program audit for DATA_CANVAS_PHASE2_FRONTEND_REFACTOR (DC_P2_01_QUALITY_GATES, T9).
//
//   node scripts/gates/phase2-program-audit.mjs [--progress] [--json]
//        [--features-dir docs/features] [--export <frs-export.json>]
//
// Reads every local FRS package and checks the things that must hold for the program
// at any time:
//   - a delivered child has a delivery commit that is an ancestor of HEAD, a recorded
//     human review, and for every acceptance criterion its latest evidence passed and
//     is bound to that commit, and every required verification is evidenced there;
//   - the program's outcome metrics carry a baseline, never use 0 as a stand-in for
//     "not measured", and never claim a status without a value.
// --progress stops there and prints the progress table (used while children are still
// in flight, and on 01's delivery commit). The default mode additionally requires every
// active child to be delivered, which is what the program's P1 means.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const PROGRAM_KEY = 'DATA_CANVAS_PHASE2_FRONTEND_REFACTOR';
const featuresDir = resolve(ROOT, option('--features-dir', 'docs/features'));
const exportFile = resolve(ROOT, option('--export', 'docs/features/20260914_DC_P2_00_DESIGN_BASELINE/frs-export.json'));
const progressOnly = flag('--progress');
const asJson = flag('--json');

const problems = [];
const fail = (where, rule, message) => problems.push({ where, rule, message });

// --- load the local packages --------------------------------------------------
const manifests = new Map();
for (const entry of existsSync(featuresDir) ? readdirSync(featuresDir) : []) {
  const file = join(featuresDir, entry, 'FRS.json');
  if (!existsSync(file)) continue;
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifests.set(manifest.key, { manifest, dir: entry });
}
const program = manifests.get(PROGRAM_KEY)?.manifest;
if (!program) {
  console.error(`[program-audit] no local package for ${PROGRAM_KEY} under ${featuresDir}`);
  process.exit(2);
}

// The child list comes from the cloud export that 00 delivered; superseded keys drop out.
const exported = JSON.parse(readFileSync(exportFile, 'utf8'));
const superseded = new Set(Object.keys(exported.superseded || {}));
const children = exported.features
  .filter((f) => f.parentKey === PROGRAM_KEY && !superseded.has(f.key))
  .map((f) => ({ key: f.key, exportedStatus: f.status }));

const git = (...argv) =>
  execFileSync('git', argv, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const isAncestor = (commit) => {
  try {
    git('merge-base', '--is-ancestor', commit, 'HEAD');
    return true;
  } catch {
    return false;
  }
};

// --- delivered children: evidence bound to the delivery commit ----------------
const rows = [];
for (const child of children) {
  const local = manifests.get(child.key)?.manifest;
  const status = local?.status ?? child.exportedStatus;
  const row = {
    key: child.key,
    status,
    package: local ? 'yes' : 'no',
    deliveryCommit: local?.deliveryCommit?.slice(0, 7) ?? '',
    evidence: '',
  };
  if (status === 'delivered') {
    if (!local) {
      fail(
        child.key,
        'delivered-without-package',
        'delivered in the cloud export but there is no local FRS package to check its evidence',
      );
    } else {
      const commit = local.deliveryCommit;
      if (!commit) fail(child.key, 'no-delivery-commit', 'status is delivered but deliveryCommit is empty');
      else if (!isAncestor(commit))
        fail(
          child.key,
          'delivery-commit-unreachable',
          `delivery commit ${commit.slice(0, 7)} is not an ancestor of HEAD (squash merge or lost history?)`,
        );
      if (!local.reviewApprovedAt) fail(child.key, 'no-human-review', 'delivered without a recorded human review');
      const latest = new Map();
      for (const ev of local.acceptanceEvidence || []) {
        const prev = latest.get(ev.criterionId);
        if (!prev || String(ev.recordedAt) >= String(prev.recordedAt)) latest.set(ev.criterionId, ev);
      }
      let ok = 0;
      for (const criterion of local.acceptance || []) {
        const ev = latest.get(criterion.id);
        if (!ev) fail(child.key, 'missing-evidence', `criterion ${criterion.id} has no evidence`);
        else if (ev.status !== 'passed')
          fail(child.key, 'evidence-not-passed', `criterion ${criterion.id}: latest evidence is ${ev.status}`);
        else if (commit && ev.commit !== commit)
          fail(
            child.key,
            'evidence-commit-mismatch',
            `criterion ${criterion.id}: evidence is bound to ${String(ev.commit).slice(0, 7)}, delivery commit is ${commit.slice(0, 7)}`,
          );
        else ok++;
      }
      for (const ref of local.verification || []) {
        if (typeof ref === 'string' || !ref.required) continue;
        const has = (local.acceptanceEvidence || []).some(
          (ev) => ev.verificationId === ref.id && ev.status === 'passed' && ev.commit === commit,
        );
        if (!has)
          fail(
            child.key,
            'verification-not-evidenced',
            `required verification ${ref.id} has no passing evidence at the delivery commit`,
          );
      }
      row.evidence = `${ok}/${(local.acceptance || []).length}`;
    }
  }
  rows.push(row);
}

// --- outcome metrics: no zero-fill, no status without a value ------------------
const measuredStatuses = new Set(['met', 'on_track', 'at_risk', 'missed']);
const isZero = (v) => v === 0 || v === '0';
const isEmpty = (v) => v === undefined || v === null || v === '';
for (const metric of program.outcomeMetrics || []) {
  const where = `${PROGRAM_KEY}:${metric.key}`;
  if (isEmpty(metric.baseline))
    fail(
      where,
      'missing-baseline',
      'the metric has no baseline; write 待测 and status unknown if it has not been measured',
    );
  if (isZero(metric.baseline) && !metric.dataSource)
    fail(where, 'zero-baseline-without-source', 'a baseline of 0 needs the data source that measured it');
  if (metric.baseline === '待测' && !['unknown', 'not_started'].includes(metric.status))
    fail(where, 'unmeasured-baseline-with-status', `baseline is 待测 but status is ${metric.status}`);
  if (isZero(metric.currentValue) && !metric.recordedAt)
    fail(where, 'zero-fill', 'currentValue is 0 without recordedAt: 0 is not a stand-in for "not measured"');
  if (measuredStatuses.has(metric.status) && isEmpty(metric.currentValue))
    fail(where, 'status-without-value', `status ${metric.status} needs a currentValue`);
}

// --- program completion (default mode only) -----------------------------------
const undelivered = rows.filter((r) => r.status !== 'delivered');
if (!progressOnly) {
  for (const r of undelivered)
    fail(r.key, 'child-not-delivered', `status is ${r.status}; the program's P1 needs every active child delivered`);
}

// --- report --------------------------------------------------------------------
if (asJson) {
  console.log(
    JSON.stringify(
      { ok: problems.length === 0, mode: progressOnly ? 'progress' : 'complete', children: rows, problems },
      null,
      2,
    ),
  );
} else {
  console.log(`[program-audit] ${PROGRAM_KEY} — mode: ${progressOnly ? 'progress' : 'complete'}`);
  console.log('');
  console.log('| child | status | local package | delivery commit | evidence |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const r of rows) console.log(`| ${r.key} | ${r.status} | ${r.package} | ${r.deliveryCommit} | ${r.evidence} |`);
  console.log('');
  console.log(
    `${rows.length - undelivered.length}/${rows.length} children delivered; ${(program.outcomeMetrics || []).length} outcome metrics checked`,
  );
  if (problems.length) {
    console.log('');
    for (const p of problems) console.log(`FAIL [${p.rule}] ${p.where}: ${p.message}`);
    console.log('\n单跑：node scripts/gates/phase2-program-audit.mjs' + (progressOnly ? ' --progress' : ''));
  } else {
    console.log('PASS');
  }
}
process.exit(problems.length === 0 ? 0 : 1);
