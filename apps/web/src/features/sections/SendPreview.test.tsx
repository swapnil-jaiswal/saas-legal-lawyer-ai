// The preview panel: what goes out, and use by keyboard. It takes the focus when it opens and gives it back to the
// button that opened it, Escape cancels, and an out-of-date preview cannot be confirmed.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SendPreview } from './SendPreview';

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> = {}) => {
  const props = { json: '{"task":"draft_section","maskedText":"[[PARTY_1]] was dismissed."}', outOfDate: false,
    busy: false, onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over };
  const view = render(<SendPreview {...props} />);
  return { ...view, props };
};

describe('SendPreview', () => {
  it('shows the body and sends only when confirmed', () => {
    const p = setup();
    expect(screen.getByRole('region', { name: 'What will be sent' })).toBeTruthy();
    expect(screen.getByLabelText('Body to be sent').textContent).toContain('[[PARTY_1]]');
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

  it('takes the focus when it opens and gives it back when it goes', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Generate';
    document.body.appendChild(opener);
    opener.focus();
    const p = setup();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'What will be sent' }));
    p.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
    cleanup();
  });
});
