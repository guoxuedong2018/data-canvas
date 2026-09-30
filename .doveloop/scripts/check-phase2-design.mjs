#!/usr/bin/env node
// Phase-2 design audit (DC_P2_00_DESIGN_BASELINE, verification id phase2-design-audit).
//
//   node .doveloop/scripts/check-phase2-design.mjs [--json]
//
// Checks that the 00 deliverables exist, that JSON deliverables pass the schemas in ./schemas,
// that required sections are present, that the verification plan matches the cloud FRS export,
// that the FRS dependency graph has no cycle, and that the 00 and program FRS packages follow
// the DoveLoop standard package layout (<featuresDir>/<UTC creation date>_<KEY>/). It checks
// existence, structure and coverage only; it does not replace human review of the content.
// No network, no dependencies.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { featuresDir, resolveFeatureDir } from './lib/feature-dir.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const KEY = 'DC_P2_00_DESIGN_BASELINE';
const PROGRAM_KEY = 'DATA_CANVAS_PHASE2_FRONTEND_REFACTOR';
const checks = [];
const add = (criterion, name, pass, detail = '') => checks.push({ criterion, name, pass: Boolean(pass), detail: pass ? '' : String(detail).slice(0, 600) });
const abs = (rel) => join(ROOT, rel);
const exists = (rel) => existsSync(abs(rel));
const read = (rel) => (exists(rel) ? readFileSync(abs(rel), 'utf8') : '');
const readJson = (rel) => { try { return JSON.parse(read(rel)); } catch (error) { return { __error: `${rel}: ${error.message}` }; } };
const git = (...argv) => spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' });
const report = () => {
  const failed = checks.filter((c) => !c.pass);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ passed: checks.length - failed.length, failed: failed.length, checks }, null, 2));
  } else {
    for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} [${c.criterion}] ${c.name}${c.pass ? '' : `\n     ${c.detail}`}`);
    console.log(`\n${checks.length - failed.length}/${checks.length} checks passed. The audit covers existence, structure and coverage only; content still needs human review.`);
  }
  process.exit(failed.length ? 1 : 0);
};
// Packages are located by key: the directory name carries the creation date, the key is the identity.
const locate = (key) => { try { return { dir: resolveFeatureDir(key, ROOT) }; } catch (error) { return { error: error.message }; } };
const located = locate(KEY);
add('T1', `${KEY} 的 FRS 包可按 key 定位`, Boolean(located.dir), located.error);
if (!located.dir) report();
const D = located.dir;

// ---------------------------------------------------------------- JSON schema subset ---
function validate(schema, value, root = schema, path = '$', errors = []) {
  if (schema.$ref) return validate(schema.$ref.split('/').slice(1).reduce((node, key) => node[key], root), value, root, path, errors);
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (schema.type) {
    const allowed = [].concat(schema.type);
    const actual = typeOf(value);
    if (!allowed.some((t) => t === actual || (t === 'number' && actual === 'integer'))) { errors.push(`${path}: expected ${allowed.join('|')}, got ${actual}`); return errors; }
  }
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(value)) errors.push(`${path}: expected ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) errors.push(`${path}: ${JSON.stringify(value)} not in ${JSON.stringify(schema.enum)}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, i) => validate(schema.items, item, root, `${path}[${i}]`, errors));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${path}: missing ${key}`);
    if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) errors.push(`${path}: fewer than ${schema.minProperties} properties`);
    for (const [key, sub] of Object.entries(schema.properties || {})) if (key in value) validate(sub, value[key], root, `${path}.${key}`, errors);
  }
  return errors;
}
function schemaCheck(criterion, rel, schemaFile) {
  const value = readJson(rel);
  if (value.__error) { add(criterion, `${rel} 可解析为 JSON`, false, value.__error); return null; }
  const errors = validate(JSON.parse(readFileSync(join(HERE, 'schemas', schemaFile), 'utf8')), value);
  add(criterion, `${rel} 通过 ${schemaFile}`, errors.length === 0, errors.slice(0, 8).join('; '));
  return value;
}

