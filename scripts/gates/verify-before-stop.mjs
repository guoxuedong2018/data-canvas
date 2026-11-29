#!/usr/bin/env node
// Pre-completion verification guard for Coding Agent Stop hooks (DC_HARNESS_EVAL D4/D6).
//
// Ensures non-doc source edits are backed by a fresh, passing `.gates/summary.json`
// (`npm run check` or `npm run gates`) before the agent declares completion.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE =
  import.meta.dirname ||
  (import.meta.url?.startsWith('file:') ? dirname(fileURLToPath(import.meta.url)) : process.cwd());
const DEFAULT_ROOT = resolve(HERE, '../..');

const isIgnoredDocOrMeta = (relPath) =>
  relPath.startsWith('docs/') ||
  relPath.endsWith('.md') ||
  relPath.startsWith('.gates/') ||
  relPath.startsWith('.builderharness/') ||
  relPath.startsWith('.claude/') ||
  relPath.startsWith('.agents/');

export function evaluateStopGuard(rootDir = DEFAULT_ROOT, hookInput = {}) {
  if (hookInput?.stop_hook_active) {
    return { allow: true, reason: 'stop_hook_active' };
  }

  let porcelain = '';
  try {
    porcelain = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
      cwd: rootDir,
      encoding: 'utf8',
    });
  } catch {
    return { allow: true, reason: 'not-a-git-worktree' };
  }

  const changedFiles = [];
  for (const rawLine of porcelain.split('\n')) {
    if (rawLine.length < 4) continue;
    const rawPath = rawLine.slice(3).trim();
    const arrowIdx = rawPath.indexOf(' -> ');
    const relPath = (arrowIdx >= 0 ? rawPath.slice(arrowIdx + 4) : rawPath).replace(/^"|"$/g, '');
    if (relPath && !isIgnoredDocOrMeta(relPath)) {
      changedFiles.push(relPath);
    }
  }

  if (changedFiles.length === 0) {
    return { allow: true, reason: 'no-source-changes' };
  }

  const summaryPath = join(rootDir, '.gates', 'summary.json');
  if (!existsSync(summaryPath)) {
    return {
      allow: false,
      reason: `检测到 ${changedFiles.length} 个源码文件改动（如 ${changedFiles[0]}），但尚未运行门禁验证。完成前请至少执行 npm run check（或 npm run gates）并确认通过。`,
    };
  }

  let summaryStat;
  let summary;
  try {
    summaryStat = statSync(summaryPath);
    summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  } catch {
    return {
      allow: false,
      reason: '无法读取 .gates/summary.json，完成前请重新运行 npm run check 并确认全部通过。',
    };
  }

  const results = Array.isArray(summary?.results) ? summary.results : [];
  const failed = results.filter((r) => r.status !== 'PASS');
  if (results.length === 0 || failed.length > 0) {
    const failedIds = failed.map((r) => r.id).join(', ') || 'unknown';
    return {
      allow: false,
      reason: `最近一次门禁存在未通过项（${failedIds}）。请修复后重新运行 npm run check 或对应门禁。`,
    };
  }

  let newestSourceMtimeMs = 0;
  for (const relPath of changedFiles) {
    const fullPath = join(rootDir, relPath);
    if (!existsSync(fullPath)) continue;
    try {
      const mtimeMs = statSync(fullPath).mtimeMs;
      if (mtimeMs > newestSourceMtimeMs) newestSourceMtimeMs = mtimeMs;
    } catch {
      // Ignore transient stat race on deleted temp files.
    }
  }

  if (newestSourceMtimeMs > summaryStat.mtimeMs + 50) {
    return {
      allow: false,
      reason: `源码在最近一次门禁运行之后又有新改动（如 ${changedFiles[0]}）。请在最后一次编辑后运行 npm run check 确认无退步。`,
    };
  }

  return { allow: true, reason: 'verified' };
}

const isMainModule =
  Boolean(process.argv[1]) &&
  import.meta.url?.startsWith('file:') &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  let hookInput = {};
  if (!process.stdin.isTTY) {
    try {
      const raw = readFileSync(0, 'utf8').trim();
      if (raw) hookInput = JSON.parse(raw);
    } catch {
      hookInput = {};
    }
  }
  const outcome = evaluateStopGuard(DEFAULT_ROOT, hookInput);
  if (process.argv.includes('--cli')) {
    if (!outcome.allow) {
      console.error(`[verify-before-stop] ${outcome.reason}`);
      process.exit(1);
    }
    process.exit(0);
  }
  if (!outcome.allow) {
    console.log(JSON.stringify({ decision: 'block', reason: outcome.reason }));
  }
}
