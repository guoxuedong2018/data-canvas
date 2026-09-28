// 千机 Python 编辑器 —— 本地语法 Lint
// 用 lezer-python 已生成的语法树扫描 ⚠ 错误节点，立即在 gutter 标红
// 设计：本地兜底（语法错），不依赖后端；后端 Pyflakes/Ruff 留作未来增强
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.9

import { syntaxTree } from '@codemirror/language';
import { type Diagnostic, lintGutter, linter } from '@codemirror/lint';
import type { Extension } from '@codemirror/state';

const pythonSyntaxLinter = linter(
  (view) => {
    const diagnostics: Diagnostic[] = [];
    const tree = syntaxTree(view.state);
    const docLen = view.state.doc.length;

    tree.iterate({
      enter: (node) => {
        // lezer 把语法错节点的 type.name 设为 "⚠"
        if (node.type.isError) {
          const from = Math.min(node.from, docLen);
          const to = Math.min(Math.max(node.to, from + 1), docLen);
          diagnostics.push({
            from,
            to,
            severity: 'error',
            message: '语法错误（Python 解析器无法识别此处）',
          });
        }
      },
    });

    return diagnostics;
  },
  {
    delay: 300,
  },
);

export const qianjiPythonLint: Extension = [pythonSyntaxLinter, lintGutter()];
