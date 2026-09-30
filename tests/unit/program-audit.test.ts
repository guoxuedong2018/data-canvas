// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Exercises scripts/gates/phase2-program-audit.mjs (T9) against throwaway fixtures, so
// each failure rule is proven to fire rather than assumed.
const PROGRAM = 'DATA_CANVAS_PHASE2_FRONTEND_REFACTOR';
const HEAD = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

function fixture(child: Record<string, unknown>, metrics: Record<string, unknown>[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'program-audit-'));
  const write = (dir: string, manifest: Record<string, unknown>) => {
    mkdirSync(join(root, 'features', dir), { recursive: true });
    writeFileSync(join(root, 'features', dir, 'FRS.json'), JSON.stringify(manifest));
  };
  write('p', { key: PROGRAM, status: 'draft', outcomeMetrics: metrics });
  write('c', { key: 'CHILD', parentKey: PROGRAM, ...child });
  writeFileSync(
    join(root, 'export.json'),
    JSON.stringify({
      superseded: {},
      features: [{ key: 'CHILD', parentKey: PROGRAM, status: String(child.status) }],
    }),
  );
  return root;
}

function audit(root: string, ...extra: string[]) {
  const res = spawnSync(
    'node',
    [
      'scripts/gates/phase2-program-audit.mjs',
      '--json',
      '--features-dir',
      join(root, 'features'),
      '--export',
      join(root, 'export.json'),
      ...extra,
    ],
    { encoding: 'utf8' },
  );
  return { code: res.status, report: JSON.parse(res.stdout) as { problems: { rule: string }[] } };
}

const delivered = (commit: string, evidenceCommit = commit) => ({
  status: 'delivered',
  deliveryCommit: commit,
  reviewApprovedAt: '2026-09-24T00:00:00.000Z',
  acceptance: [{ id: 'F1', kind: 'functional', statement: 's' }],
  verification: [{ id: 'check', required: true, criteria: ['F1'] }],
  acceptanceEvidence: [
    {
      criterionId: 'F1',
      status: 'passed',
      method: 'verification',
      verificationId: 'check',
      commit: evidenceCommit,
      recordedAt: '2026-09-24T00:00:00.000Z',
    },
  ],
});

describe('phase2-program-audit', () => {
  it('passes a delivered child whose evidence is bound to a reachable delivery commit', () => {
    const { code, report } = audit(fixture(delivered(HEAD)));
    expect(report.problems).toEqual([]);
    expect(code).toBe(0);
  });

  it('fails when evidence is bound to another commit', () => {
    const { code, report } = audit(fixture(delivered(HEAD, 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef')));
    expect(code).toBe(1);
    expect(report.problems.map((p) => p.rule)).toContain('evidence-commit-mismatch');
  });

  it('fails when the delivery commit is not in the history of HEAD', () => {
    const { report } = audit(fixture(delivered('0123456789012345678901234567890123456789')));
    expect(report.problems.map((p) => p.rule)).toContain('delivery-commit-unreachable');
  });

  it('fails on a metric that uses 0 for "not measured"', () => {
    const root = fixture({ status: 'draft' }, [{ key: 'm', baseline: 5, currentValue: 0, status: 'unknown' }]);
    const { code, report } = audit(root, '--progress');
    expect(code).toBe(1);
    expect(report.problems.map((p) => p.rule)).toContain('zero-fill');
  });

  it('separates progress mode from completion', () => {
    const root = fixture({ status: 'executing' });
    expect(audit(root, '--progress').code).toBe(0);
    const complete = audit(root);
    expect(complete.code).toBe(1);
    expect(complete.report.problems.map((p) => p.rule)).toContain('child-not-delivered');
  });
});
