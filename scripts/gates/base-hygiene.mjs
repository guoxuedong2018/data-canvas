#!/usr/bin/env node
// Base hygiene gate (DC_P2_01_QUALITY_GATES, T8; verification id base-hygiene).
//
//   node scripts/gates/base-hygiene.mjs [--json]
//
// Checks that the same.new scaffold leftovers and the dead lint setup stay gone:
// no third-party JSX runtime, no unpinned remote script in the root layout,
// Biome as the only linter, and a .gitignore that does not swallow package.json
// or the workflows directory. The build-output check is skipped when there is no
// build to look at; `npm run gates` always builds before running this gate.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const json = process.argv.includes('--json');
const results = [];

const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : null);
const check = (id, title, ok, detail = '') => results.push({ id, title, ok: Boolean(ok), detail });

// --- the scaffold's JSX runtime ---------------------------------------------
const tsconfig = read('tsconfig.json') || '';
check(
  'jsx-runtime',
  'tsconfig 不使用第三方 JSX 运行时',
  !/"jsxImportSource"/.test(tsconfig),
  'tsconfig.json 里仍有 jsxImportSource；React 自带的运行时不需要它',
);

// --- remote scripts in the document shell ------------------------------------
const layout = read('src/app/layout.tsx') || '';
const remoteScripts = [...layout.matchAll(/src=\{?['"`](https?:)?\/\/([^'"`]+)['"`]/g)].map((m) => m[2]);
check(
  'no-remote-script',
  '根布局不加载远端第三方脚本',
  remoteScripts.length === 0,
  `src/app/layout.tsx 仍在加载：${remoteScripts.join(', ')}。它与登录令牌同源，且没有锁版本`,
);

// --- dependencies and the lint entry point -----------------------------------
const pkg = JSON.parse(read('package.json') || '{}');
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
const banned = [
  'same-runtime',
  'eslint',
  'eslint-config-next',
  '@eslint/eslintrc',
  'bun',
  'better-sqlite3',
  '@types/better-sqlite3',
  '@prisma/driver-adapter-utils',
  '@svgr/webpack',
];
const stillDeclared = banned.filter((name) => name in deps);
check(
  'no-dead-deps',
  '已移除的依赖没有回到 package.json',
  stillDeclared.length === 0,
  `仍然声明：${stillDeclared.join(', ')}`,
);
check(
  'lint-is-biome',
  'lint 与 format 脚本走 Biome',
  /biome/.test(pkg.scripts?.lint || '') &&
    /biome/.test(pkg.scripts?.format || '') &&
    !/next lint|bunx/.test(`${pkg.scripts?.lint} ${pkg.scripts?.format}`),
  `lint=${pkg.scripts?.lint} format=${pkg.scripts?.format}`,
);
check(
  'no-eslint-config',
  'ESLint 配置文件已删除',
  !['eslint.config.mjs', 'eslint.config.js', '.eslintrc', '.eslintrc.json', '.eslintrc.js'].some((f) =>
    existsSync(join(ROOT, f)),
  ),
  '仓库里仍有 ESLint 配置，两套 linter 并存是负债',
);

// --- .gitignore --------------------------------------------------------------
const gitignore = (read('.gitignore') || '').split('\n').map((l) => l.trim());
check(
  'gitignore-package-json',
  '.gitignore 不忽略任意目录下的 package.json',
  !gitignore.includes('package.json'),
  '第 71 行那条裸 package.json 规则会让子目录里新建的清单无法提交',
);
check('gitignore-workflows', '.gitignore 不忽略 /.github', !gitignore.includes('/.github'), 'CI 工作流必须能被提交');

// --- build output ------------------------------------------------------------
const buildDir = join(ROOT, '.next');
if (existsSync(join(buildDir, 'BUILD_ID'))) {
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(js|mjs|cjs)$/.test(entry)) continue;
      if (readFileSync(full, 'utf8').includes('bippy')) hits.push(relative(ROOT, full));
    }
  };
  for (const sub of ['static', 'server']) {
    const dir = join(buildDir, sub);
    if (existsSync(dir)) walk(dir);
  }
  check('no-bippy', '构建产物里没有 bippy', hits.length === 0, `仍然打进了：${hits.slice(0, 5).join(', ')}`);
} else {
  check('no-bippy', '构建产物里没有 bippy', true, '跳过：没有 .next 构建产物');
}

// --- report ------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
if (json) {
  console.log(JSON.stringify({ ok: failed.length === 0, results }, null, 2));
} else {
  for (const r of results)
    console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.id}] ${r.title}${r.ok ? '' : `\n     ${r.detail}`}`);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) console.log(`单跑：node scripts/gates/base-hygiene.mjs`);
}
process.exit(failed.length === 0 ? 0 : 1);
