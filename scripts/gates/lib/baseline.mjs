// Shared helpers for the ratchet gates (DC_P2_01_QUALITY_GATES): a baseline file under
// scripts/gates/baselines that may only move in the good direction.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

export function baselinePath(name) {
  return join(ROOT, 'scripts', 'gates', 'baselines', `${name}.json`);
}

export function readBaseline(name) {
  const file = baselinePath(name);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export function writeBaseline(name, data) {
  const file = baselinePath(name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...data, updatedAt: new Date().toISOString() }, null, 2)}\n`);
  return file;
}

/**
 * Compares measured counts with the baseline, key by key.
 * Returns the keys that got worse, the keys that improved, and keys absent from the
 * baseline that now have a non-zero count (new violations).
 */
export function compareCounts(baseline, measured) {
  const worse = [];
  const better = [];
  for (const [key, value] of Object.entries(measured)) {
    const before = baseline[key];
    if (before === undefined) {
      if (value > 0) worse.push({ key, before: 0, after: value, isNew: true });
    } else if (value > before) worse.push({ key, before, after: value });
    else if (value < before) better.push({ key, before, after: value });
  }
  for (const [key, before] of Object.entries(baseline)) {
    if (!(key in measured) && before > 0) better.push({ key, before, after: 0 });
  }
  return { worse, better };
}

/** Lowers a baseline to the measured values; refuses to raise any key. */
export function lowered(baseline, measured) {
  const next = {};
  for (const [key, value] of Object.entries(measured)) {
    const before = baseline[key];
    if (before === undefined && value > 0)
      throw new Error(`refusing to add ${key}=${value}: a baseline can only go down`);
    if (before !== undefined && value > before) throw new Error(`refusing to raise ${key} from ${before} to ${value}`);
    if (value > 0) next[key] = value;
  }
  return next;
}

export const args = process.argv.slice(2);
export const flag = (name) => args.includes(name);
