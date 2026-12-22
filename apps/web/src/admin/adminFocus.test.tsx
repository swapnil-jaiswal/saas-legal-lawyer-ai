// Admin focus, review rv-a11y H2/M2: each confirm box moves focus into it when it opens, keeps Tab and Shift+Tab
// inside it, closes on Escape, and returns focus to its opener on Cancel (or to a visible control after Confirm),
// never to the page body. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMeter } from '@arzi/core/apiAdmin';
import type { SharedLimitInfo } from '@arzi/core/apiAdminLimits';
import { LimitForm } from './LimitForm';
import { MoreRequests } from './MoreRequests';
import { PauseAll } from './PauseAll';
import { PauseSwitches } from './PauseSwitches';

const paused = { drafting: false, ik: false, dictation: true };

describe('focus in confirm boxes outside the drawer', () => {
  it('PauseSwitches: focus enters, Tab stays inside, Escape cancels and returns to the opener', async () => {
    const onPause = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    const opener = screen.getByRole('button', { name: 'Pause drafting' });
    opener.focus();
    fireEvent.click(opener);
    const box = screen.getByRole('dialog');
    const yes = within(box).getByRole('button', { name: 'Yes, pause drafting' });
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(yes, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPause).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });

  it('PauseSwitches: Cancel returns focus to the opener, and Confirm leaves it on a visible control', async () => {
    const onPause = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseSwitches paused={paused} onPause={onPause} />);
    const opener = screen.getByRole('button', { name: 'Pause drafting' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, pause drafting' }));
    await waitFor(() => expect(onPause).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(opener);
  });

  it('PauseAll: focus enters, Tab stays inside, Escape cancels and returns to the opener', async () => {
    const onPauseAll = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseAll paused={paused} pausedAll={false} onPauseAll={onPauseAll} />);
    const opener = screen.getByRole('button', { name: 'Pause all AI' });
    opener.focus();
    fireEvent.click(opener);
    const box = screen.getByRole('dialog');
    const yes = within(box).getByRole('button', { name: 'Yes, pause all AI' });
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(yes, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPauseAll).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });

  it('PauseAll: Cancel returns focus to the opener, and Confirm leaves it on a visible control', async () => {
    const onPauseAll = vi.fn().mockResolvedValue({ ok: true });
    render(<PauseAll paused={paused} pausedAll={false} onPauseAll={onPauseAll} />);
    const opener = screen.getByRole('button', { name: 'Pause all AI' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    await waitFor(() => expect(onPauseAll).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(opener);
  });

  it('LimitForm: the confirm box keeps Tab inside and Escape cancels back to Change limit', () => {
    const info: SharedLimitInfo = {
      default: 5_000_000, stored: null, min: 0, max: 100_000_000,
      ownerAmount: null, microUsdPerRupee: null, perAccount: null,
    };
    const meter: AdminMeter = { used: 0, ceiling: 5_000_000, limit: info };
    render(<LimitForm name="drafting" meter={meter} onSave={vi.fn(async () => ({ ok: true as const }))} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^New limit in/), { target: { value: '1' } });
    const opener = screen.getByRole('button', { name: 'Change limit' });
    opener.focus();
    fireEvent.click(opener);
    const box = screen.getByRole('dialog');
    const yes = within(box).getByRole('button', { name: 'Change limit' });
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(yes, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(yes, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('MoreRequests: the confirm box keeps Tab inside and Escape cancels back to its opener', async () => {
    const onRenew = vi.fn();
    render(
      <MoreRequests
        rows={[{
          email: 'advocate@example.com', askedMs: Date.UTC(2026, 11, 21, 10, 15), note: '',
          spent: '$0.00', drafts: '0 drafts', named: null, reached: null,
        }]}
        busyEmail={null} error={null} onRenew={onRenew} onDecline={vi.fn()}
      />,
    );
    const opener = screen.getByRole('button', { name: 'Renew for advocate@example.com' });
    await userEvent.click(opener);
    const box = screen.getByRole('dialog');
    const yes = within(box).getByRole('button', { name: 'Yes, renew' });
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(yes, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(yes).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRenew).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });
});
