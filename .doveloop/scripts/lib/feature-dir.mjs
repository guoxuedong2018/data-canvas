// Resolves an FRS package directory by its stable key.
// DoveLoop names packages <UTC creation date>_<KEY> under config.featuresDir; the key inside
// FRS.json is the identity, so the lookup reads manifests instead of trusting directory names.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function featuresDir(root = process.cwd()) {
  const config = JSON.parse(readFileSync(join(root, '.doveloop/config.json'), 'utf8'));
  return config.featuresDir || 'docs/features';
}

/** Returns the repository-relative package directory for `key`, or throws when it is missing or duplicated. */
export function resolveFeatureDir(key, root = process.cwd()) {
  const base = featuresDir(root);
  const matches = [];
  if (existsSync(join(root, base))) {
    for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = join(root, base, entry.name, 'FRS.json');
      if (!existsSync(manifestPath)) continue;
      try { if (JSON.parse(readFileSync(manifestPath, 'utf8')).key === key) matches.push(`${base}/${entry.name}`); } catch { /* unreadable manifests are reported by the audit */ }
    }
  }
  if (matches.length === 0) throw new Error(`FRS package for ${key} not found under ${base}/`);
  if (matches.length > 1) throw new Error(`Duplicate FRS packages for ${key}: ${matches.join(', ')}`);
  return matches[0];
}
