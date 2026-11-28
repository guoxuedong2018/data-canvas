import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { evaluateStopGuard } from '../../scripts/gates/verify-before-stop.mjs';

const tempDirs: string[] = [];

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dc-stop-guard-'));
  tempDirs.push(dir);
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src/index.ts'), 'export const v = 1;\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('verify-before-stop guard', () => {
  it('allows stopping when working tree is clean or only markdown docs changed', () => {
    const dir = makeRepo();
    expect(evaluateStopGuard(dir)).toMatchObject({ allow: true, reason: 'no-source-changes' });

    mkdirSync(join(dir, 'docs'), { recursive: true });
    writeFileSync(join(dir, 'docs/NOTE.md'), '# note\n');
    writeFileSync(join(dir, 'README.md'), '# readme\n');
    expect(evaluateStopGuard(dir)).toMatchObject({ allow: true, reason: 'no-source-changes' });
  });

  it('blocks when source changed without a fresh passing gate summary, and allows once verified', () => {
    const dir = makeRepo();
    const srcFile = join(dir, 'src/index.ts');
    writeFileSync(srcFile, 'export const v = 2;\n');
    expect(evaluateStopGuard(dir).allow).toBe(false);

    mkdirSync(join(dir, '.gates'), { recursive: true });
    const summaryPath = join(dir, '.gates/summary.json');
    writeFileSync(summaryPath, JSON.stringify({ totalMs: 100, results: [{ id: 'typecheck', status: 'PASS' }] }));
    const now = new Date();
    const earlier = new Date(now.getTime() - 5_000);
    utimesSync(srcFile, earlier, earlier);
    utimesSync(summaryPath, now, now);
    expect(evaluateStopGuard(dir)).toMatchObject({ allow: true, reason: 'verified' });

    const later = new Date(now.getTime() + 5_000);
    utimesSync(srcFile, later, later);
    expect(evaluateStopGuard(dir).allow).toBe(false);
  });

  it('always allows when stop_hook_active is true to prevent infinite loops', () => {
    const dir = makeRepo();
    writeFileSync(join(dir, 'src/index.ts'), 'export const v = 3;\n');
    expect(evaluateStopGuard(dir, { stop_hook_active: true })).toMatchObject({
      allow: true,
      reason: 'stop_hook_active',
    });
  });
});
