import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { hasUnsavedDrafts, useUnsavedDraft } from './unsavedDrafts';

function Draft({ name, dirty }: { name: string; dirty: boolean }) {
  const clear = useUnsavedDraft(dirty);
  return (
    <button type="button" onClick={clear}>
      {name}
    </button>
  );
}

test('saving or closing one editor preserves warnings for other unsaved drafts', () => {
  const first = render(<Draft name="first" dirty />);
  const second = render(<Draft name="second" dirty />);
  expect(hasUnsavedDrafts()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'first' }));
  expect(hasUnsavedDrafts()).toBe(true);
  first.unmount();
  expect(hasUnsavedDrafts()).toBe(true);
  second.rerender(<Draft name="second" dirty={false} />);
  expect(hasUnsavedDrafts()).toBe(false);
  second.rerender(<Draft name="second" dirty />);
  expect(hasUnsavedDrafts()).toBe(true);
  second.unmount();
  expect(hasUnsavedDrafts()).toBe(false);
});
