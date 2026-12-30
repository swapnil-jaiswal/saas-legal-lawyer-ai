// From the second section of a draft on, "Confirm and send" sits at the top of the sheet as well as the bottom, with
// one handler; only the top one is in the tab order and read by a screen reader. The first time in a draft the sheet
// has it at the bottom alone. While a possible name is listed (in either list), or the preview is out of date or
// busy, the top button stays away. The exact text sent is one press away and reads as the request body.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const BODY = JSON.stringify({ task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'grounds' });

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> | boolean = {}, hindi = false) => {
  const props = {
    json: BODY, outOfDate: false, busy: false, busyReason: null, omitted: null,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(),
    ...(typeof over === 'boolean' ? { topConfirm: over } : over),
  };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
};

describe('SendPreview: Confirm and send at the top from the second section on', () => {
  it('offers one Confirm and send at the bottom on the first time in a draft, in the tab order', () => {
    setup(false);
    const buttons = screen.getAllByRole<HTMLButtonElement>('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
    const flow = Array.from(document.querySelectorAll('button')).map((b) => b.textContent ?? '');
    expect(flow.indexOf('Confirm and send')).toBeGreaterThan(flow.length - 3);
  });

  it('keeps one Confirm and send at the bottom for the first section of a draft', () => {
    cleanup();
    setup();
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
  });

  it('offers it at the top too from the second section on, both with one handler, only the top in the tab order', () => {
    cleanup();
    const { onConfirm } = setup(true);
    // A screen reader hears the action once: the bottom copy is hidden from it and stays for the mouse.
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(1);
    const buttons = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent === 'Confirm and send');
    expect(buttons).toHaveLength(2);
    // The top one comes before the body text; the bottom one stays after it.
    const all = Array.from(document.querySelectorAll('button'));
    const top = buttons[0]!;
    const bottom = buttons[1]!;
    expect(all.indexOf(top)).toBeLessThan(all.indexOf(bottom));
    const heading = screen.getByRole('heading', { name: 'What will be sent' });
    expect(heading.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top).not.toHaveAttribute('tabindex');
    expect(bottom).toHaveAttribute('tabindex', '-1');
    expect(bottom).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(top);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(bottom);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('offers it at the top too from the second section on, one handler, one tab stop', () => {
    cleanup();
    const props = setup({ topConfirm: true });
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(1);
    const buttons = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent === 'Confirm and send');
    expect(buttons).toHaveLength(2);
    const [top, bottom] = buttons;
    const heading = screen.getByRole('heading', { name: 'What will be sent' });
    // The top one comes after the heading and before the body; the bottom one stays at the foot.
    expect(heading.compareDocumentPosition(top!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top!.compareDocumentPosition(bottom!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top).not.toHaveAttribute('tabindex');
    expect(bottom).toHaveAttribute('tabindex', '-1');
    fireEvent.click(top!);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(bottom!);
    expect(props.onConfirm).toHaveBeenCalledTimes(2);
  });

  it('leaves the top button out while a possible name in the text is listed, so the advocate passes it first', () => {
    const onHideWord = vi.fn(() => null);
    const props = setup({ topConfirm: true, possibleNames: ['Ramesh'], possibleNamesTotal: 1, onHideWord });
    expect(screen.getByRole('heading', { name: 'Possible names in your text' })).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    const only = buttons[0]!;
    const list = screen.getByRole('list', { name: 'Possible names in your text' });
    expect(list.compareDocumentPosition(only) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(only).not.toHaveAttribute('tabindex');
    fireEvent.click(only);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(onHideWord).not.toHaveBeenCalled();
  });

  it('leaves the top button out while possible names from the answers are listed, so the advocate passes it first', () => {
    const onAddName = vi.fn();
    const props = setup({ topConfirm: true, suggestedNotInRegister: ['Ramesh'], onAddName });
    const heading = screen.getByRole('heading', { name: 'Possible names, please check' });
    expect(screen.getByRole('button', { name: 'Add Ramesh to register' })).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    const only = buttons[0]!;
    expect(heading.compareDocumentPosition(only) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(only).not.toHaveAttribute('tabindex');
    // The tick over the suggested names comes first; pressing the foot button before it sends nothing.
    expect((only as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(only);
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(onAddName).not.toHaveBeenCalled();
  });

  it('names no top button when the preview is out of date, so Make the preview again is the way on', () => {
    setup({ topConfirm: true, outOfDate: true });
    expect(screen.getByText(/changed after this preview/)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Make the preview again' })).toBeInTheDocument();
  });

  it('names no top button while a call is running, and says why at the foot', () => {
    const reason = 'The facts are being read out of the order. Wait for that to finish, then send this section.';
    setup({ topConfirm: true, busy: true, busyReason: reason });
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('The facts are being read out of the order');
  });

  it('opens the exact text with one press and it reads as the request body', () => {
    cleanup();
    setup({ topConfirm: true });
    const fold = screen.getByRole('button', { name: 'View exact technical text' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    const before = screen.getByLabelText('Body to be sent');
    expect(before.closest('[hidden]')).not.toBeNull();
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    const shown = screen.getByLabelText('Body to be sent');
    expect(shown.closest('[hidden]')).toBeNull();
    expect(shown.textContent).toBe(BODY);
  });

  it('reads the top button in Hindi with the words of the bottom one', () => {
    cleanup();
    setup({ topConfirm: true }, true);
    expect(screen.getAllByRole('button', { name: 'पुष्टि करके भेजें' })).toHaveLength(1);
    const all = Array.from(document.querySelectorAll('button')).filter((b) => b.textContent?.includes('पुष्टि करके भेजें'));
    expect(all).toHaveLength(2);
    expect(all[0]).not.toHaveAttribute('tabindex');
    expect(all[1]).toHaveAttribute('tabindex', '-1');
    cleanup();
  });
});
