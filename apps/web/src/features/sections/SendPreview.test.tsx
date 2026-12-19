// The preview panel: what goes out, and use by keyboard. It takes the focus when it opens and gives it back to the
// button that opened it, Escape cancels, and an out-of-date preview cannot be confirmed.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SendPreview } from './SendPreview';

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> = {}) => {
  const props = { json: '{"task":"draft_section","maskedText":"[[PARTY_1]] was dismissed."}', outOfDate: false,
    busy: false, busyReason: null, omitted: null, onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over };
  const view = render(<SendPreview {...props} />);
  return { ...view, props };
};

describe('SendPreview', () => {
  it('shows the body and sends only when confirmed', () => {
    const p = setup();
    expect(screen.getByRole('region', { name: 'What will be sent' })).toBeTruthy();
    // Decision 6.10: the exact body sits behind a fold, opened on a press, and then reads byte for byte as sent.
    const toggle = screen.getByRole('button', { name: 'View exact technical text' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Body to be sent').textContent).toBe(p.props.json);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    expect(p.props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('Cancel sends nothing', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(p.props.onCancel).toHaveBeenCalledTimes(1);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
  });

  it('Escape cancels', () => {
    const p = setup();
    fireEvent.keyDown(screen.getByRole('region', { name: 'What will be sent' }), { key: 'Escape' });
    expect(p.props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('an out-of-date preview cannot be confirmed and offers to be made again', () => {
    const p = setup({ outOfDate: true });
    expect(screen.getByText(/changed after this preview/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Make the preview again' }));
    expect(p.props.onRefresh).toHaveBeenCalledTimes(1);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
  });

  it('says why it cannot be sent while the facts are being read, and keeps the button disabled', () => {
    const p = setup({ busy: true,
      busyReason: 'The facts are being read out of the order. Wait for that to finish, then send this section.' });
    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('The facts are being read out of the order');
    fireEvent.click(confirm);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
  });

  it('keeps Cancel usable while an extraction runs, and only Confirm is disabled', () => {
    const p = setup({ busy: true,
      busyReason: 'The facts are being read out of the order. Wait for that to finish, then send this section.' });
    const cancel = screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement;
    expect(cancel.disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cancel);
    expect(p.props.onCancel).toHaveBeenCalledTimes(1);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
  });

  it('Escape still cancels while an extraction runs', () => {
    const p = setup({ busy: true, busyReason: 'The facts are being read out of the order.' });
    fireEvent.keyDown(screen.getByRole('region', { name: 'What will be sent' }), { key: 'Escape' });
    expect(p.props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('offers to make an out-of-date preview again while a call runs, and sends nothing', () => {
    const p = setup({ outOfDate: true, busy: true, busyReason: 'The facts are being read out of the order.' });
    const again = screen.getByRole('button', { name: 'Make the preview again' }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
    fireEvent.click(again);
    expect(p.props.onRefresh).toHaveBeenCalledTimes(1);
    expect(p.props.onConfirm).not.toHaveBeenCalled();
  });

  it('says which marked passages the body leaves out, one sentence per reason and in the same words as before', () => {
    setup({ omitted: [{ kind: 'changed', count: 1 }] });
    expect(screen.getByRole('status').textContent)
      .toBe('1 marked passage is not included because its text changed after it was marked.');
    cleanup();
    setup({ omitted: [{ kind: 'changed', count: 1 }, { kind: 'unread', count: 2 }] });
    expect(screen.getByRole('status').textContent)
      .toBe('1 marked passage is not included because its text changed after it was marked. '
        + '2 marked passages are not included because it has not been read in this session. Open the Authorities stage to read it.');
  });

  it('takes the focus when it opens and gives it back when it goes', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const p = setup();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'What will be sent' }));
    p.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
    cleanup();
  });

  it('says when a part of a name is still in the body and hides it on a press', () => {
    const onHidePart = vi.fn();
    setup({
      json: '{"task":"draft_section","maskedText":"[[PARTY_1]] replied; Tandakar signed."}',
      visibleParts: [{ partyId: 'pb', word: 'Tandakar' }],
      parties: [{ id: 'pb', name: 'Mirel Tandakar', aliases: [] }],
      onHidePart,
    });
    expect(screen.getByText(/Part of a party's name is still visible: Tandakar\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    expect(onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
  });

  it('draws no notice when the body holds no part of a name', () => {
    setup();
    expect(screen.queryByRole('button', { name: /^Hide / })).toBeNull();
  });

  // Version 1.5: one clear next step. Sending is the panel's next step; Cancel and Make the preview again stay plain.
  it('marks Confirm and send as the one next step, and leaves Cancel and the refresh plain', () => {
    setup();
    expect((screen.getByRole('button', { name: 'Confirm and send' }) as HTMLElement).className).toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLElement).className).not.toContain('btn-primary');
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('btn-primary'))).toHaveLength(1);
    cleanup();
    setup({ outOfDate: true });
    expect((screen.getByRole('button', { name: 'Make the preview again' }) as HTMLElement).className)
      .not.toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Confirm and send' }) as HTMLElement).className).toContain('btn-primary');
  });

  it('warns about the end of a hidden landline when the real map is handed in', () => {
    const maskMap = { entries: [{ original: '05222345678', token: '[[PARTY_2]]', hidden: true as const }] };
    const body = JSON.stringify({ task: 'draft_section', maskedText: 'The line was 345678.' });
    setup({ json: body, maskMap });
    expect(screen.getByRole('list', { name: 'Warnings' }).textContent)
      .toContain('Phone number: It is not masked.');
    expect(screen.getByRole('list', { name: 'Warnings' }).textContent).not.toContain('345678');
  });
});
