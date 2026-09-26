// 千机 Python 编辑器 —— 专用 CodeMirror Extensions
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §关键实现

import { acceptCompletion, autocompletion, closeCompletion, completionStatus } from '@codemirror/autocomplete';
import type { CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';
import { globalCompletion, localCompletionSource, python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import { EditorState, Prec } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { useMemo, useRef } from 'react';
import { createInputGetValidator } from './qianjiInputGetValidator';
import { qianjiPythonLint } from './qianjiPythonLint';

// 补全分组（rank 越小越靠上）
const SECTION_INPUT = { name: '输入变量', rank: 1 };
const SECTION_PYTHON = { name: 'Python 内置', rank: 2 };

export interface CompletionItem {
  label: string;
  detail?: string;
  /** CodeMirror autocomplete 类型标识，用于显示图标 */
  type?: 'variable' | 'function' | 'class' | 'keyword' | 'method' | 'property' | 'text';
}

// ---------------------------------------------------------------------------
// 千机专用 input.get() 变量补全
// ---------------------------------------------------------------------------
function createQianjiInputCompletion(items: CompletionItem[]) {
  return (context: CompletionContext): CompletionResult | null => {
    // 匹配 input.get(" 或 input.get(' 后跟随零或多个 word 字符
    const before = context.matchBefore(/input\.get\s*\(\s*["'][\w]*/);
    if (!before) return null;

    const quoteMatch = before.text.match(/["'](\w*)$/);
    if (!quoteMatch) return null;

    const prefix = quoteMatch[1];
    // 用引号位置定位，避免 prefix='' 时 lastIndexOf('') 返回 0 导致替换范围错误
    const quoteIdx = before.text.search(/["']\w*$/);
    const from = before.from + quoteIdx + 1; // +1 跳过引号本身

    const filtered = items.filter(
      (v) => v.label && (!prefix || v.label.toLowerCase().startsWith(prefix.toLowerCase())),
    );

    // 无候选时返回引导项：让用户清楚知道"为什么没补全"
    if (filtered.length === 0) {
      const hasIncompleteItems = items.length === 0 ? false : items.every((v) => !v.label); // 全是空 name 的占位
      const hint =
        items.length === 0
          ? '— 请先在变量映射区添加输入变量 —'
          : hasIncompleteItems
            ? '— 输入变量未填写名称 —'
            : '— 无匹配的输入变量 —';
      return {
        from,
        options: [
          {
            label: hint,
            type: 'text',
            // apply 为 noop：不修改文档（点击/回车都不会替换字符）
            apply: () => {
              /* noop */
            },
          },
        ],
        // filter:false 强制显示提示项，不被 prefix 过滤掉
        filter: false,
      };
    }

    return {
      from,
      options: filtered.map((v) => ({
        label: v.label,
        type: v.type ?? 'variable',
        detail: v.detail ?? '输入变量',
        section: SECTION_INPUT,
        boost: 2,
      })),
    };
  };
}

// ---------------------------------------------------------------------------
// 给 Python 内置补全（globals + locals）的所有候选项打上 section 标签
// ---------------------------------------------------------------------------
function withPythonSection(source: CompletionSource): CompletionSource {
  return (context) => {
    const r = source(context);
    const apply = (res: CompletionResult): CompletionResult => ({
      ...res,
      options: res.options.map((o) => ({ ...o, section: SECTION_PYTHON })),
    });
    if (r && 'then' in r) {
      return (r as Promise<CompletionResult | null>).then((res) => (res ? apply(res) : null));
    }
    return r ? apply(r as CompletionResult) : null;
  };
}

// ---------------------------------------------------------------------------
// completionItems 深度比对守卫
// 防止父组件引用变化但内容不变时触发 extensions 重建
// ---------------------------------------------------------------------------
function useStableCompletionItems(items: CompletionItem[] | undefined): CompletionItem[] {
  const serializedRef = useRef<string>('');
  const stableRef = useRef<CompletionItem[]>(items ?? []);

  const serialized = JSON.stringify(items ?? []);
  if (serialized !== serializedRef.current) {
    serializedRef.current = serialized;
    stableRef.current = items ?? [];
  }
  return stableRef.current;
}

// ---------------------------------------------------------------------------
// 组合所有千机 Python 编辑器 Extensions（供 QianjiPythonEditor 消费）
// Phase 1 直接用 useMemo 稳定 extensions prop，不引入 Compartment
// ---------------------------------------------------------------------------
export function useQianjiPythonExtensions(completionItems: CompletionItem[] | undefined): Extension[] {
  const stableItems = useStableCompletionItems(completionItems);

  return useMemo<Extension[]>(
    () => [
      python(),
      EditorState.tabSize.of(4),
      // 硬约束：Tab 缩进单位为四个空格，不插入真实 \t
      indentUnit.of('    '),
      // input.get("xxx") 引用验证装饰（无效变量名标淡橙色波浪线）
      createInputGetValidator(stableItems),
      // 本地语法 Lint（lezer-python 错误节点 → 行号 gutter 红点）
      qianjiPythonLint,
      autocompletion({
        override: [
          createQianjiInputCompletion(stableItems),
          withPythonSection(globalCompletion),
          withPythonSection(localCompletionSource),
        ],
      }),
      // 高优先级 keymap：
      // 1. Tab 接受补全（仅在 autocomplete 激活时；否则交给 indentWithTab）
      // 2. Escape 总是 preventDefault，避免冒泡到 Radix DismissableLayer
      //    （Radix 在 document capture 阶段监听 Escape，但会检查 defaultPrevented）
      Prec.highest(
        keymap.of([
          { key: 'Tab', run: acceptCompletion },
          {
            key: 'Escape',
            run: (view) => {
              // 有 autocomplete 时关闭 popup
              if (completionStatus(view.state) !== null) {
                closeCompletion(view);
              }
              return true; // CM 会在返回 true 时 preventDefault
            },
          },
        ]),
      ),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stableItems],
  );
}
