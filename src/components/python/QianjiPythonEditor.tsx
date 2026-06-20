'use client';

// 千机统一 Python 代码编辑器包装层
// 职责：CodeMirror 挂载、主题、Python language、4 空格缩进、搜索/Undo/Redo、
//       基础补全入口、光标/update 事件、focus/insert/setValue 命令式 API
// 宿主（DraggableCodeEditor / FieldConfigPanel / WorkflowPanel）通过 QianjiEditorHandle ref 操控
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md

import { forwardRef, useImperativeHandle, useRef, useMemo, useEffect } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { placeholder as cmPlaceholder } from '@codemirror/view';
import { closeCompletion } from '@codemirror/autocomplete';
import { undo, redo } from '@codemirror/commands';
import type { ViewUpdate } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { qianjiLightTheme } from './qianjiEditorTheme';
import { qianjiDarkTheme, type QianjiTheme } from './qianjiEditorThemeDark';
import { useQianjiPythonExtensions, type CompletionItem } from './useQianjiPythonExtensions';
import { qianjiSearchExtension } from './qianjiSearchPanel';

// ---------------------------------------------------------------------------
// 布局守护：CM 6 默认 .cm-editor min-height:100%，固定高度容器内会被内容撑破，
// 导致 .cm-scroller 永不触发自身 overflow:auto。强制 .cm-editor 撑满父容器，
// .cm-scroller 自身滚动，鼠标滚轮、虚拟化、长内容才正常。
// ---------------------------------------------------------------------------
const layoutFix = EditorView.theme({
  // CM 6 默认 .cm-editor 是 display:flex column，min-height:100%；
  // 默认 .cm-scroller 只有 overflow-x:auto（无 overflow-y）。
  // 这里：(1) 把 cm-editor 钉死在父容器高度 (2) 让 cm-scroller 在两个轴上都 auto + 收缩
  //       (3) 让 cm-content 撑满 cm-scroller，避免短代码下方出现空白断层
  // 选择器都用复合形式提高 specificity，避免被 @uiw/react-codemirror 与 CM 默认主题覆盖。
  '&.cm-editor': { height: '100%', maxHeight: '100%' },
  '&.cm-editor .cm-scroller': {
    overflowX: 'auto',
    overflowY: 'auto',
    flex: '1 1 0',
    minHeight: '0',
  },
  '&.cm-editor .cm-content': { minHeight: '100%' },
});

// ---------------------------------------------------------------------------
// 公共类型
// ---------------------------------------------------------------------------

export interface QianjiEditorHandle {
  /** 在光标处或末尾插入文本 */
  insertText: (text: string, position?: 'cursor' | 'end') => void;
  /** 整体替换编辑器内容 */
  setValue: (text: string) => void;
  /** 聚焦编辑器 */
  focus: () => void;
  /** 获取当前内容 */
  getValue: () => string;
  /** 获取当前选区范围（字符偏移） */
  getSelection: () => { from: number; to: number };
  /** 获取当前光标行列（1-based） */
  getCursorPosition: () => { line: number; column: number };
  /** 暴露底层 EditorView（仅限内核内部扩展使用，宿主禁止直接调用 dispatch） */
  getEditorView: () => EditorView | null;
}

export interface QianjiPythonEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** 编辑器使用场景，影响部分默认配置 */
  mode?: 'fullscreen' | 'inline' | 'workflow';
  /** 宿主注入的变量补全候选项（通常来自 pythonInputVars） */
  completionItems?: CompletionItem[];
  /**
   * 额外 Extension，供宿主按需注入。
   * ⚠️ 宿主必须用 useMemo 稳定此引用，避免每次 render 传入字面量数组
   * 导致 mergedExtensions 重建、选区/补全菜单被重置。
   * 示例：`const ext = useMemo(() => [myExt], []);`
   */
  extensions?: Extension[];
  readOnly?: boolean;
  placeholder?: string;
  minHeight?: string;
  height?: string;
  autoFocus?: boolean;
  /**
   * 是否禁用 Esc 关闭外层宿主（如 Radix Sheet/Dialog/Popover）。
   * 全屏、工作流等不希望 Esc 连带关闭容器的场景传 true。
   * 启用后仅在编辑器焦点内拦截并 preventDefault，不影响外部。
   */
  disableEscapeClose?: boolean;
  /** 光标变化回调（1-based 行列） */
  onCursorChange?: (payload: { line: number; column: number }) => void;
  /** 编辑器内容变化后的扩展回调（含 EditorView 引用） */
  onUpdate?: (payload: { code: string; view: EditorView }) => void;
  /** 主题（默认 light） */
  theme?: QianjiTheme;
}

// ---------------------------------------------------------------------------
// 组件实现
// ---------------------------------------------------------------------------

