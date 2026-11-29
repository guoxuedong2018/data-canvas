#!/usr/bin/env node
// Mirrors canonical skills from `.claude/skills/` to `.agents/skills/` as regular files
// (never symlinks, matching BuilderHarness's symlink-refusal security boundary).
//
//   node scripts/gates/sync-skills.mjs [--check]
import { lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE =
  import.meta.dirname ||
  (import.meta.url?.startsWith('file:') ? dirname(fileURLToPath(import.meta.url)) : process.cwd());
const ROOT = resolve(HERE, '../..');

function listRelativeFiles(baseDir, relDir = '') {
  const fullDir = join(baseDir, relDir);
  let entries;
  try {
    entries = readdirSync(fullDir, { withFileTypes: true });
  } catch {
    return { files: [], symlinks: [] };
  }
  const files = [];
  const symlinks = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.DS_Store') continue;
    const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
    const fullPath = join(baseDir, relPath);
    if (lstatSync(fullPath).isSymbolicLink()) {
      symlinks.push(relPath);
      continue;
    }
    if (entry.isDirectory()) {
      const nested = listRelativeFiles(baseDir, relPath);
      files.push(...nested.files);
      symlinks.push(...nested.symlinks);
    } else if (entry.isFile()) {
      files.push(relPath);
    }
  }
  return { files, symlinks };
}

export function verifySkillsParity(rootDir = ROOT) {
  const srcRoot = join(rootDir, '.claude', 'skills');
  const dstRoot = join(rootDir, '.agents', 'skills');
  const src = listRelativeFiles(srcRoot);
  const dst = listRelativeFiles(dstRoot);
  const problems = [];

  for (const s of src.symlinks) problems.push(`.claude/skills/${s} 是软链接（安全边界禁止软链接）`);
  for (const s of dst.symlinks) problems.push(`.agents/skills/${s} 是软链接（安全边界禁止软链接）`);
  if (src.files.length === 0) problems.push('.claude/skills 为空');

  const dstSet = new Set(dst.files);
  const srcSet = new Set(src.files);
  for (const rel of src.files) {
    if (!dstSet.has(rel)) {
      problems.push(`缺少镜像文件 .agents/skills/${rel}`);
      continue;
    }
    const a = readFileSync(join(srcRoot, rel), 'utf8');
    const b = readFileSync(join(dstRoot, rel), 'utf8');
    if (a !== b) problems.push(`内容不一致：.claude/skills/${rel} !== .agents/skills/${rel}`);
  }
  for (const rel of dst.files) {
    if (!srcSet.has(rel)) problems.push(`.agents/skills/${rel} 在 .claude/skills 中不存在`);
  }
  return { ok: problems.length === 0, count: src.files.length, problems };
}

export function syncSkills(rootDir = ROOT) {
  const srcRoot = join(rootDir, '.claude', 'skills');
  const dstRoot = join(rootDir, '.agents', 'skills');
  const src = listRelativeFiles(srcRoot);
  if (src.symlinks.length > 0) {
    throw new Error(`Refusing to sync symlinked skill files: ${src.symlinks.join(', ')}`);
  }
  rmSync(dstRoot, { recursive: true, force: true });
  for (const rel of src.files) {
    const target = join(dstRoot, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(join(srcRoot, rel)));
  }
  return src.files;
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url?.startsWith('file:') &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  if (process.argv.includes('--check')) {
    const res = verifySkillsParity(ROOT);
    if (!res.ok) {
      console.error(`[sync-skills] parity failed:\n  ${res.problems.join('\n  ')}`);
      process.exit(1);
    }
    console.log(`[sync-skills] ${res.count} skill files verified across .claude/skills and .agents/skills`);
    process.exit(0);
  }
  const synced = syncSkills(ROOT);
  console.log(`[sync-skills] mirrored ${synced.length} files from .claude/skills -> .agents/skills`);
}
