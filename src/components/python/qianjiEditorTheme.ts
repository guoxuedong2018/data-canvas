// 千机 Python 编辑器 —— One Light 基调主题
// 颜色规范见：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §视觉设计规范

import { createTheme } from '@uiw/codemirror-themes';
import { tags as t } from '@lezer/highlight';

export const qianjiLightTheme = createTheme({
  theme: 'light',
  settings: {
    background: '#fafafa',
    foreground: '#383a42',
    caret: '#383a42',
    selection: '#d7d4f0',
    selectionMatch: '#d7d4f033',
    lineHighlight: '#f0f0f0',
    gutterBackground: '#f0f0f0',
    gutterForeground: '#9d9d9f',
    gutterBorder: 'transparent',
  },
  styles: [
    { tag: t.comment,                        color: '#a0a1a7', fontStyle: 'italic' },
    { tag: [t.string, t.special(t.brace)],   color: '#50a14f' },
    { tag: t.keyword,                        color: '#a626a4', fontWeight: '500' },
    { tag: t.typeName,                       color: '#0184bc' },
    { tag: t.function(t.variableName),       color: '#4078f2' },
    { tag: t.number,                         color: '#986801' },
    { tag: t.bool,                           color: '#986801' },
    { tag: t.null,                           color: '#986801' },
    { tag: t.variableName,                   color: '#383a42' },
    { tag: t.self,                           color: '#e45649' },
    { tag: t.operator,                       color: '#383a42' },
    { tag: t.className,                      color: '#c18401' },
    { tag: t.definition(t.variableName),     color: '#e45649' },
    { tag: t.propertyName,                   color: '#e45649' },
    { tag: t.bracket,                        color: '#383a42' },
  ],
});
