import { createRef } from 'react';
import type { ChangeEvent } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FileButton } from './FileButton';

describe('FileButton', () => {
  it('gives one tab stop: a visible button that opens the hidden input', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const inputRef = createRef<HTMLInputElement>();
    const { container } = render(
      <FileButton label="Upload an annexure" accept=".pdf" multiple id="annexure-file" inputRef={inputRef} onChange={onChange} />,
    );
    const button = screen.getByRole('button', { name: 'Upload an annexure' });
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('file-button__label');
    expect(button).not.toHaveAttribute('aria-hidden');
    const input = screen.getByLabelText('Upload an annexure') as HTMLInputElement;
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', '.pdf');
    expect(input.multiple).toBe(true);
    expect(input.id).toBe('annexure-file');
    expect(input).toHaveClass('visually-hidden');
    expect(input).toHaveAttribute('tabindex', '-1');
    expect(input).toHaveAttribute('aria-hidden', 'true');
    expect(inputRef.current).toBe(input);
    // The picker is opened by the button, never by a tab stop of its own.
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    const wrapper = container.querySelector('.file-button');
    expect(wrapper).not.toHaveClass('file-button--focused');
    await user.click(button);
    expect(click).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
    expect(wrapper).toHaveClass('file-button--focused');
    act(() => { button.blur(); });
    expect(wrapper).not.toHaveClass('file-button--focused');
    await user.tab();
    expect(button).toHaveFocus();
    expect(wrapper).toHaveClass('file-button--focused');
  });

  it('shows the chosen name beside the button, and nothing when there is none', () => {
    const view = render(<FileButton label="Choose file" chosen="written-statement.pdf" onChange={vi.fn()} />);
    expect(screen.getByText('written-statement.pdf')).toBeInTheDocument();
    view.unmount();
    const { container } = render(<FileButton label="Choose file" chosen={null} onChange={vi.fn()} />);
    expect(container.querySelector('.file-button__chosen')).toBeNull();
  });

  it('passes the chosen file to onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FileButton label="Upload an annexure" onChange={onChange} />);
    const input = screen.getByLabelText('Upload an annexure');
    const file = new File(['text'], 'affidavit.pdf', { type: 'application/pdf' });
    await user.upload(input, file);
    expect(onChange).toHaveBeenCalledTimes(1);
    const event = onChange.mock.calls[0]?.[0] as ChangeEvent<HTMLInputElement>;
    expect(event.target.files?.[0]?.name).toBe('affidavit.pdf');
  });

  it('opens the picker on Enter and on Space, and on no other key', async () => {
    const user = userEvent.setup();
    render(<FileButton label="Upload an annexure" onChange={vi.fn()} />);
    const input = screen.getByLabelText('Upload an annexure');
    const button = screen.getByRole('button', { name: 'Upload an annexure' });
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    button.focus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledTimes(1);
    await user.keyboard(' ');
    expect(click).toHaveBeenCalledTimes(2);
    await user.keyboard('a');
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('passes disabled to the input and disables the button', () => {
    render(<FileButton label="Upload an annexure" disabled onChange={vi.fn()} />);
    expect(screen.getByLabelText('Upload an annexure')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Upload an annexure' })).toBeDisabled();
  });

  it('describes the visible button with the given line id, and nothing when no id is given', () => {
    const view = render(<FileButton label="Upload an annexure" describedBy="held-line" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Upload an annexure' })).toHaveAttribute('aria-describedby', 'held-line');
    expect(screen.getByLabelText('Upload an annexure')).not.toHaveAttribute('aria-describedby');
    view.unmount();
    render(<FileButton label="Upload an annexure" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Upload an annexure' })).not.toHaveAttribute('aria-describedby');
  });
});
