// The cost notice shown before a document of more than 50 pages is read: the page count, the file name as plain
// text, the estimated cost against what is left, and two choices. Focus stays inside the dialog and goes back to
// where it was when the notice closes; Escape cancels; a double click calls once.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CostNotice, needsCostNotice, type CostNoticeProps } from './CostNotice';

const onGoOn = vi.fn();
const onCancel = vi.fn();

afterEach(() => {
  onGoOn.mockClear();
  onCancel.mockClear();
});

const props = (over: Partial<CostNoticeProps> = {}): CostNoticeProps => ({
  pages: 51,
  estimateMicroUsd: 1_250_000,
  leftMicroUsd: 12_340_000,
  allowanceMicroUsd: 20_000_000,
  fileName: 'invented-writ-petition.pdf',
  onGoOn,
  onCancel,
  ...over,
});

const renderNotice = (over: Partial<CostNoticeProps> = {}) => render(
  <div>
    <button type="button" id="opener">Open document</button>
    <button type="button" id="behind">Behind</button>
    <CostNotice {...props(over)} />
    <p id="app-announcer" aria-live="polite" />
  </div>,
);

describe('needsCostNotice', () => {
  it('asks for 51 pages and more, not for 50 or less', () => {
    expect(needsCostNotice(0)).toBe(false);
    expect(needsCostNotice(50)).toBe(false);
    expect(needsCostNotice(51)).toBe(true);
    expect(needsCostNotice(500)).toBe(true);
  });
});

describe('CostNotice', () => {
  it('renders nothing for 50 pages', () => {
    const { container } = render(<CostNotice {...props({ pages: 50 })} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the title, the file name as plain text and the exact texts for 51 pages', () => {
    renderNotice();
    const dialog = screen.getByRole('dialog', { name: 'This document has 51 pages' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('This document has 51 pages')).toBeInTheDocument();
    expect(screen.getByText('invented-writ-petition.pdf')).toBeInTheDocument();
    expect(screen.getByText('Reading it will use about $1.30 of your $12.34 left.')).toBeInTheDocument();
    expect(screen.getByText('Please check that this is the right document.')).toBeInTheDocument();
    const goOn = screen.getByRole('button', { name: 'Read the document' });
    const cancel = screen.getByRole('button', { name: 'Choose another' });
    expect(goOn).toHaveAttribute('type', 'button');
    expect(cancel).toHaveAttribute('type', 'button');
  });

  it('shows no warning when the estimate fits within what is left', () => {
    renderNotice({ estimateMicroUsd: 1_000_000, leftMicroUsd: 1_000_000 });
    expect(screen.queryByText('This is more than you have left. Only a part may be read.')).toBeNull();
  });

  it('without an estimate says a larger part of the allowance will be used', () => {
    renderNotice({ estimateMicroUsd: null });
    expect(screen.getByText('Reading it will use a larger part of your allowance.')).toBeInTheDocument();
    expect(screen.queryByText(/Reading it will use about/)).toBeNull();
  });

  it('without the amount left says a larger part of the allowance will be used, never a dash', () => {
    renderNotice({ leftMicroUsd: null, allowanceMicroUsd: 5_000_000 });
    // Decision: with no dollar limit the sentence is the allowance sentence; a dash is never put inside the money line.
    expect(screen.getByText('Reading it will use a larger part of your allowance.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('of your — left');
    // The whole allowance must not pass for what is left.
    expect(document.body.textContent).not.toContain('$5.00');
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('shows a dash for a negative or unusable amount', () => {
    renderNotice({ leftMicroUsd: -5_000_000, allowanceMicroUsd: null });
    expect(screen.getByText('Reading it will use about $1.30 of your — left.')).toBeInTheDocument();
    expect(screen.getByText(/^Reading it will use about/).textContent).not.toMatch(/-\d/);
  });

  it('warns when the estimate is above what is left', () => {
    renderNotice({ estimateMicroUsd: 4_000_000, leftMicroUsd: 3_999_999 });
    expect(screen.getByText('This is more than you have left. Only a part may be read.')).toBeInTheDocument();
  });

  it('rounds an estimate up to the next 10 cents and never shows 0', () => {
    const shown = (estimateMicroUsd: number): string => {
      const view = renderNotice({ estimateMicroUsd, leftMicroUsd: 1_000_000_000, allowanceMicroUsd: 1_000_000_000 });
      const line = screen.getByText(/^Reading it will use about/).textContent ?? '';
      view.unmount();
      return line;
    };
    expect(shown(0)).toBe('Reading it will use about $0.10 of your $1000.00 left.');
    expect(shown(1)).toBe('Reading it will use about $0.10 of your $1000.00 left.');
    expect(shown(99_999)).toBe('Reading it will use about $0.10 of your $1000.00 left.');
    expect(shown(100_000)).toBe('Reading it will use about $0.10 of your $1000.00 left.');
    expect(shown(100_001)).toBe('Reading it will use about $0.20 of your $1000.00 left.');
  });

  it('shows large values with two decimals', () => {
    renderNotice({ estimateMicroUsd: 123_456_789_000, leftMicroUsd: 987_654_321_000, allowanceMicroUsd: 987_654_321_000 });
    expect(screen.getByText('Reading it will use about $123456.80 of your $987654.32 left.')).toBeInTheDocument();
  });

  it('writes a long file name and one holding HTML as plain text', () => {
    const long = `${'a-very-long-file-name-'.repeat(12)}petition.pdf`;
    const { unmount } = renderNotice({ fileName: long });
    expect(screen.getByText(long)).toBeInTheDocument();
    unmount();
    const html = '<img src=x onerror="alert(1)"> & <b>bold</b>';
    const { container } = renderNotice({ fileName: html });
    expect(screen.getByText(html)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('calls onGoOn once on a double click and onCancel once on a double click', () => {
    renderNotice();
    const goOn = screen.getByRole('button', { name: 'Read the document' });
    fireEvent.click(goOn);
    fireEvent.click(goOn);
    expect(onGoOn).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel once on a double click on Choose another', () => {
    renderNotice();
    const cancel = screen.getByRole('button', { name: 'Choose another' });
    fireEvent.click(cancel);
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onGoOn).not.toHaveBeenCalled();
  });

  it('Escape cancels, never during IME composition', () => {
    renderNotice();
    const title = screen.getByRole('heading', { name: 'This document has 51 pages' });
    fireEvent.keyDown(title, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(title, { key: 'Escape', keyCode: 229 });
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('keeps Tab inside the dialog and brings a lost focus back', () => {
    renderNotice();
    const dialog = screen.getByRole('dialog');
    const goOn = screen.getByRole('button', { name: 'Read the document' });
    const cancel = screen.getByRole('button', { name: 'Choose another' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    goOn.focus();
    fireEvent.keyDown(goOn, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
    cancel.focus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(goOn);
    goOn.focus();
    fireEvent.keyDown(goOn, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    document.getElementById('behind')!.focus();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    document.getElementById('behind')!.focus();
    fireEvent.keyDown(document.body, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('focuses inside on open and goes back to the opener when it closes', () => {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.textContent = 'Open document';
    document.body.appendChild(opener);
    opener.focus();
    const view = render(<CostNotice {...props()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('puts the page behind it out of reach while open and gives it back on close', () => {
    const view = renderNotice();
    const behind = document.getElementById('behind');
    expect(behind).toHaveAttribute('inert');
    expect(document.getElementById('app-announcer')).not.toHaveAttribute('inert');
    view.unmount();
    expect(behind).not.toHaveAttribute('inert');
  });
});
