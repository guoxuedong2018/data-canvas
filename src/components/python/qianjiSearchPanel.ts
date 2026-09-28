// 千机 Python 编辑器 —— 汉化 + 美化搜索面板
// 替换 @codemirror/search 默认英文面板
// 用法：注入到 QianjiPythonEditor mergedExtensions（fullscreen / workflow 模式）

import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  searchKeymap,
  selectMatches,
  setSearchQuery,
} from '@codemirror/search';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { Panel } from '@codemirror/view';

// ─────────────────────────────────────────────────
// 面板样式（baseTheme 注入，light/dark 自动切换）
// ─────────────────────────────────────────────────
const searchPanelTheme = EditorView.baseTheme({
  '.cm-qianji-search': {
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    padding: '8px 10px 8px 10px',
    boxSizing: 'border-box',
    position: 'relative',
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: '12px',
    lineHeight: '1',
  },
  '.cm-qianji-search-row': {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    flexWrap: 'wrap',
  },
  '.cm-qianji-search input[type="text"]': {
    height: '26px',
    minWidth: '120px',
    maxWidth: '200px',
    padding: '0 8px',
    borderRadius: '4px',
    outline: 'none',
    fontSize: '12px',
    boxSizing: 'border-box',
    flexShrink: '0',
  },
  '.cm-qianji-search button.qs-btn': {
    height: '24px',
    padding: '0 8px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '11px',
    fontWeight: '500',
    whiteSpace: 'nowrap',
    flexShrink: '0',
    border: 'none',
    transition: 'background 0.15s, color 0.15s',
  },
  '.cm-qianji-search label.qs-label': {
    display: 'flex',
    alignItems: 'center',
    gap: '3px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    userSelect: 'none',
    fontSize: '11px',
    flexShrink: '0',
  },
  '.cm-qianji-search label.qs-label input[type="checkbox"]': {
    margin: '0',
    cursor: 'pointer',
    width: '12px',
    height: '12px',
    accentColor: '#6366f1',
  },
  '.cm-qianji-search-close': {
    position: 'absolute',
    top: '6px',
    right: '8px',
    width: '20px',
    height: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '14px',
    lineHeight: '1',
    border: 'none',
    background: 'transparent',
    padding: '0',
  },

  // ── Light ──
  '&light .cm-qianji-search': {
    background: '#f8f9fa',
    borderTop: '1px solid #e2e8f0',
    color: '#374151',
  },
  '&light .cm-qianji-search input[type="text"]': {
    background: '#ffffff',
    border: '1px solid #d1d5db',
    color: '#111827',
  },
  '&light .cm-qianji-search input[type="text"]:focus': {
    border: '1px solid #6366f1',
    boxShadow: '0 0 0 2px rgba(99,102,241,0.12)',
  },
  '&light .cm-qianji-search button.qs-btn': {
    background: '#ffffff',
    border: '1px solid #d1d5db',
    color: '#374151',
  },
  '&light .cm-qianji-search button.qs-btn:hover': {
    background: '#f3f4f6',
    borderColor: '#9ca3af',
  },
  '&light .cm-qianji-search button.qs-btn.qs-primary': {
    background: '#eef2ff',
    borderColor: '#c7d2fe',
    color: '#4f46e5',
  },
  '&light .cm-qianji-search button.qs-btn.qs-primary:hover': {
    background: '#e0e7ff',
    borderColor: '#a5b4fc',
  },
  '&light .cm-qianji-search label.qs-label': {
    color: '#6b7280',
  },
  '&light .cm-qianji-search-close': {
    color: '#9ca3af',
  },
  '&light .cm-qianji-search-close:hover': {
    background: '#f3f4f6',
    color: '#374151',
  },

  // ── Dark ──
  '&dark .cm-qianji-search': {
    background: '#252526',
    borderTop: '1px solid #3e3e42',
    color: '#cccccc',
  },
  '&dark .cm-qianji-search input[type="text"]': {
    background: '#3c3c3c',
    border: '1px solid #555',
    color: '#d4d4d4',
  },
  '&dark .cm-qianji-search input[type="text"]:focus': {
    border: '1px solid #818cf8',
    boxShadow: '0 0 0 2px rgba(129,140,248,0.2)',
  },
  '&dark .cm-qianji-search button.qs-btn': {
    background: '#3c3c3c',
    border: '1px solid #555',
    color: '#d4d4d4',
  },
  '&dark .cm-qianji-search button.qs-btn:hover': {
    background: '#4a4a4a',
    borderColor: '#777',
  },
  '&dark .cm-qianji-search button.qs-btn.qs-primary': {
    background: '#2d2b55',
    borderColor: '#4c4b7a',
    color: '#a5b4fc',
  },
  '&dark .cm-qianji-search button.qs-btn.qs-primary:hover': {
    background: '#363564',
    borderColor: '#6366f1',
  },
  '&dark .cm-qianji-search label.qs-label': {
    color: '#9ca3af',
  },
  '&dark .cm-qianji-search-close': {
    color: '#6b7280',
  },
  '&dark .cm-qianji-search-close:hover': {
    background: '#3c3c3c',
    color: '#d4d4d4',
  },
});

