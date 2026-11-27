import ClientBody from '@/app/ClientBody';
import { optimisticUpdateManager } from '@/lib/optimisticUpdateManager';
import { hasUnsavedDrafts } from '@/lib/unsavedDrafts';
import type { DataRow } from '@/types';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberEditor } from './NumberEditor';
import { TextEditor } from './TextEditor';

const { latestRow } = vi.hoisted(() => ({ latestRow: { id: 'row-1', value: 'original', other: 'remote' } }));

vi.mock('@/lib/store', () => ({
  useAppStore: Object.assign(
    (selector: (state: { restoreSession: () => void }) => unknown) => selector({ restoreSession: () => {} }),
    { getState: () => ({ currentProject: { data: [latestRow] } }) },
  ),
}));

vi.mock('@/lib/notify', () => ({ notify: { warning: vi.fn() } }));
vi.mock('@/components/OfflineIndicator', () => ({ OfflineIndicator: () => null }));
vi.mock('@/lib/api', () => ({ hasPendingWrites: () => false }));
vi.mock('@/lib/offlineQueue', () => ({ offlineQueue: { hasPendingEdits: () => false } }));

function unloadIsBlocked(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  fireEvent(window, event);
  return event.defaultPrevented;
}

function editorProps(value: unknown) {
  return {
    row: { id: 'row-1', value, other: 'stale' },
    column: { key: 'value' },
    field: { id: 'value', name: '内容', type: 'text' },
    onRowChange: vi.fn(),
    onClose: vi.fn(),
  } as unknown as ComponentProps<typeof TextEditor>;
}

beforeEach(() => {
  vi.useFakeTimers();
  optimisticUpdateManager.clear();
});

afterEach(() => {
  vi.useRealTimers();
  optimisticUpdateManager.clear();
});

describe.each([
  { name: 'text', Editor: TextEditor, initial: 'original', draft: 'cancelled' },
  { name: 'number', Editor: NumberEditor, initial: 10, draft: '99' },
])('$name editor', ({ Editor, initial, draft }) => {
  it('discards cancelled drafts across a later external row update and ignores blur after Escape', async () => {
    const props = editorProps(initial);
    render(
      <div className="rdg-cell">
        <Editor {...props} />
      </div>,
    );
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: draft } });
    act(() => vi.advanceTimersByTime(350));
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.blur(input);
    await act(async () => {});

    expect(props.onClose).toHaveBeenCalledExactlyOnceWith(false);
    expect(hasUnsavedDrafts()).toBe(false);
    expect(props.onRowChange).not.toHaveBeenCalledWith(expect.anything(), true);
    const externalRows: DataRow[] = [{ id: 'row-1', value: initial, other: 'updated' }];
    expect(optimisticUpdateManager.mergeExternalData(externalRows, externalRows)).toEqual(externalRows);
  });

  it('commits the latest value once and preserves another field updated remotely', async () => {
    const props = editorProps(initial);
    render(
      <div className="rdg-cell">
        <Editor {...props} />
      </div>,
    );
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: draft } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.blur(input);
    await act(async () => {});
    act(() => vi.advanceTimersByTime(350));

    expect(props.onRowChange).toHaveBeenCalledExactlyOnceWith(
      { ...latestRow, value: Editor === NumberEditor ? 99 : draft },
      true,
    );
    expect(props.onClose).toHaveBeenCalledExactlyOnceWith(true);
    expect(hasUnsavedDrafts()).toBe(false);
  });

  it('warns about a local draft without a request, including after RDG supplies the draft as row props', () => {
    const props = editorProps(initial);
    const view = render(
      <ClientBody>
        <div className="rdg-cell">
          <Editor {...props} />
        </div>
      </ClientBody>,
    );
    expect(unloadIsBlocked()).toBe(false);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: draft } });
    expect(unloadIsBlocked()).toBe(true);
    act(() => vi.advanceTimersByTime(350));
    view.rerender(
      <ClientBody>
        <div className="rdg-cell">
          <Editor {...props} row={{ ...props.row, value: draft }} />
        </div>
      </ClientBody>,
    );
    expect(unloadIsBlocked()).toBe(true);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(unloadIsBlocked()).toBe(false);
  });

  it('removes a draft on unmount and when its original value is restored', () => {
    const props = editorProps(initial);
    const view = render(
      <div className="rdg-cell">
        <Editor {...props} />
      </div>,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: draft } });
    expect(hasUnsavedDrafts()).toBe(true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: String(initial) } });
    expect(hasUnsavedDrafts()).toBe(false);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: draft } });
    expect(hasUnsavedDrafts()).toBe(true);
    view.unmount();
    expect(hasUnsavedDrafts()).toBe(false);
  });

  it('commits the latest draft on popstate before router listeners and only once', async () => {
    const props = editorProps(initial);
    render(
      <ClientBody>
        <div className="rdg-cell">
          <Editor {...props} />
        </div>
      </ClientBody>,
    );
    const observeNavigation = vi.fn(() => expect(props.onRowChange).toHaveBeenCalledWith(expect.anything(), true));
    window.addEventListener('popstate', observeNavigation);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: draft } });
    fireEvent.popState(window);
    expect(observeNavigation).toHaveBeenCalledOnce();
    fireEvent.popState(window);
    fireEvent.blur(screen.getByRole('textbox'));
    await act(async () => {});
    expect(props.onRowChange).toHaveBeenCalledExactlyOnceWith(
      { ...latestRow, value: Editor === NumberEditor ? 99 : draft },
      true,
    );
    expect(hasUnsavedDrafts()).toBe(false);
    window.removeEventListener('popstate', observeNavigation);
  });

  it('does not commit on popstate when unchanged or after Escape', () => {
    const props = editorProps(initial);
    render(
      <ClientBody>
        <div className="rdg-cell">
          <Editor {...props} />
        </div>
      </ClientBody>,
    );
    fireEvent.popState(window);
    expect(props.onRowChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: draft } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    fireEvent.popState(window);
    expect(props.onRowChange).not.toHaveBeenCalled();
  });
});

it('commits an empty numeric cell even before the debounce expires', () => {
  const props = editorProps(10);
  render(<NumberEditor {...props} />);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(props.onRowChange).toHaveBeenCalledExactlyOnceWith({ ...latestRow, value: '' }, true);
});
