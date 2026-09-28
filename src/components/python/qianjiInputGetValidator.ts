// 千机 input.get("xxx") 引用验证装饰
// 扫描代码中的 input.get("name") 字面量，与已声明的输入变量比对，
// 无效引用标淡橙色下划线（hover 提示"未定义的输入变量"）。
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.3

import { RangeSetBuilder } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { CompletionItem } from './useQianjiPythonExtensions';

const INPUT_GET_RE = /input\.get\s*\(\s*(["'])([\w]+)\1/g;

const invalidVarMark = Decoration.mark({
  class: 'cm-qianji-invalid-input-var',
  attributes: { title: '未定义的输入变量' },
});

function buildDecorations(view: EditorView, validNames: Set<string>): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to);
    INPUT_GET_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = INPUT_GET_RE.exec(text)) !== null) {
      const name = m[2];
      if (validNames.has(name)) continue;
      // m.index 是匹配整体起点；定位 name 在匹配字符串中的偏移
      const nameOffsetInMatch = m[0].lastIndexOf(name);
      const start = from + m.index + nameOffsetInMatch;
      const end = start + name.length;
      builder.add(start, end, invalidVarMark);
    }
  }
  return builder.finish();
}

/**
 * 创建 input.get() 引用验证装饰扩展
 * @param items 已声明的输入变量（label = 变量名）
 */
export function createInputGetValidator(items: CompletionItem[]): Extension {
  const validNames = new Set(items.map((i) => i.label).filter(Boolean));

  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
          this.decorations = buildDecorations(view, validNames);
        }
        update(update: ViewUpdate) {
          if (update.docChanged || update.viewportChanged) {
            this.decorations = buildDecorations(update.view, validNames);
          }
        }
      },
      { decorations: (v) => v.decorations },
    ),
    EditorView.baseTheme({
      '.cm-qianji-invalid-input-var': {
        textDecoration: 'underline wavy #f59e0b',
        textUnderlineOffset: '3px',
      },
    }),
  ];
}
