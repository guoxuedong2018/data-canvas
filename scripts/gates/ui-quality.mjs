#!/usr/bin/env node
// Progressive AST-based UI & Interaction Quality Gate (absorbed from BuilderHarness AGENT-RULES & SELF-CHECK).
//
//   node scripts/gates/ui-quality.mjs [--update | --init | --adopt <rule>] [--list]
//
// Scans UI source files (src/components and src/app, excluding API routes and tests) with the
// TypeScript compiler API for five high-signal workbench defects:
//   ime-unprotected-enter     Enter key handler on text inputs/editors without IME composition guard
//   icon-button-missing-label Icon-only <button>/<Button size="icon"> without accessible label
//   radix-select-empty-value  <SelectItem value=""> which crashes @radix-ui/react-select at runtime
//   window-blocking-dialog    Blocking alert()/confirm()/prompt() instead of AlertDialog or notify
//   transition-all            Layout-thrashing transition-all in workbench UI className
//
// Line-level exemption when justified: // UI-SPEC-EXEMPT: <rule-id> -- <reason>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { ROOT, args, compareCounts, flag, lowered, readBaseline, writeBaseline } from './lib/baseline.mjs';

const UI = (file) =>
  /^src\/(components|app)\//.test(file) &&
  /\.(ts|tsx)$/.test(file) &&
  !/\.test\.tsx?$/.test(file) &&
  !file.startsWith('src/app/api/');

const WORKBENCH_UI = (file) =>
  UI(file) &&
  !file.startsWith('src/components/landing/') &&
  !file.startsWith('src/components/auth/') &&
  file !== 'src/components/LandingPage.tsx';

const TEXT_ENTRY_TAG = /^(?:input|textarea|Input|Textarea|CommandInput|.*Input|.*Textarea|.*Editor)$/;
const BLOCKING_DIALOGS = new Set(['alert', 'confirm', 'prompt']);

export const ADVICE = {
  'ime-unprotected-enter':
    'guard Enter handlers on inputs/editors with `if (e.nativeEvent.isComposing || e.keyCode === 229) return;`',
  'icon-button-missing-label':
    'icon-only buttons require `aria-label`, `aria-labelledby`, `title`, or `.sr-only` text for keyboard/screen-reader users',
  'radix-select-empty-value':
    'Radix `<SelectItem>` throws at runtime when `value=""`; use an explicit sentinel value such as `"__empty__"`',
  'window-blocking-dialog':
    'avoid native blocking `alert`/`confirm`/`prompt`; use `AlertDialog` or `notify` toast instead',
  'transition-all':
    'avoid `transition-all` in workbench UI; use explicit `transition-colors`, `transition-opacity`, or `transition-transform`',
};

function isExempt(rawLines, lineNumber, rule) {
  const start = Math.max(0, lineNumber - 3);
  const end = Math.min(rawLines.length - 1, lineNumber - 1);
  for (let i = start; i <= end; i++) {
    const match = rawLines[i]?.match(/UI-SPEC-EXEMPT:\s*([a-z0-9_,-]+)/i);
    if (!match) continue;
    const exempted = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (exempted.includes('all') || exempted.includes(rule)) return true;
  }
  return false;
}

function collectLocalHandlers(source) {
  const handlers = new Map();
  const visit = (node) => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      handlers.set(node.name.text, node.body.getText(source));
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      handlers.set(node.name.text, node.initializer.getText(source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return handlers;
}

function getJsxTagName(tagNameNode, source) {
  if (ts.isIdentifier(tagNameNode)) return tagNameNode.text;
  return tagNameNode.getText(source);
}

function getStringAttr(attributes, name) {
  for (const prop of attributes.properties) {
    if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name) || prop.name.text !== name) continue;
    if (!prop.initializer) return '';
    if (ts.isStringLiteral(prop.initializer)) return prop.initializer.text;
    if (
      ts.isJsxExpression(prop.initializer) &&
      prop.initializer.expression &&
      (ts.isStringLiteral(prop.initializer.expression) ||
        ts.isNoSubstitutionTemplateLiteral(prop.initializer.expression))
    ) {
      return prop.initializer.expression.text;
    }
    return '__dynamic__';
  }
  return null;
}

