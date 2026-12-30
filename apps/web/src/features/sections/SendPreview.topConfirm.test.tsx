// From the second section of a draft on, "Confirm and send" stands at the top of the send sheet as well as at the
// bottom, with one handler and one tab stop. While a possible name is listed the top button stays away, so the
// advocate passes the list first. The exact text sent is one press away and reads as the request body.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const REQUEST = {
  task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'grounds',
  matter: { facts: [{ id: 'f1', text: 'The order was made on 3 March 2030.' }] },
};
const BODY = JSON.stringify(REQUEST);

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> = {}, hindi = false) => {
  const props = {
    json: BODY, outOfDate: false, busy: false, busyReason: null, omitted: null,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over,
  };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
};

describe('SendPreview: Confirm and send at the top from the second section on', () => {
  it('keeps one Confirm and send at the bottom the first time in a draft, in the tab order', () => {
    setup();
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
  });

  it('offers it at the top too from the second section on, one handler, one tab stop', () => {
    const props = setup({ topConfirm: true });
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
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

  it('leaves the top button out while a possible name is listed, so the advocate passes the list first', () => {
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

  it('opens the exact text with one press and it reads as the request body', () => {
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
    setup({ topConfirm: true }, true);
    const buttons = screen.getAllByRole('button', { name: 'पुष्टि करके भेजें' });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
    expect(buttons[1]).toHaveAttribute('tabindex', '-1');
    cleanup();
  });
});
