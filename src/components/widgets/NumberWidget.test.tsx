import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NumberWidget } from './NumberWidget';

// The icon-only buttons carry aria-labels, so the test reaches them the way a screen
// reader user would.
const editButton = () => screen.getByRole('button', { name: '编辑' });
const saveButton = () => screen.getByRole('button', { name: '保存' });
const cancelButton = () => screen.getByRole('button', { name: '取消' });

describe('NumberWidget', () => {
  it('shows an em dash for an empty value and a grouped number otherwise', () => {
    const { rerender } = render(<NumberWidget fieldName="金额" value="" onChange={vi.fn()} />);
    expect(screen.getByText('—')).toBeInTheDocument();

    rerender(<NumberWidget fieldName="金额" value="1234567" onChange={vi.fn()} />);
    expect(screen.getByText((1234567).toLocaleString())).toBeInTheDocument();
  });

  it('saves a normalised number', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<NumberWidget fieldName="金额" value="10" onChange={onChange} />);

    await user.click(editButton());
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, '0012.50');
    await user.click(saveButton());

    expect(onChange).toHaveBeenCalledWith('12.5');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('refuses a value that is not a number and stays in edit mode', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<NumberWidget fieldName="金额" value="10" onChange={onChange} />);

    await user.click(editButton());
    const input = screen.getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'abc');
    await user.click(saveButton());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('discards the edit on cancel', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<NumberWidget fieldName="金额" value="10" onChange={onChange} />);

    await user.click(editButton());
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), '99');
    await user.click(cancelButton());

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText((10).toLocaleString())).toBeInTheDocument();
  });

  it('saves on Enter and cancels on Escape', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<NumberWidget fieldName="金额" value="10" onChange={onChange} />);

    await user.click(editButton());
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), '42{Enter}');
    expect(onChange).toHaveBeenCalledWith('42');

    await user.click(editButton());
    await user.type(screen.getByRole('textbox'), '7{Escape}');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not open the editor when disabled', async () => {
    const user = userEvent.setup();
    render(<NumberWidget fieldName="金额" value="10" onChange={vi.fn()} disabled />);
    await user.click(editButton());
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
