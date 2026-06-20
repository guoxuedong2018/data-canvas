// 千机 Python 编辑器 —— 暗色主题（One Dark 基调）
// 与 qianjiLightTheme 配色对照，保持高亮 token 一致，仅切换底色与饱和度
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.7

import { createTheme } from '@uiw/codemirror-themes';
import { tags as t } from '@lezer/highlight';

export const qianjiDarkTheme = createTheme({
  theme: 'dark',
  settings: {
    background: '#1e1e1e',
    foreground: '#d4d4d4',
    caret: '#d4d4d4',
    selection: '#3a3d4a',
    selectionMatch: '#3a3d4a99',
    lineHighlight: '#2a2a2a',
    gutterBackground: '#1e1e1e',
    gutterForeground: '#6b7280',
    gutterBorder: 'transparent',
  },
  styles: [
    { tag: t.comment,                        color: '#7a7d83', fontStyle: 'italic' },
    { tag: [t.string, t.special(t.brace)],   color: '#98c379' },
    { tag: t.keyword,                        color: '#c678dd', fontWeight: '500' },
    { tag: t.typeName,                       color: '#56b6c2' },
    { tag: t.function(t.variableName),       color: '#61afef' },
    { tag: t.number,                         color: '#d19a66' },
    { tag: t.bool,                           color: '#d19a66' },
    { tag: t.null,                           color: '#d19a66' },
    { tag: t.variableName,                   color: '#d4d4d4' },
    { tag: t.self,                           color: '#e06c75' },
    { tag: t.operator,                       color: '#d4d4d4' },
    { tag: t.className,                      color: '#e5c07b' },
    { tag: t.definition(t.variableName),     color: '#e06c75' },
    { tag: t.propertyName,                   color: '#e06c75' },
    { tag: t.bracket,                        color: '#d4d4d4' },
  ],
});

export type QianjiTheme = 'light' | 'dark';
