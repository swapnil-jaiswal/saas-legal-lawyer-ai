import { createRef } from 'react';
import type { ChangeEvent } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FileButton } from './FileButton';

describe('FileButton', () => {
  it('looks like a secondary button and is the input\u2019s accessible name', () => {
    const onChange = vi.fn();
    const inputRef = createRef<HTMLInputElement>();
    render(
      <FileButton label="Upload an annexure" accept=".pdf" multiple id="annexure-file" inputRef={inputRef} onChange={onChange} />,
    );
    const input = screen.getByLabelText('Upload an annexure') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', '.pdf');
    expect(input.multiple).toBe(true);
    expect(input.id).toBe('annexure-file');
    expect(input).toHaveClass('visually-hidden');
    expect(inputRef.current).toBe(input);
    const label = screen.getByText('Upload an annexure');
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveAttribute('for', 'annexure-file');
    expect(label).toHaveClass('file-button__label');
    expect(label).not.toHaveAttribute('aria-hidden');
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

  it('opens the picker on Enter and on Space, and on no other key', () => {
    render(<FileButton label="Upload an annexure" onChange={vi.fn()} />);
    const input = screen.getByLabelText('Upload an annexure');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(click).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: ' ' });
    expect(click).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.keyDown(input, { key: 'a' });
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('shows a focus ring class while the hidden input has the focus', async () => {
    const user = userEvent.setup();
    const { container } = render(<FileButton label="Upload an annexure" onChange={vi.fn()} />);
    const input = screen.getByLabelText('Upload an annexure');
    const wrapper = container.querySelector('.file-button');
    expect(wrapper).not.toHaveClass('file-button--focused');
    await user.tab();
    expect(input).toHaveFocus();
    expect(wrapper).toHaveClass('file-button--focused');
    fireEvent.blur(input);
    expect(wrapper).not.toHaveClass('file-button--focused');
  });

  it('passes disabled to the input', () => {
    render(<FileButton label="Upload an annexure" disabled onChange={vi.fn()} />);
    expect(screen.getByLabelText('Upload an annexure')).toBeDisabled();
  });
});