export const QianjiPythonEditor = forwardRef<QianjiEditorHandle, QianjiPythonEditorProps>(
  function QianjiPythonEditor(props, ref) {
    const {
      value,
      onChange,
      mode = 'fullscreen',
      completionItems,
      extensions: extraExtensions,
      readOnly = false,
      placeholder: placeholderText,
      minHeight,
      height,
      autoFocus = false,
      disableEscapeClose = false,
      onCursorChange,
      onUpdate,
      theme = 'light',
    } = props;

    const cmRef = useRef<ReactCodeMirrorRef>(null);

    // 千机 Python Extensions（含 python() + 4空格缩进 + 补全）
    const pythonExtensions = useQianjiPythonExtensions(completionItems);

    // 汉化搜索面板（fullscreen / workflow 模式注入，inline 不需要）
    const searchExt = useMemo<Extension[]>(
      () => (mode !== 'inline' ? [qianjiSearchExtension()] : []),
      [mode],
    );

    // Placeholder Extension（仅在有文案时注入）
    const placeholderExt = useMemo(() => {
      const text =
        placeholderText ??
        (mode === 'inline'
          ? '输入 Python 代码...'
          : '输入 Python 代码...\n输入 input.get(" 查看可用变量');
      return cmPlaceholder(text);
    }, [placeholderText, mode]);

    // readOnly Extension
    const readOnlyExt = useMemo(
      () => EditorState.readOnly.of(readOnly),
      [readOnly],
    );

    // 合并所有 Extensions（顺序：布局 → 语言+补全 → 只读 → placeholder → 搜索 → 宿主扩展）
    const mergedExtensions = useMemo<Extension[]>(
      () => [
        layoutFix,
        ...pythonExtensions,
        readOnlyExt,
        placeholderExt,
        ...searchExt,
        ...(extraExtensions ?? []),
      ],
      [pythonExtensions, readOnlyExt, placeholderExt, searchExt, extraExtensions],
    );

    // ---------------------------------------------------------------------------
    // onUpdate 回调：光标变化 + 宿主自定义回调
    // ---------------------------------------------------------------------------
    const handleUpdate = useMemo(
      () => (update: ViewUpdate) => {
        if (update.selectionSet && onCursorChange) {
          const { head } = update.state.selection.main;
          const line = update.state.doc.lineAt(head);
          onCursorChange({ line: line.number, column: head - line.from + 1 });
        }
        // onUpdate 仅在文档内容变化时触发（不含光标移动）
        // 光标变化已由 onCursorChange 处理，避免工作流宿主在每次光标移动时跑 parseWorkflowInterface
        if (onUpdate && update.docChanged) {
          onUpdate({ code: update.state.doc.toString(), view: update.view });
        }
      },
      [onCursorChange, onUpdate],
    );

    // ---------------------------------------------------------------------------
    // 命令式 API（QianjiEditorHandle）
    // ---------------------------------------------------------------------------
    useImperativeHandle(ref, () => ({
      insertText(text: string, position: 'cursor' | 'end' = 'cursor') {
        const view = cmRef.current?.view;
        if (!view) return;
        const { from, to } =
          position === 'cursor'
            ? view.state.selection.main
            : { from: view.state.doc.length, to: view.state.doc.length };
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        view.focus();
      },

      setValue(text: string) {
        const view = cmRef.current?.view;
        if (!view) return;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
        });
      },

      focus() {
        cmRef.current?.view?.focus();
      },

      getValue() {
        return cmRef.current?.view?.state.doc.toString() ?? '';
      },

      getSelection() {
        const view = cmRef.current?.view;
        if (!view) return { from: 0, to: 0 };
        const { from, to } = view.state.selection.main;
        return { from, to };
      },

      getCursorPosition() {
        const view = cmRef.current?.view;
        if (!view) return { line: 1, column: 1 };
        const head = view.state.selection.main.head;
        const line = view.state.doc.lineAt(head);
        return { line: line.number, column: head - line.from + 1 };
      },

      getEditorView() {
        return cmRef.current?.view ?? null;
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []); // 空依赖数组：handle 方法内部通过 cmRef（stable ref）访问 view，不需要跟踪外部变量

    // autoFocus：CodeMirror 挂载完成后自动聚焦
    useEffect(() => {
      if (autoFocus) {
        // requestAnimationFrame 确保 DOM 已完全渲染
        const id = requestAnimationFrame(() => cmRef.current?.view?.focus());
        return () => cancelAnimationFrame(id);
      }
    }, [autoFocus]);

    // -------------------------------------------------------------------------
    // 统一拦截逻辑（3 个入口共用，全部走 window capture 阶段）
    //   理由：表格的全局快捷键（TableViewV2）用 document.addEventListener('keydown', _, true)
    //         监听 Cmd+Z/A/V 等。document capture 比任何子节点 handler 都早。
    //         唯一能赶在它之前的位置是 window capture（事件传播路径：window → document → ...）。
    //
    //   1. Cmd/Ctrl + Z/Y：编辑器获焦时拦截。CM 内置 history 通过 historyKeymap 绑定
    //      这两个键，会在 keymap 阶段处理；我们 stopImmediatePropagation 阻止表格
    //      document-capture handler 也执行同名 undo。
    //   2. Escape（disableEscapeClose=true）：阻止 Radix DismissableLayer dismiss。
    //
    //   注意：不在 view.dom 上挂 listener，避免与 CM 内部事件分发冲突
    //         （之前曾导致 Space 字符无法插入的回归）。
    // -------------------------------------------------------------------------
    useEffect(() => {
      const handler = (e: KeyboardEvent) => {
        const view = cmRef.current?.view;
        if (!view) return;
        const target = e.target as Node | null;
        if (!view.dom.contains(target)) return;

        const isMod = e.metaKey || e.ctrlKey;
        if (isMod) {
          const key = e.key.toLowerCase();
          // Cmd/Ctrl + Z（不带 Shift）→ undo
          if (key === 'z' && !e.shiftKey) {
            e.preventDefault();
            e.stopImmediatePropagation();
            undo(view);
            return;
          }
          // Cmd/Ctrl + Shift + Z 或 Cmd/Ctrl + Y → redo
          if ((key === 'z' && e.shiftKey) || key === 'y') {
            e.preventDefault();
            e.stopImmediatePropagation();
            redo(view);
            return;
          }
        }

        if (disableEscapeClose && e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeCompletion(view);
        }
      };
      window.addEventListener('keydown', handler, true);
      return () => window.removeEventListener('keydown', handler, true);
    }, [disableEscapeClose]);

    // -------------------------------------------------------------------------
    // 按键隔离：在 cm-editor bubble 阶段 stopPropagation 所有 keydown。
    //
    // 根因：内核常被 Radix Popover/Dialog/Sheet 包裹（如 FieldHeader 弹出的
    //   FieldConfigPanel）。它们在 React tree 上层会响应 onKeyDown 与 typeahead，
    //   导致 Space 被 preventDefault（后果：beforeinput 不触发，空格无法输入）。
    //
    // 这里 stopPropagation 只阻止 native bubble 继续向上走：
    //   • CM 自身的 keydown handler 是在 cm-content/cm-editor 上同级注册的，不受影响
    //   • 表格全局快捷键、Radix DismissableLayer Esc 都用 capture 阶段，不受影响
    //   • React 17+ 事件委托到 root container，冲不到 root 就不会触发任何 onKeyDown
    //   • 内核自己需要的 Cmd+Z / Esc 已在上面 window capture 拦截，无损失
    // -------------------------------------------------------------------------
    useEffect(() => {
      let raf = 0;
      let cleanup: (() => void) | null = null;
      const setup = () => {
        const view = cmRef.current?.view;
        if (!view) {
          raf = requestAnimationFrame(setup);
          return;
        }
        const stop = (e: KeyboardEvent) => {
          e.stopPropagation();
        };
        view.dom.addEventListener('keydown', stop, false);
        cleanup = () => view.dom.removeEventListener('keydown', stop, false);
      };
      raf = requestAnimationFrame(setup);
      return () => {
        cancelAnimationFrame(raf);
        cleanup?.();
      };
    }, []);

    // ---------------------------------------------------------------------------
    // basicSetup 按模式差异化
    // ---------------------------------------------------------------------------
    const basicSetup = useMemo(() => {
      const common = {
        lineNumbers: true,
        highlightActiveLineGutter: true,
        highlightActiveLine: true,
        bracketMatching: true,
        closeBrackets: true,
        // 自定义补全已在 mergedExtensions 中注入，禁用 basicSetup 内置的
        autocompletion: false,
        syntaxHighlighting: true,
        indentOnInput: true,
        history: true,
      };
      if (mode === 'inline') {
        return { ...common, foldGutter: false, searchKeymap: false };
      }
      // searchKeymap:false — 由 qianjiSearchExtension 注入汉化版（禁用 basicSetup 默认英文面板）
      return { ...common, foldGutter: true, searchKeymap: false };
    }, [mode]);

    return (
      <CodeMirror
        ref={cmRef}
        value={value}
        onChange={onChange}
        onUpdate={handleUpdate}
        extensions={mergedExtensions}
        theme={theme === 'dark' ? qianjiDarkTheme : qianjiLightTheme}
        basicSetup={basicSetup}
        // indentWithTab=true：Tab 键由编辑器接管（不移走焦点）
        // 实际缩进单位由 indentUnit.of('    ') 决定（四个空格，硬约束）
        indentWithTab
        height={height}
        minHeight={minHeight ?? (mode === 'fullscreen' || mode === 'workflow' ? '200px' : '120px')}
        style={{
          fontSize: '13px',
          fontFamily:
            'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, monospace',
          lineHeight: '1.6',
          flex: mode !== 'inline' ? 1 : undefined,
        }}
      />
    );
  },
);

QianjiPythonEditor.displayName = 'QianjiPythonEditor';
