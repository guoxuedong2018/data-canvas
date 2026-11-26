import { useCallback, useLayoutEffect, useRef } from 'react';

// Drafts are separate from HTTP writes: an editor can have unsaved input before
// the first request, including while its existing debounce is still running.
const drafts = new Map<symbol, (() => void) | undefined>();

export const hasUnsavedDrafts = () => drafts.size > 0;

export function flushUnsavedDrafts(): void {
  for (const id of [...drafts.keys()]) drafts.get(id)?.();
}

export function useUnsavedDraft(dirty: boolean, flush?: () => void): () => void {
  const id = useRef(Symbol('unsaved-draft')).current;
  const latestFlush = useRef(flush);
  latestFlush.current = flush;
  // Recheck each render so a new edit after clear() registers even if dirty stayed true.
  useLayoutEffect(() => {
    if (dirty) drafts.set(id, () => latestFlush.current?.());
    else drafts.delete(id);
    return () => {
      drafts.delete(id);
    };
  });
  return useCallback(() => {
    drafts.delete(id);
  }, [id]);
}