function hasSpreadAttr(attributes) {
  return attributes.properties.some((prop) => ts.isJsxSpreadAttribute(prop));
}

function isAccessibleButtonLabeled(attributes, children, source) {
  if (hasSpreadAttr(attributes)) return true;
  for (const attr of ['aria-label', 'aria-labelledby', 'title']) {
    const val = getStringAttr(attributes, attr);
    if (val !== null && val.trim().length > 0) return true;
  }
  for (const child of children) {
    const text = child.getText(source);
    if (text.includes('sr-only')) return true;
  }
  return false;
}

function isNativeIconOnlyChildren(children) {
  const meaningful = children.filter((child) => !(ts.isJsxText(child) && child.getText().trim() === ''));
  if (meaningful.length === 0) return false;
  return (
    meaningful.every((child) => ts.isJsxSelfClosingElement(child) || ts.isJsxElement(child)) &&
    meaningful.every((child) => {
      if (ts.isJsxSelfClosingElement(child)) return true;
      if (ts.isJsxElement(child)) {
        const tag = ts.isIdentifier(child.openingElement.tagName) ? child.openingElement.tagName.text : '';
        return tag === 'svg';
      }
      return false;
    })
  );
}

export function scanUiQuality(file, text) {
  if (!UI(file)) return [];
  const hits = [];
  const workbench = WORKBENCH_UI(file);
  const rawLines = text.split(/\r?\n/);
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const localHandlers = collectLocalHandlers(source);
  const fileHasImeHelper = /\bisImeComposing\b/.test(text);
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const pushHit = (rule, node) => {
    const ln = lineOf(node);
    if (!isExempt(rawLines, ln, rule)) hits.push({ rule, line: ln });
  };

  const inspectJsxOpening = (openingNode, children) => {
    const tag = getJsxTagName(openingNode.tagName, source);
    const attrs = openingNode.attributes;

    // 1. radix-select-empty-value
    if (tag === 'SelectItem' || tag.endsWith('.Item')) {
      const valueAttr = getStringAttr(attrs, 'value');
      if (valueAttr === '') {
        const propNode =
          attrs.properties.find((p) => ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'value') ||
          openingNode;
        pushHit('radix-select-empty-value', propNode);
      }
    }

    // 2. icon-button-missing-label
    if (tag === 'Button' || tag === 'button') {
      const sizeVal = getStringAttr(attrs, 'size');
      const isExplicitIconSize = sizeVal === 'icon';
      const isImplicitIconNative = tag === 'button' && isNativeIconOnlyChildren(children);
      if ((isExplicitIconSize || isImplicitIconNative) && !isAccessibleButtonLabeled(attrs, children, source)) {
        pushHit('icon-button-missing-label', openingNode);
      }
    }

    // 3. ime-unprotected-enter on text-entry elements
    const hasContentEditable = getStringAttr(attrs, 'contentEditable') !== null;
    if (TEXT_ENTRY_TAG.test(tag) || hasContentEditable) {
      for (const prop of attrs.properties) {
        if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name) || prop.name.text !== 'onKeyDown') continue;
        if (!prop.initializer || !ts.isJsxExpression(prop.initializer) || !prop.initializer.expression) continue;
        const expr = prop.initializer.expression;
        const handlerText = ts.isIdentifier(expr)
          ? localHandlers.get(expr.text) || expr.getText(source)
          : expr.getText(source);
        const checksEnter = /['"`]Enter['"`]/.test(handlerText);
        const hasImeGuard =
          /\bisComposing\b/.test(handlerText) ||
          /\b229\b/.test(handlerText) ||
          (fileHasImeHelper && /\bisImeComposing\b/.test(handlerText));
        if (checksEnter && !hasImeGuard) {
          pushHit('ime-unprotected-enter', prop);
        }
      }
    }

    // 4. transition-all in workbench UI
    if (workbench) {
      for (const prop of attrs.properties) {
        if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name) || prop.name.text !== 'className') continue;
        if (!prop.initializer) continue;
        const rawClass = prop.initializer.getText(source);
        if (/\btransition-all\b/.test(rawClass)) {
          pushHit('transition-all', prop);
        }
      }
    }
  };

  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node)) {
      inspectJsxOpening(node, []);
    } else if (ts.isJsxElement(node)) {
      inspectJsxOpening(node.openingElement, node.children);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isDirectDialog = ts.isIdentifier(callee) && BLOCKING_DIALOGS.has(callee.text);
      const isWindowDialog =
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === 'window' &&
        BLOCKING_DIALOGS.has(callee.name.text);
      if (isDirectDialog || isWindowDialog) {
        pushHit('window-blocking-dialog', node);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return hits;
}

function measure() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(UI);
  const counts = {};
  const lines = {};
  for (const file of files) {
    let text;
    try {
      text = readFileSync(join(ROOT, file), 'utf8');
    } catch {
      continue;
    }
    for (const hit of scanUiQuality(file, text)) {
      const key = `${hit.rule} ${file}`;
      counts[key] = (counts[key] || 0) + 1;
      if (!lines[key]) lines[key] = [];
      lines[key].push(hit.line);
    }
  }
  return { counts, lines };
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url?.startsWith('file:') &&
  join(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { counts, lines } = measure();
  const baseline = readBaseline('ui-quality');

  if (flag('--list')) {
    for (const [key, n] of Object.entries(counts)) console.log(`${key}  x${n}  lines ${lines[key].join(',')}`);
    process.exit(0);
  }
  if (flag('--init')) {
    if (baseline) {
      console.error('[ui-quality] a baseline already exists; use --update to lower it');
      process.exit(2);
    }
    const file = writeBaseline('ui-quality', { rules: Object.keys(ADVICE), violations: counts });
    console.log(
      `[ui-quality] baseline written: ${Object.values(counts).reduce((a, b) => a + b, 0)} existing violations -> ${file}`,
    );
    process.exit(0);
  }
  if (!baseline) {
    console.error('[ui-quality] no baseline yet; record it with --init');
    process.exit(2);
  }
  if (flag('--adopt')) {
    const rule = args[args.indexOf('--adopt') + 1];
    if (!ADVICE[rule] || baseline.rules.includes(rule)) {
      console.error('[ui-quality] --adopt takes a rule that is defined and not yet in the baseline');
      process.exit(2);
    }
    const adopted = Object.fromEntries(Object.entries(counts).filter(([key]) => key.startsWith(`${rule} `)));
    writeBaseline('ui-quality', {
      rules: [...baseline.rules, rule],
      violations: { ...baseline.violations, ...adopted },
    });
    console.log(`[ui-quality] ${rule} adopted with ${Object.keys(adopted).length} existing violation group(s)`);
    process.exit(0);
  }
  if (flag('--update')) {
    try {
      writeBaseline('ui-quality', { ...baseline, violations: lowered(baseline.violations, counts) });
      console.log('[ui-quality] baseline lowered');
      process.exit(0);
    } catch (error) {
      console.error(`[ui-quality] ${error.message}`);
      process.exit(1);
    }
  }

  const { worse, better } = compareCounts(baseline.violations, counts);
  for (const w of worse) {
    const [rule, file] = w.key.split(' ');
    console.log(`FAIL [${rule}] ${file}:${lines[w.key].join(',')} (${w.before} -> ${w.after})\n     ${ADVICE[rule]}`);
  }
  if (better.length)
    console.log(`[ui-quality] ${better.length} violation group(s) fixed; lower the baseline with --update`);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`[ui-quality] ${total} known violations; ${worse.length ? `${worse.length} new or grown` : 'none new'}`);
  if (worse.length) console.log('单跑：node scripts/gates/ui-quality.mjs --list');
  process.exit(worse.length ? 1 : 0);
}
