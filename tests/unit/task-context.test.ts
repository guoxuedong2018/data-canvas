import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { collectTaskContext } from '../../scripts/gates/task-context.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('task-context collector', () => {
  it('prioritizes AGENTS.md and docs/DECISIONS.md, matches Chinese bigrams, and redacts secrets', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dc-ctx-'));
    tempDirs.push(root);
    mkdirSync(join(root, 'docs'), { recursive: true });
    mkdirSync(join(root, 'src/lib/operations'), { recursive: true });

    writeFileSync(join(root, 'AGENTS.md'), '# Constitution\napi_key = "sk-live-secret-123"\n');
    writeFileSync(join(root, 'docs/DECISIONS.md'), '### 2026-11-28 · 持久锁统一校验\n持久锁在 operations 层生效。\n');
    writeFileSync(join(root, 'src/lib/operations/cells.ts'), 'export function writeCells() { /* 持久锁 */ }\n');
    writeFileSync(join(root, '.env'), 'JWT_SECRET=do-not-read-me\n');
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'test', scripts: { check: 'node check.mjs', gates: 'node gates.mjs' } }),
    );

    const ctx = await collectTaskContext(root, { task: '修改单元格持久锁写入逻辑' });
    const files = ctx.sources.map((s: { file: string }) => s.file);

    expect(files).toContain('AGENTS.md');
    expect(files).toContain('docs/DECISIONS.md');
    expect(files).toContain('src/lib/operations/cells.ts');
    expect(files).not.toContain('.env');

    const agentsEntry = ctx.sources.find((s: { file: string }) => s.file === 'AGENTS.md');
    expect(agentsEntry?.redacted).toBe(true);
    expect(agentsEntry?.excerpt).toContain('[redacted]');
    expect(agentsEntry?.excerpt).not.toContain('sk-live-secret-123');
    expect(ctx.verification.map((v: { script: string }) => v.script)).toEqual(['check', 'gates']);
  });
});