// ─────────────────────────────────────────────────
// DOM helpers
// ─────────────────────────────────────────────────
function btn(text: string, title: string, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.title = title;
  b.className = primary ? 'qs-btn qs-primary' : 'qs-btn';
  return b;
}

function checkbox(name: string, label: string, title: string): { root: HTMLLabelElement; input: HTMLInputElement } {
  const root = document.createElement('label');
  root.className = 'qs-label';
  root.title = title;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = name;
  const span = document.createElement('span');
  span.textContent = label;
  root.append(input, span);
  return { root, input };
}

function inputEl(placeholder: string, name: string): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'text';
  el.name = name;
  el.placeholder = placeholder;
  el.setAttribute('autocomplete', 'off');
  el.setAttribute('spellcheck', 'false');
  return el;
}

// ─────────────────────────────────────────────────
// 面板构建
// ─────────────────────────────────────────────────
function buildSearchPanel(view: EditorView): Panel {
  const wrap = document.createElement('div');
  wrap.className = 'cm-qianji-search';

  // ── row 1: 查找 ──
  const row1 = document.createElement('div');
  row1.className = 'cm-qianji-search-row';

  const findInput = inputEl('查找', 'search');
  findInput.style.flexGrow = '1';

  const nextBtn = btn('下一个', 'Enter — 跳到下一个匹配', true);
  const prevBtn = btn('上一个', 'Shift+Enter — 跳到上一个匹配');
  const allBtn = btn('全选', '选中所有匹配');

  const { root: caseLabel, input: caseCheck } = checkbox('case', '区分大小写', '区分大小写 (Alt+C)');
  const { root: reLabel, input: reCheck } = checkbox('re', '正则', '使用正则表达式 (Alt+R)');

  row1.append(findInput, nextBtn, prevBtn, allBtn, caseLabel, reLabel);

  // ── row 2: 替换 ──
  const row2 = document.createElement('div');
  row2.className = 'cm-qianji-search-row';

  const replaceInput = inputEl('替换', 'replace');
  replaceInput.style.flexGrow = '1';

  const { root: wordLabel, input: wordCheck } = checkbox('word', '全词', '匹配完整单词 (Alt+W)');
  const replaceBtn = btn('替换', '替换当前匹配');
  const replaceAllBtn = btn('全部替换', '替换所有匹配');

  row2.append(replaceInput, wordLabel, replaceBtn, replaceAllBtn);

  // ── close ──
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'cm-qianji-search-close';
  closeBtn.title = '关闭搜索 (Esc)';
  closeBtn.textContent = '✕';

  wrap.append(row1, row2, closeBtn);

  // ─── 从当前 state 同步到 DOM ───
  function syncFromState() {
    const q = getSearchQuery(view.state);
    if (findInput !== document.activeElement) findInput.value = q.search;
    if (replaceInput !== document.activeElement) replaceInput.value = q.replace;
    caseCheck.checked = q.caseSensitive;
    reCheck.checked = q.regexp;
    wordCheck.checked = q.wholeWord;
  }

  // ─── 从 DOM 提交到 state ───
  function commit() {
    view.dispatch({
      effects: setSearchQuery.of(
        new SearchQuery({
          search: findInput.value,
          replace: replaceInput.value,
          caseSensitive: caseCheck.checked,
          regexp: reCheck.checked,
          wholeWord: wordCheck.checked,
        }),
      ),
    });
  }

  // ─── 事件绑定 ───
  findInput.addEventListener('input', commit);
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.shiftKey ? findPrevious : findNext)(view);
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSearchPanel(view);
      view.focus();
    }
  });

  replaceInput.addEventListener('input', commit);
  replaceInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSearchPanel(view);
      view.focus();
    }
  });

  caseCheck.addEventListener('change', commit);
  reCheck.addEventListener('change', commit);
  wordCheck.addEventListener('change', commit);

  nextBtn.addEventListener('click', () => {
    findNext(view);
  });
  prevBtn.addEventListener('click', () => {
    findPrevious(view);
  });
  allBtn.addEventListener('click', () => {
    selectMatches(view);
  });
  replaceBtn.addEventListener('click', () => {
    replaceNext(view);
  });
  replaceAllBtn.addEventListener('click', () => {
    replaceAll(view);
  });
  closeBtn.addEventListener('click', () => {
    closeSearchPanel(view);
    view.focus();
  });

  return {
    dom: wrap,
    top: false,
    mount() {
      syncFromState();
      // 自动选中当前选区文本填入查找框
      const sel = view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
      if (sel && !sel.includes('\n')) {
        findInput.value = sel;
        commit();
      }
      requestAnimationFrame(() => {
        findInput.focus();
        findInput.select();
      });
    },
    update() {
      syncFromState();
    },
    destroy() {},
  };
}

// ─────────────────────────────────────────────────
// 导出：替换 basicSetup 中 searchKeymap:true 的功能
// ─────────────────────────────────────────────────
export function qianjiSearchExtension(): Extension {
  return [searchPanelTheme, search({ createPanel: buildSearchPanel }), keymap.of(searchKeymap)];
}