// ---------------------------------------------------------------- markdown helpers ---
function headings(md) {
  const out = []; let fence = false;
  md.split('\n').forEach((line, index) => {
    if (/^```/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.*)$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].trim(), index });
  });
  return out;
}
function section(md, includes) {
  const lines = md.split('\n');
  const hs = headings(md);
  const h = hs.find((x) => x.text.includes(includes));
  if (!h) return null;
  const next = hs.find((x) => x.index > h.index && x.level <= h.level);
  return lines.slice(h.index, next ? next.index : lines.length).join('\n');
}
const hasHeading = (md, text) => headings(md).some((h) => h.text.includes(text));
const countFences = (md, lang) => (md.match(new RegExp('^```' + lang + '\\s*$', 'gm')) || []).length;
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') { re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += glob[i + 2] === '/' ? 2 : 1; }
    else if (ch === '*') re += '[^/]*';
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}
const nearestRank = (sortedAsc, pct) => sortedAsc[Math.max(0, Math.ceil((pct / 100) * sortedAsc.length) - 1)];

// ---------------------------------------------------------------- T1 manifest ---
const MANIFEST = [
  ...['FRS.json', 'README.md', 'DESIGN.md', 'FLOW.md', 'STATE.md', 'ACCEPTANCE.md'].map((f) => `${D}/${f}`),
  `${D}/baseline/engineering.json`, `${D}/baseline/engineering.md`,
  `${D}/baseline/human-work.md`, `${D}/baseline/human-work.json`, `${D}/baseline/tasks/timing-template.csv`,
  ...['extraction', 'cleaning', 'classification'].flatMap((t) => ['rule.md', 'fields.json', 'dataset.csv', 'golden.csv'].map((f) => `${D}/baseline/tasks/${t}/${f}`)),
  `${D}/architecture.md`, `${D}/dsh-reuse.json`, `${D}/dsh-reuse.md`, `${D}/topology.md`,
  `${D}/spike-report.md`, `${D}/tool-catalog.json`, `${D}/tool-catalog.md`, `${D}/rules-as-skills.md`,
  `${D}/review-ux-gaps.md`, `${D}/screenshots/index.json`, `${D}/decisions.md`,
  `${D}/verification-plan.md`, `${D}/frs-export.json`,
  'spikes/dsh-codeploy/compose.yaml', 'spikes/dsh-codeploy/check.mjs', 'spikes/dsh-codeploy/README.md',
  'spikes/dsh-codeploy/dsh-runtime/Dockerfile', 'spikes/dsh-codeploy/dsh-runtime/runtime.package.json', 'spikes/dsh-codeploy/dsh-runtime/package-lock.json',
  'spikes/dsh-codeploy/dsh-runtime/entrypoint.mjs', 'spikes/dsh-codeploy/dsh-runtime/runtime.patch.yml',
  'spikes/dsh-codeploy/gateway/Dockerfile', 'spikes/dsh-codeploy/gateway/server.mjs', 'spikes/dsh-codeploy/gateway/probe.mjs',
  'spikes/dsh-codeploy/plugin/index.mjs', 'spikes/dsh-codeploy/plugin/plugin.package.json',
  'spikes/dsh-codeploy/mock-llm/Dockerfile', 'spikes/dsh-codeploy/mock-llm/server.mjs',
  '.doveloop/verifications.proposal.json', '.doveloop/scripts/check-phase2-design.mjs', '.doveloop/scripts/collect-engineering-baseline.mjs',
  '.doveloop/scripts/generate-human-baseline-tasks.mjs', '.doveloop/scripts/score-human-baseline.mjs', '.doveloop/scripts/import-human-baseline-task.mjs',
  '.doveloop/scripts/capture-review-ux-screenshots.mjs', '.doveloop/scripts/lib/feature-dir.mjs',
];
const missing = MANIFEST.filter((rel) => !exists(rel));
add('T1', `00 产出清单 ${MANIFEST.length} 个文件全部存在`, missing.length === 0, `缺少：${missing.join(', ')}`);
// .doveloop/review 与 .doveloop/context 是 DoveLoop CLI 的本地运行产物（审查记录、最近一次失败包），不属于交付内容，允许被忽略。
const RUN_ARTIFACTS = ['.doveloop/review/', '.doveloop/context/'];
const ignored = git('status', '--porcelain', '--ignored', '--untracked-files=all', '--', featuresDir(ROOT), 'spikes/dsh-codeploy', '.doveloop').stdout.split('\n').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3))
  .filter((file) => !RUN_ARTIFACTS.some((dir) => file.startsWith(dir)));
add('T1', '00 产出目录下没有被 .gitignore 忽略的文件，可以随交付提交', ignored.length === 0, `ignored: ${ignored.join(', ')}`);

// ---------------------------------------------------------------- F1 engineering baseline ---
{
  const e = schemaCheck('F1', `${D}/baseline/engineering.json`, 'engineering.schema.json');
  if (e && !e.__error) {
    const s = e.static || {};
    const ruleSum = Object.values(s.biome?.rules || {}).reduce((n, r) => n + (r.errors || 0), 0);
    add('F1', 'Biome 按规则计数之和等于错误总数', ruleSum === s.biome?.errors, `rules=${ruleSum} errors=${s.biome?.errors}`);
    const giants = ['src/lib/store.ts', 'src/components/CanvasView.tsx', 'src/components/FieldConfigPanel.tsx', 'src/components/visualize/WidgetConfigPanel.tsx', 'src/components/widgets/MarkdownWidget.tsx', 'src/lib/collaborationManager.ts'];
    const recorded = (s.sources?.giantFiles || []).map((g) => g.file);
    add('F1', '巨型文件覆盖 01 T2 列出的 6 个文件', giants.every((g) => recorded.includes(g)), `recorded=${recorded.join(',')}`);
    add('F1', 'First Load JS 含 /[projectId] 路由', (s.firstLoadJs?.routes || []).some((r) => r.route === '/[projectId]'), 'route missing');
    for (const key of ['buildFirstInteractive', 'cellEditOpen', 'cellTypingFeedback']) {
      const m = e.performance?.metrics?.[key];
      const sorted = [...(m?.samples || [])].sort((a, b) => a - b);
      add('F1', `${key} 保留原始样本且 p50、p95 可由样本复算`, m && m.count === sorted.length && sorted.length >= 10 && nearestRank(sorted, 95) === m.p95 && nearestRank(sorted, 50) === m.p50, `count=${m?.count} samples=${sorted.length} p95=${m?.p95} recomputed=${nearestRank(sorted, 95)}`);
    }
    const commit = e.meta?.commit;
    const isAncestor = Boolean(commit) && git('merge-base', '--is-ancestor', commit, 'HEAD').status === 0;
    add('F1', '基线 commit 是当前 HEAD 的祖先', isAncestor, `commit=${commit}`);
    const productPaths = ['src', 'server', 'prisma', 'package.json', 'package-lock.json', 'next.config.js'];
    const drift = isAncestor ? git('diff', '--name-only', commit, 'HEAD', '--', ...productPaths).stdout.trim() : 'baseline commit is not an ancestor';
    const dirty = git('status', '--porcelain', '--', ...productPaths).stdout.trim();
    add('F1', '基线 commit 之后产品代码没有变化，基线仍然有效', isAncestor && !drift && !dirty, `changed since baseline: ${drift || dirty}`);
    const md = read(`${D}/baseline/engineering.md`);
    add('F1', 'engineering.md 含静态指标、性能指标、执行过的命令与 commit', ['静态指标', '性能指标', '执行过的命令'].every((h) => hasHeading(md, h)) && Boolean(commit) && md.includes(commit), 'section or commit missing');
  }
}

// ---------------------------------------------------------------- F2 human baseline ---
{
  const h = schemaCheck('F2', `${D}/baseline/human-work.json`, 'human-work.schema.json');
  if (h && !h.__error) {
    const bad = (h.tasks || []).filter((t) => (t.measurement.status === 'blocked' && (t.measurement.value !== null || !(t.measurement.requiredInputs || []).length)) || (t.measurement.status === 'measured' && !((t.measurement.participants || 0) >= h.protocol.participantsMin)));
    add('F2', '未实测的任务保持 blocked 并列出所需输入，实测值有足够参与者', bad.length === 0, bad.map((t) => t.id).join(','));
    const imageDir = `${D}/baseline/tasks/extraction/images`;
    const images = exists(imageDir) ? readdirSync(abs(imageDir)).filter((f) => f.endsWith('.png')) : [];
    const ex = (h.tasks || []).find((t) => t.id === 'extraction');
    add('F2', '抽取任务的图片数量等于样例行数', Boolean(ex) && images.length === ex.sampleRows, `images=${images.length} sampleRows=${ex?.sampleRows}`);
  }
  const md = read(`${D}/baseline/human-work.md`);
  add('F2', 'human-work.md 含计时协议、计算公式与为什么不能推导', ['计时协议', '计算公式', '为什么'].every((x) => hasHeading(md, x)), 'section missing');
}

// ---------------------------------------------------------------- F3 architecture ---
{
  const md = read(`${D}/architecture.md`);
  const required = ['分层与依赖方向', '状态归属矩阵', '实时事件信封', '重连回放', 'actor 署名', '整次运行撤销'];
  add('F3', 'architecture.md 含全部必需章节', required.every((x) => hasHeading(md, x)), `missing: ${required.filter((x) => !hasHeading(md, x)).join(',')}`);
  const withCounterexample = ['分层与依赖方向', '状态归属矩阵', '实时事件信封与重连回放', 'actor 署名与整次运行撤销'].filter((x) => (section(md, x) || '').includes('反例'));
  add('F3', '分层、状态归属、事件信封与回放、署名与撤销各附反例', withCounterexample.length === 4, `with counterexample: ${withCounterexample.join(',')}`);
  add('F3', '含分层与依赖方向图', countFences(md, 'mermaid') >= 1, 'no mermaid block');
  const types = [/(interface|type) RealtimeEnvelope\b/, /(interface|type) ReplayRequest\b/, /(interface|type) ReplayResponse\b/, /model ChangeSet\b/, /model CellChange\b/];
  add('F3', '含事件信封、回放、变更集的类型与模型草案', types.every((t) => t.test(md)), `missing: ${types.filter((t) => !t.test(md)).map(String).join(',')}`);
}

// ---------------------------------------------------------------- F4 dsh reuse ---
{
  const r = schemaCheck('F4', `${D}/dsh-reuse.json`, 'dsh-reuse.schema.json');
  if (r && !r.__error) {
    const areas = { model: '模型选择', skills: 'skill', tools: '工具', mcp: 'MCP', plugins: '插件', approval: '审批与权限', jobs: '后台任务与调度', subagent: '子 agent', attachment: '附件', hooks: 'hooks', slots: 'UI slots' };
    const ids = (r.capabilities || []).map((c) => c.id);
    add('F4', 'F4 列出的 11 类能力都有决策', Object.keys(areas).every((k) => ids.includes(k)), `missing: ${Object.entries(areas).filter(([k]) => !ids.includes(k)).map(([, v]) => v).join(',')}`);
    const gapText = (r.gaps || []).map((g) => `${g.title} ${g.detail}`).join('\n');
    add('F4', '缺口清单含音视频处理与每用户隔离', /音视频/.test(gapText) && /用户隔离/.test(gapText), 'gap missing');
    const spikePkg = readJson('spikes/dsh-codeploy/dsh-runtime/runtime.package.json');
    const lock = readJson('spikes/dsh-codeploy/dsh-runtime/package-lock.json');
    const locked = lock?.packages?.['node_modules/@deepseek-ai/dsh']?.version;
    add('F4', 'spike 运行时锁定的 dsh 版本与复用边界一致', spikePkg?.dependencies?.['@deepseek-ai/dsh'] === r.pin.version && locked === r.pin.version, `pin=${r.pin.version} spike=${spikePkg?.dependencies?.['@deepseek-ai/dsh']} lock=${locked}`);
  }
  const md = read(`${D}/dsh-reuse.md`);
  add('F4', 'dsh-reuse.md 含锁定版本、能力决策与缺口清单', ['锁定版本', '能力决策', '缺口清单'].every((x) => hasHeading(md, x)), 'section missing');
}

// ---------------------------------------------------------------- F5 topology ---
{
  const md = read(`${D}/topology.md`);
  add('F5', 'topology.md 含本地开发与合部署两张 mermaid 图', countFences(md, 'mermaid') >= 2 && hasHeading(md, '本地开发') && hasHeading(md, '合部署'), `mermaid=${countFences(md, 'mermaid')}`);
  const topics = ['隔离单元', '访问路径', '状态存储', '模型凭据', '工具执行隔离', '网络出口', '按需启动', '空闲回收'];
  add('F5', '合部署覆盖 8 个主题', topics.every((x) => hasHeading(md, x)), `missing: ${topics.filter((x) => !hasHeading(md, x)).join(',')}`);
  const consistency = section(md, '一致性约束') || '';
  add('F5', '一致性约束含不假设 localhost、数据只经 API、凭据引用', /localhost/.test(consistency) && /只经 API/.test(consistency) && /凭据引用/.test(consistency), 'constraint missing');
}

// ---------------------------------------------------------------- F6 spike structure ---
{
  const tracked = git('grep', '-l', '-E', 'spikes/|dsh-codeploy', '--', 'src', 'server', 'prisma', 'package.json', 'next.config.js').stdout.trim();
  const onDisk = spawnSync('grep', ['-rlE', 'spikes/|dsh-codeploy', 'src', 'server', 'prisma'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
  add('F6', 'spike 代码不被产品代码引用', !tracked && !onDisk, tracked || onDisk);
  const plugin = read('spikes/dsh-codeploy/plugin/index.mjs');
  add('F6', '插件原型不硬编码 localhost 或回环地址', Boolean(plugin) && !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(plugin), 'hard-coded address found');
  const report = read(`${D}/spike-report.md`);
  const items = ['网关以登录用户身份打开 dsh 界面', '启动令牌交换', 'trustedHosts', '作用域令牌', '隔离'];
  add('F6', 'spike-report.md 逐项记录 F6 的 5 个检查项、复现命令与日志摘录', items.every((x) => report.includes(x)) && /复现/.test(report) && /日志/.test(report), `missing: ${items.filter((x) => !report.includes(x)).join(',')}`);
}

// ---------------------------------------------------------------- F7 tool catalog ---
{
  const t = schemaCheck('F7', `${D}/tool-catalog.json`, 'tool-catalog.schema.json');
  if (t && !t.__error) {
    const scopeIds = new Set((t.scopes || []).map((s) => s.id));
    const problems = [];
    for (const tool of t.tools || []) {
      for (const side of ['input', 'output']) {
        const src = tool[side];
        if (src.status === 'existing') {
          if (!src.path || !exists(src.path)) problems.push(`${tool.name}.${side}: path ${src.path} not found`);
          else if (src.export && !read(src.path).includes(src.export)) problems.push(`${tool.name}.${side}: ${src.export} not in ${src.path}`);
        } else if (!src.note) problems.push(`${tool.name}.${side}: new schema without note`);
      }
      for (const s of tool.scopes) if (!scopeIds.has(s)) problems.push(`${tool.name}: unknown scope ${s}`);
      if (tool.approval.mode === 'conditional' && !tool.approval.rule) problems.push(`${tool.name}: conditional approval without rule`);
    }
    add('F7', '每个工具的 schema 来源、令牌 scope、审批、批量与幂等可核对', problems.length === 0, problems.slice(0, 8).join('; '));
    const names = new Set((t.tools || []).map((x) => x.name));
    add('F7', 'spike 插件实现的工具名在目录中', ['dc_get_project', 'dc_query_rows'].every((n) => names.has(n)), 'tool name missing');
  }
  const md = read(`${D}/tool-catalog.md`);
  add('F7', 'tool-catalog.md 含工具清单、作用域与令牌、审批策略、非结构化读取', ['工具清单', '作用域与令牌', '审批策略', '非结构化读取'].every((x) => hasHeading(md, x)), 'section missing');
  const rules = read(`${D}/rules-as-skills.md`);
  add('F7', 'rules-as-skills.md 含文件格式、远程 provider 接口、版本与权限', ['文件格式', '远程 provider 接口', '版本与权限'].every((x) => hasHeading(rules, x)), 'section missing');
}

// ---------------------------------------------------------------- F8 local DoveLoop workspace ---
{
  const files = ['config.json', 'profile.json', 'governance.json', 'constitution.md', 'verifications.json', 'agents/AGENT.md', 'bootstrap/PROJECT.md'].map((f) => `.doveloop/${f}`);
  add('F8', '.doveloop 配置、宪法、agent 说明与项目说明已恢复', files.every(exists), `missing: ${files.filter((f) => !exists(f)).join(',')}`);
  const memoryFiles = exists('.doveloop/memory') ? readdirSync(abs('.doveloop/memory')).filter((f) => f.endsWith('.jsonl')) : [];
  const badMemory = memoryFiles.filter((f) => read(`.doveloop/memory/${f}`).split('\n').filter(Boolean).some((line) => { try { JSON.parse(line); return false; } catch { return true; } }));
  add('F8', '记忆文件已恢复且每行是合法 JSON', memoryFiles.length >= 3 && badMemory.length === 0, `files=${memoryFiles.length} bad=${badMemory.join(',')}`);
  const config = readJson('.doveloop/config.json');
  const exported = readJson(`${D}/frs-export.json`);
  add('F8', '工作区绑定云端 data-canvas 项目', config?.project?.slug === 'data-canvas' && exported?.source?.project === 'data-canvas', `config=${config?.project?.slug} export=${exported?.source?.project}`);
  // Keys of the Codex-era packages that live only in git stash; DATA_CANVAS_PHASE2_FRONTEND_REFACTOR is
  // excluded from this list because the current program requirement reuses that key with a new package.
  const codexKeys = ['DC_P2_00_BASELINE_GOVERNANCE', 'DC_P2_01_FOUNDATION', 'DC_P2_02_UI_SYSTEM', 'DC_P2_03_AUTH_PROJECT_SHELL', 'DC_P2_04_DATA_RUNTIME', 'DC_P2_05_REALTIME', 'DC_P2_06_BUILD', 'DC_P2_07_REVIEW', 'DC_P2_08_VISUALIZE', 'DC_P2_09_WORKFLOW', 'DC_P2_10_SHARE_SETTINGS', 'DC_P2_11_RELEASE'];
  // REVIEW.md is not a marker: DoveLoop packages may carry their own review record.
  const codexFiles = ['CAPABILITY_MATRIX.md', 'CLOUD_SYNC.json', 'CLOUD_SYNC.md', 'METRICS.md', 'SPEC_VALIDATION.md', 'VERIFICATION_PLAN.json', 'VERIFICATION_PLAN.md'];
  const restored = [];
  for (const base of new Set([featuresDir(ROOT), '.doveloop/features'])) {
    if (!exists(base)) continue;
    for (const entry of readdirSync(abs(base), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifest = exists(`${base}/${entry.name}/FRS.json`) ? readJson(`${base}/${entry.name}/FRS.json`) : {};
      if (codexKeys.some((k) => entry.name === k || entry.name.endsWith(`_${k}`) || manifest.key === k)) restored.push(`${base}/${entry.name}`);
      for (const f of codexFiles) if (exists(`${base}/${entry.name}/${f}`)) restored.push(`${base}/${entry.name}/${f}`);
    }
  }
  for (const rel of ['.doveloop/skills', '.codex']) if (exists(rel)) restored.push(rel);
  add('F8', '未取回 Codex 旧 FRS 包、.doveloop/skills 与 .codex', restored.length === 0, `restored: ${restored.join(', ')}`);
  const v = schemaCheck('F8', '.doveloop/verifications.json', 'doveloop-verifications.schema.json');
  if (v && !v.__error) {
    const ids = (v.verifications || []).map((x) => x.id);
    const needed = ['typecheck', 'production-build', 'ui-static-check', 'phase2-design-audit', 'spike-codeploy-check'];
    add('F8', 'verifications.json 含原有 3 个与交付前注册的 2 个验证', needed.every((id) => ids.includes(id)), `missing: ${needed.filter((id) => !ids.includes(id)).join(',')}`);
    const pkg = readJson('package.json');
    const unresolvable = (v.verifications || []).filter((x) => {
      const [bin, ...rest] = x.command.trim().split(/\s+/);
      if (bin.startsWith('./')) return !exists(bin.slice(2));
      if (bin === 'npm' && rest[0] === 'run') return !pkg?.scripts?.[rest[1]];
      if (bin === 'node') return !exists(rest[0]);
      return false;
    }).map((x) => x.id);
    add('F8', '已登记的验证命令都能解析到可执行文件或脚本', unresolvable.length === 0, `unresolvable: ${unresolvable.join(',')}`);
    const eng = readJson(`${D}/baseline/engineering.json`);
    const existing = (v.verifications || []).filter((x) => ['typecheck', 'production-build', 'ui-static-check'].includes(x.id));
    const withExit = (eng.commands || []).filter((c) => typeof c.exitCode === 'number').map((c) => c.command);
    const notRun = existing.filter((x) => !withExit.some((c) => c === x.command || c.startsWith(x.command))).map((x) => x.id);
    add('F8', '原有 3 个验证命令在工程基线中实际执行过并记录退出码', notRun.length === 0, `not recorded: ${notRun.join(',')}`);
  }
}

// ---------------------------------------------------------------- E1 review UX gaps ---
{
  const index = schemaCheck('E1', `${D}/screenshots/index.json`, 'screenshots-index.schema.json');
  const shotFiles = new Set((index?.shots || []).map((s) => s.file));
  const badShots = [...shotFiles].filter((f) => {
    const rel = `${D}/screenshots/${f}`;
    if (!exists(rel) || statSync(abs(rel)).size < 10000) return true;
    return readFileSync(abs(rel)).subarray(0, 8).toString('hex') !== '89504e470d0a1a0a';
  });
  add('E1', '截图索引中的每张图都存在且是有效 PNG', shotFiles.size > 0 && badShots.length === 0, `bad: ${badShots.join(',')}`);
  const md = read(`${D}/review-ux-gaps.md`);
  const required = ['署名与旧值查看', '按运行筛选', '整次撤销', '单元格内媒体预览', '行详情', '列统计', '条件格式', '行拖拽排序'];
  const problems = [];
  for (const name of required) {
    const body = section(md, name);
    if (!body) { problems.push(`${name}: 缺少章节`); continue; }
    const shots = [...body.matchAll(/screenshots\/([0-9]{2}-[a-z0-9-]+\.png)/g)].map((m) => m[1]);
    if (!/现状截图/.test(body) || !shots.length) problems.push(`${name}: 没有现状截图`);
    for (const s of shots) if (!shotFiles.has(s)) problems.push(`${name}: ${s} 不在截图索引中`);
    if (!/目标行为/.test(body)) problems.push(`${name}: 没有目标行为`);
    if (!/优先级\*{0,2}：\s*P[012]/.test(body)) problems.push(`${name}: 没有 P0/P1/P2 优先级`);
    if (!/归属子需求\*{0,2}：[^\n]*DC_P2_0[0-7]_[A-Z_]+/.test(body)) problems.push(`${name}: 没有归属子需求`);
  }
  add('E1', 'E1 列出的 8 类缺口各有截图、目标行为、优先级与归属', problems.length === 0, problems.join('; '));
  const orphans = [...shotFiles].filter((f) => !md.includes(`screenshots/${f}`));
  add('E1', '每张截图都被至少一个缺口引用', orphans.length === 0, `unreferenced: ${orphans.join(',')}`);
}

// ---------------------------------------------------------------- E2 decisions ---
{
  const md = read(`${D}/decisions.md`);
  const adrs = headings(md).filter((h) => /^ADR-\d+\s/.test(h.text));
  const fields = ['**状态**', '**影响的子需求**', '**背景**', '**可选方案**', '**推荐**', '**不批准时的替代方案**'];
  const incomplete = adrs.map((h) => ({ id: h.text.split(' ')[0], body: section(md, h.text) || '' })).filter((a) => fields.some((f) => !a.body.includes(f))).map((a) => `${a.id} 缺 ${fields.filter((f) => !a.body.includes(f)).join('')}`);
  add('E2', `decisions.md 每条 ADR 含 6 个字段（共 ${adrs.length} 条）`, adrs.length > 0 && incomplete.length === 0, incomplete.join('; '));
  const numbers = adrs.map((h) => Number(/^ADR-(\d+)/.exec(h.text)[1]));
  add('E2', 'ADR 编号连续且不重复', numbers.every((n, i) => n === i + 1), `numbers=${numbers.join(',')}`);
}

// ---------------------------------------------------------------- T1 verification plan ---
{
  const exp = schemaCheck('T1', `${D}/frs-export.json`, 'frs-export.schema.json');
  const prop = schemaCheck('T1', '.doveloop/verifications.proposal.json', 'verifications-proposal.schema.json');
  if (exp && prop && !exp.__error && !prop.__error) {
    const features = new Map(exp.features.map((f) => [f.key, f]));
    add('T1', 'FRS 导出中需求 key 不重复', features.size === exp.features.length, 'duplicate key');
    const danglingDeps = exp.features.flatMap((f) => f.dependsOn.filter((d) => !features.has(d)).map((d) => `${f.key}->${d}`));
    add('T1', '依赖引用的需求都在导出中', danglingDeps.length === 0, danglingDeps.join(','));
    const state = new Map(); let cycle = null;
    const visit = (key, trail) => {
      if (state.get(key) === 'done' || cycle) return;
      if (state.get(key) === 'active') { cycle = [...trail, key].join(' -> '); return; }
      state.set(key, 'active');
      for (const dep of features.get(key)?.dependsOn || []) visit(dep, [...trail, key]);
      state.set(key, 'done');
    };
    for (const key of features.keys()) visit(key, []);
    add('T1', 'FRS 依赖图无环', !cycle, cycle);

    const exportIds = new Set(exp.features.flatMap((f) => f.verification.map((v) => v.id)));
    const proposalIds = new Set(prop.verifications.map((v) => v.id));
    const onlyExport = [...exportIds].filter((id) => !proposalIds.has(id));
    const onlyProposal = [...proposalIds].filter((id) => !exportIds.has(id));
    add('T1', `验证计划与云端 FRS 导出的验证 ID 集合一致（${exportIds.size} 个）`, !onlyExport.length && !onlyProposal.length, `only in export: ${onlyExport.join(',')}; only in proposal: ${onlyProposal.join(',')}`);

    const mismatches = [];
    for (const f of exp.features) for (const v of f.verification) {
      const entry = prop.verifications.find((x) => x.id === v.id);
      const mapping = entry?.mappings.find((m) => m.feature === f.key);
      if (!mapping || [...mapping.criteria].sort().join(',') !== [...v.criteria].sort().join(',')) mismatches.push(`${f.key}/${v.id}`);
      for (const c of v.criteria) if (!f.acceptance.some((a) => a.id === c)) mismatches.push(`${f.key}/${v.id} maps unknown ${c}`);
    }
    for (const entry of prop.verifications) for (const m of entry.mappings) {
      if (!features.get(m.feature)?.verification.some((v) => v.id === entry.id)) mismatches.push(`extra mapping ${m.feature}/${entry.id}`);
    }
    add('T1', '每个验证 ID 的归属与映射验收项与云端逐项一致', mismatches.length === 0, mismatches.slice(0, 10).join('; '));

    const unmapped = exp.features.flatMap((f) => { const covered = new Set(f.verification.flatMap((v) => v.criteria)); return f.acceptance.filter((a) => !covered.has(a.id)).map((a) => `${f.key}/${a.id}`); });
    const manual = new Set(prop.manual.map((m) => `${m.feature}/${m.criterion}`));
    const missingManual = unmapped.filter((k) => !manual.has(k));
    const wrongManual = [...manual].filter((k) => !unmapped.includes(k));
    add('T1', `没有映射脚本的验收项全部标为 manual（${unmapped.length} 项）`, !missingManual.length && !wrongManual.length, `missing: ${missingManual.join(',')}; not unmapped: ${wrongManual.join(',')}`);

    const outOfScope = prop.verifications.filter((v) => v.scriptPath && !(features.get(v.owner)?.scopeInclude || []).some((g) => globToRegExp(g).test(v.scriptPath))).map((v) => `${v.id}:${v.scriptPath}`);
    const unknownOwner = prop.verifications.filter((v) => !features.has(v.owner)).map((v) => v.id);
    add('T1', '每个验证命令引用的脚本位于归属需求的 scope 内', !outOfScope.length && !unknownOwner.length, `out of scope: ${outOfScope.join(',')}; unknown owner: ${unknownOwner.join(',')}`);

    const registered = readJson('.doveloop/verifications.json');
    const drift = prop.verifications.filter((v) => v.register.status === 'registered').filter((v) => registered?.verifications?.find((x) => x.id === v.id)?.command !== v.command).map((v) => v.id);
    add('T1', '标为已登记的验证与 verifications.json 中的命令一致', drift.length === 0, drift.join(','));

    const planMd = read(`${D}/verification-plan.md`);
    const notInPlan = [...proposalIds].filter((id) => !planMd.includes(`| ${id} |`));
    const manualNotInPlan = prop.manual.filter((m) => !planMd.includes(`| ${m.criterion} |`)).map((m) => `${m.feature}/${m.criterion}`);
    add('T1', 'verification-plan.md 列出全部验证 ID 与人工验收项', ['注册规则', '验证 ID 总表', '人工验收项'].every((h) => hasHeading(planMd, h)) && !notInPlan.length && !manualNotInPlan.length, `not in plan: ${notInPlan.join(',')} ${manualNotInPlan.join(',')}`);
  }
}

// ---------------------------------------------------------------- T1 FRS package structure ---
{
  const STANDARD = {
    'README.md': ['Problem', 'Goal', 'Non-Goals', 'Readiness Checklist', 'File Navigation'],
    'DESIGN.md': ['Reuse Analysis', 'Approach', 'Scope', 'Data Model Impact', 'API / MCP / CLI Contract', 'Execution Logic', 'Risks', 'Decisions'],
    'FLOW.md': ['Builder Flow', 'System Flow', 'Failure Paths'],
    'STATE.md': ['State Machine', 'State Table'],
    'ACCEPTANCE.md': ['Baseline', 'Functional Acceptance', 'Technical Acceptance', 'Review Notes'],
  };
  const exported = readJson(`${D}/frs-export.json`);
  const base = featuresDir(ROOT);
  add('T1', 'FRS 过程包放在 docs/features，不放在 .doveloop 协议层', base === 'docs/features' && !exists('.doveloop/features'), `featuresDir=${base}`);
  for (const key of [KEY, PROGRAM_KEY]) {
    const where = key === KEY ? { dir: D } : locate(key);
    if (key !== KEY) add('T1', `${key} 的 FRS 包可按 key 定位`, Boolean(where.dir), where.error);
    if (!where.dir) continue;
    const dir = where.dir;
    const m = readJson(`${dir}/FRS.json`);
    const name = dir.slice(base.length + 1);
    const expected = `${String(m.createdAt || '').slice(0, 10).replaceAll('-', '')}_${key}`;
    add('T1', `${key} 的目录名是创建日期（UTC）加 key`, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(m.createdAt || '') && name === expected, `dir=${name} expected=${expected}`);
    const problems = [];
    for (const [file, sections] of Object.entries(STANDARD)) {
      const md = read(`${dir}/${file}`);
      if (!md) { problems.push(`${file}: 缺少文件`); continue; }
      const level2 = headings(md).filter((h) => h.level === 2).map((h) => h.text);
      for (const sec of sections) if (!level2.includes(sec)) problems.push(`${file}: 缺少章节 ${sec}`);
      if (/TODO|PLACEHOLDER|待补充|\{\{[^}]*\}\}/.test(md)) problems.push(`${file}: 含未填写的占位内容`);
    }
    add('T1', `${key} 的五份标准文档齐全且含必需章节`, problems.length === 0, problems.join('; '));
    const sentences = String(m.goal || '').split(/[。！？!?]/).filter((x) => x.trim()).length;
    add('T1', `${key} 的 goal 是一到两句话，清单放在文档里`, sentences >= 1 && sentences <= 2 && String(m.goal).length <= 300, `sentences=${sentences} length=${String(m.goal || '').length}`);
    const own = `${dir}/FRS.json`;
    const included = (m.scope?.include || []).some((g) => globToRegExp(g).test(own));
    const excluded = (m.scope?.exclude || []).filter((g) => globToRegExp(g).test(own));
    add('T1', `${key} 的 scope 包含自己的 FRS 包且未被排除`, included && excluded.length === 0, `included=${included} excludedBy=${excluded.join(',')}`);
    const e = (exported.features || []).find((f) => f.key === key);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // `doveloop verify` 与 `doveloop evidence add` 会把证据追加进本地 FRS.json 并刷新 updatedAt。
    // 在交付把证据同步到云端之前，本地的 updatedAt 可以领先于导出，也只有这一种情况可以。
    const evidenceAhead = Boolean(e) && (m.acceptanceEvidence || []).some((ev) => String(ev.recordedAt || '') > String(e.updatedAt || ''));
    const diffs = !e ? ['导出中没有该需求'] : [
      ['title', m.title, e.title], ['level', m.level, e.level], ['status', m.status, e.status], ['parentKey', m.parentKey ?? null, e.parentKey ?? null],
      ['dependsOn', m.dependsOn, e.dependsOn], ['createdAt', m.createdAt, e.createdAt], ...(evidenceAhead ? [] : [['updatedAt', m.updatedAt, e.updatedAt]]),
      ['acceptance', (m.acceptance || []).map((a) => ({ id: a.id, kind: a.kind })), e.acceptance], ['verification', m.verification, e.verification],
      ['scope.include', m.scope?.include, e.scopeInclude],
    ].filter(([, a, b]) => !same(a, b)).map(([field]) => field);
    add('T1', `${key} 的本地 FRS.json 与云端导出逐字段一致`, diffs.length === 0, `differs: ${diffs.join(', ')}`);
    const acceptanceMd = read(`${dir}/ACCEPTANCE.md`);
    const unlisted = (m.acceptance || []).filter((a) => !new RegExp(`^\\|\\s*${a.id}\\s*\\|`, 'm').test(acceptanceMd)).map((a) => a.id);
    add('T1', `${key} 的 ACCEPTANCE.md 逐条列出全部验收项`, (m.acceptance || []).length > 0 && unlisted.length === 0, `not listed: ${unlisted.join(',')}`);
    const stray = readdirSync(abs(dir)).filter((f) => /\.tmp\.|\.bak$|~$/.test(f));
    add('T1', `${key} 的包内没有临时文件`, stray.length === 0, stray.join(','));
  }
  const readme = read(`${D}/README.md`);
  const deliverables = section(readme, 'Deliverables') || '';
  const m00 = readJson(`${D}/FRS.json`);
  const unmappedDeliverables = (m00.acceptance || []).filter((a) => !new RegExp(`\\|\\s*${a.id}\\s*\\|\\s*$`, 'm').test(deliverables)).map((a) => a.id);
  add('T1', 'README 的产出清单把每项产出映射到一条验收', (m00.acceptance || []).length > 0 && unmappedDeliverables.length === 0, `not mapped: ${unmappedDeliverables.join(',')}`);
  add('T1', '旧的平行目录 docs/phase2 已移除', !exists('docs/phase2'), 'docs/phase2 still exists');
}

// ---------------------------------------------------------------- report ---
report();
