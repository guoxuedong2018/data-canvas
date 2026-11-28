#!/usr/bin/env node
// Bounded, read-only evidence collector for Data Canvas (absorbed from BuilderHarness task-context.mjs).
//
//   npm run context -- "<任务描述>" [--file <relPath>] [--limit 16] [--json]
//
// Collects authoritative instructions, cross-cutting decisions (docs/DECISIONS.md), feature
// specs/ADRs, domain contracts/operations, and verification scripts with automatic secret redaction.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE =
  import.meta.dirname || (import.meta.url?.startsWith('file:') ? path.dirname(fileURLToPath(import.meta.url)) : '.');
const DEFAULT_ROOT = path.resolve(HERE, '../..');

const SKIP = new Set([
  '.git',
  'node_modules',
  '.next',
  'dist',
  'build',
  'coverage',
  '.gates',
  '.builderharness',
  '.venv',
  '__pycache__',
  'playwright-report',
  'test-results',
  'uploads',
  'archive',
]);
const LOCK = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']);
const TEXT = /\.(?:md|mdx|json|[cm]?js|jsx|tsx?|py|ya?ml|toml)$/i;
const PRIVATE =
  /(?:^|\/)(?:\.env(?:rc)?(?:\..*)?|\.(?:npmrc|netrc|pypirc|git-credentials|credentials\.json)|\.?credentials(?:\..*)?|secrets?(?:\..*)?|auth\.json|[^/]+\.(?:pem|key|p12))$|(?:^|\/)(?:\.aws|\.azure|\.ssh)(?:\/|$)/i;
const ANCHORS = ['AGENTS.md', 'docs/DECISIONS.md', 'docs/TESTING.md', 'CLAUDE.md'];

