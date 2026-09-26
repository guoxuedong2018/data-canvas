'use client';

import dynamic from 'next/dynamic';
import { Suspense, forwardRef, lazy } from 'react';
import type { QianjiEditorHandle, QianjiPythonEditorProps } from './QianjiPythonEditor';

// CodeMirror with the Python grammar and lint, and the AI panel with its Markdown
// renderer and pinyin-pro, load the first time an editor is opened instead of with the
// Build view. Each placeholder fills the same box as the component it stands in for.

function FillPlaceholder() {
  return <div className="w-full h-full bg-gray-100 animate-pulse" aria-busy="true" />;
}

const QianjiPythonEditorImpl = lazy(() =>
  import('./QianjiPythonEditor').then((m) => ({ default: m.QianjiPythonEditor })),
);

/** QianjiPythonEditor, loaded on first use; the ref reaches the editor once it is loaded. */
export const LazyQianjiPythonEditor = forwardRef<QianjiEditorHandle, QianjiPythonEditorProps>(
  function LazyQianjiPythonEditor(props, ref) {
    return (
      <Suspense fallback={<FillPlaceholder />}>
        <QianjiPythonEditorImpl {...props} ref={ref} />
      </Suspense>
    );
  },
);

export const LazyAiChatPanel = dynamic(() => import('./AiChatPanel').then((m) => m.AiChatPanel), {
  ssr: false,
  loading: () => <FillPlaceholder />,
});

// Same backdrop and window frame (initial position and size) as DraggableCodeEditor.
function DraggableEditorPlaceholder() {
  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-[99998]" />
      <div
        className="fixed z-[99999] bg-white rounded-lg shadow-2xl border border-gray-300 overflow-hidden"
        style={{ left: 200, top: 80, width: 960, height: 520 }}
        aria-busy="true"
      >
        <div className="h-full bg-gray-100 animate-pulse" />
      </div>
    </>
  );
}

export const LazyDraggableCodeEditor = dynamic(
  () => import('./DraggableCodeEditor').then((m) => m.DraggableCodeEditor),
  { ssr: false, loading: () => <DraggableEditorPlaceholder /> },
);
