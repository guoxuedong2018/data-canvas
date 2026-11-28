#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifySkillsParity } from './sync-skills.mjs';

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
  'xlsx',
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
const foreignLockfiles = ['bun.lock', 'bun.lockb', 'yarn.lock', 'pnpm-lock.yaml'].filter((f) =>
  existsSync(join(ROOT, f)),
);
check(
  'single-lockfile',
  '只保留 package-lock.json 唯一锁文件',
  existsSync(join(ROOT, 'package-lock.json')) && foreignLockfiles.length === 0,
  `检测到多余锁文件或缺失 package-lock.json：${foreignLockfiles.join(', ')}`,
);
check(
  'no-netlify-scaffold',
  '脚手架遗留的 netlify.toml 已移除',
  !existsSync(join(ROOT, 'netlify.toml')),
  '仓库根目录仍存在脚手架遗留的 netlify.toml',
);
const missingScriptFiles = [];
for (const [scriptName, cmd] of Object.entries(pkg.scripts || {})) {
  for (const match of String(cmd).matchAll(/(?:^|\s)(?:\.\/)?(scripts\/[^\s"']+\.(?:mjs|js|ts|sh))\b/g)) {
    if (!existsSync(join(ROOT, match[1]))) missingScriptFiles.push(`${scriptName} -> ${match[1]}`);
  }
}
check(
  'script-targets-exist',
  'package.json scripts 引用的本地脚本均存在',
  missingScriptFiles.length === 0,
  `悬空脚本引用：${missingScriptFiles.join(', ')}`,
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

// --- multi-host skills & decision anchors ------------------------------------
const skillsParity = verifySkillsParity(ROOT);
check(
  'skills-parity',
  '.claude/skills 与 .agents/skills 保持无软链字节级同步',
  skillsParity.ok,
  `${skillsParity.problems.join('；')}（可执行 npm run skills:sync 同步）`,
);
check(
  'decisions-anchor',
  '跨需求决策日志 docs/DECISIONS.md 与规格模板 docs/templates/ 完整存在',
  existsSync(join(ROOT, 'docs/DECISIONS.md')) && existsSync(join(ROOT, 'docs/templates/DESIGN.md')),
  '缺少 docs/DECISIONS.md 或 docs/templates/DESIGN.md',
);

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
  if (failed.length) console.log('单跑：node scripts/gates/base-hygiene.mjs');
}
process.exit(failed.length === 0 ? 0 : 1);