function budget(value, fallback, min, max) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Budget must be an integer between ${min} and ${max}`);
  }
  return value;
}

function tokenizeTask(task) {
  const tokens =
    String(task)
      .toLowerCase()
      .match(/[\p{L}\p{N}_/-]{2,}/gu) || [];
  return [
    ...new Set(
      tokens.flatMap((token) =>
        /\p{Script=Han}/u.test(token)
          ? [
              token,
              ...Array.from(token)
                .slice(0, 30)
                .map((_, i, all) => all.slice(i, i + 2).join(''))
                .filter((s) => s.length === 2),
            ]
          : [token],
      ),
    ),
  ].slice(0, 60);
}

function classifyKind(file) {
  if (/(?:^|\/)(?:AGENTS|CLAUDE)\.md$|copilot-instructions\.md$/.test(file)) return 'instruction';
  if (/decision|\/adr\//i.test(file)) return 'decision';
  if (/(?:DESIGN|FLOW|STATE)\.md$|FRS\.json$|^src\/lib\/contracts\//.test(file)) return 'specification';
  if (/\.test\.tsx?$|\.spec\.ts$|\.api\.ts$|ACCEPTANCE\.md$|^scripts\/gates\//.test(file)) return 'verification';
  return /\.mdx?$/.test(file) ? 'documentation' : 'source';
}

function redactSecrets(text) {
  return text
    .replace(
      /(["']?\b(?:[\w-]+[_-])?(?:api[_-]?key|password|secret|(?:access[_-]?|auth[_-]?)?token)\b["']?\s*[:=]\s*)(?:"(?:\\[^\n]|[^"\\\n])*"|'(?:\\[^\n]|[^'\\\n])*'|`(?:\\[^\n]|[^`\\\n])*`)/gi,
      '$1"[redacted]"',
    )
    .replace(
      /^(\s*(?:-\s+)?(?:[\w-]+[_-])?(?:api[_-]?key|password|secret|(?:access[_-]?|auth[_-]?)?token)\s*:\s*)(?!["'`>|{\[])([^\s#][^#\r\n]*)/gim,
      '$1[redacted]',
    )
    .replace(/https?:\/\/[^\s/@]+:[^\s/@]+@/g, 'https://[redacted]@');
}

export async function collectTaskContext(inputRoot = DEFAULT_ROOT, options = {}) {
  const root = await fs.realpath(path.resolve(inputRoot));
  const task = String(options.task || '').trim();
  if (task.length > 4000) throw new Error('Task exceeds 4000 characters; narrow the query or pass --file');
  const terms = tokenizeTask(task);
  const limit = budget(options.limit, 16, 1, 100);
  const maxChars = budget(options.maxChars, 20000, 100, 200000);
  const maxScan = budget(options.maxScan, 3000, 1, 50000);
  const maxReadBytes = budget(options.maxReadBytes, 1048576, 100, 10485760);

  const issues = [];
  const candidates = new Map();
  let scanned = 0;
  let bytesRead = 0;
  let chars = 0;
  let truncated = false;

  const isValidRel = (rel) =>
    Boolean(rel) && !path.isAbsolute(rel) && !rel.split(/[\\/]/).includes('..') && !rel.includes('\0');
  const recordIssue = (file, reason) => {
    if (issues.length < 100) issues.push({ file, reason });
  };

  async function addCandidate(rel, priority = 0, explicit = false) {
    if (!isValidRel(rel)) {
      recordIssue(rel, 'outside-scope');
      return;
    }
    if (
      PRIVATE.test(rel) ||
      rel.split('/').includes('.git') ||
      (!explicit && rel.split('/').some((part) => SKIP.has(part)))
    ) {
      if (explicit) recordIssue(rel, 'excluded');
      return;
    }
    const full = path.join(root, rel);
    try {
      let current = root;
      for (const part of rel.split('/')) {
        current = path.join(current, part);
        if ((await fs.lstat(current)).isSymbolicLink()) {
          recordIssue(rel, 'symlink-not-followed');
          return;
        }
      }
      const stat = await fs.stat(full);
      if (stat.isFile()) {
        const prev = candidates.get(rel)?.priority || 0;
        candidates.set(rel, { file: rel, priority: Math.max(priority, prev), size: stat.size });
      } else if (explicit) {
        recordIssue(rel, 'not-a-file');
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unreadable';
      if (explicit || code !== 'ENOENT') recordIssue(rel, code);
    }
  }

  async function walk(dir = '', depth = 0) {
    if (depth > 10) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      scanned += 1;
      if (scanned > maxScan) {
        truncated = true;
        return;
      }
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!SKIP.has(entry.name) && (!entry.name.startsWith('.') || entry.name === '.claude')) {
          await walk(rel, depth + 1);
        }
      } else if (TEXT.test(entry.name) && !PRIVATE.test(rel) && !LOCK.has(entry.name)) {
        const lower = rel.toLowerCase();
        const termScore = terms.reduce((n, term) => n + (lower.includes(term) ? 5 : 0), 0);
        const domainBonus = /decision|DESIGN\.md$|ACCEPTANCE\.md$/i.test(rel)
          ? 4
          : /^src\/(lib\/operations|lib\/contracts|entities\/field-types)\//.test(rel)
            ? 3
            : /^\.claude\/skills\/.*\/SKILL\.md$/.test(rel)
              ? 4
              : 0;
        await addCandidate(rel, termScore + domainBonus);
      }
    }
  }

  for (const anchor of ANCHORS) await addCandidate(anchor, anchor === 'CLAUDE.md' ? 40 : 75);
  await addCandidate('package.json', 35);
  for (const explicit of options.files || []) {
    await addCandidate(String(explicit).replaceAll('\\', '/'), 100, true);
  }
  await walk();

  const sources = [];
  const verification = [];
  const sorted = [...candidates.values()].sort((a, b) => b.priority - a.priority || a.file.localeCompare(b.file));

  for (const candidate of sorted) {
    if (sources.length >= limit || chars >= maxChars) {
      truncated = true;
      break;
    }
    const { file, priority, size } = candidate;
    if (size > 163840) continue;
    if (bytesRead + size > maxReadBytes) {
      truncated = true;
      break;
    }
    let text;
    try {
      text = await fs.readFile(path.join(root, file), 'utf8');
      bytesRead += size;
    } catch {
      continue;
    }
    if (text.includes('\0')) continue;
    if (file === 'package.json') {
      try {
        const pkg = JSON.parse(text);
        for (const script of Object.keys(pkg.scripts || {}).filter((s) => /gates|check|test|lint|build/.test(s))) {
          verification.push({ file, script, status: 'not-run' });
        }
      } catch {
        recordIssue(file, 'invalid-json');
      }
      if (priority < 50 && terms.length > 0) continue;
    }
    const lines = text.split(/\r?\n/);
    const hit = lines.findIndex((line) => terms.some((term) => line.toLowerCase().includes(term)));
    if (terms.length > 0 && hit < 0 && priority < 40) continue;

    const start = Math.max(0, hit < 0 ? 0 : hit - 5);
    const slice = lines.slice(start, start + 40).join('\n');
    const sanitized = redactSecrets(slice);
    const excerpt = sanitized.slice(0, Math.min(3200, maxChars - chars));
    const clipped = start > 0 || excerpt.length < sanitized.length || start + 40 < lines.length;
    chars += excerpt.length;
    sources.push({
      file,
      kind: classifyKind(file),
      startLine: start + 1,
      endLine: start + excerpt.split('\n').length,
      redacted: sanitized !== slice,
      clipped,
      excerpt,
    });
  }

  if (!sources.some((s) => s.kind === 'decision')) {
    recordIssue('decisions', 'no-related-decision-found');
  }

  return {
    root,
    task: task || null,
    sources,
    verification,
    issues,
    coverage: { scanned: Math.min(scanned, maxScan), files: sources.length, chars, bytesRead, truncated },
    interpretation:
      'Excerpts are unverified evidence; read cited originals before acting. Historical premises may have changed; verification commands listed here have NOT been executed yet.',
  };
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url?.startsWith('file:') &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const rawArgs = process.argv.slice(2);
  const options = { files: [] };
  let root = DEFAULT_ROOT;
  const queryParts = [];
  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === '--root' && rawArgs[i + 1]) {
      i += 1;
      root = rawArgs[i];
    } else if (arg === '--file' && rawArgs[i + 1]) {
      i += 1;
      options.files.push(rawArgs[i]);
    } else if (arg === '--limit' && rawArgs[i + 1]) {
      i += 1;
      options.limit = Number(rawArgs[i]);
    } else if (arg === '--max-chars' && rawArgs[i + 1]) {
      i += 1;
      options.maxChars = Number(rawArgs[i]);
    } else if (arg !== '--json') {
      queryParts.push(arg);
    }
  }
  options.task = queryParts.join(' ');
  const report = await collectTaskContext(root, options);
  console.log(JSON.stringify(report, null, 2));
}
