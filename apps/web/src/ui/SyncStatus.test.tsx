// While syncing, the sync button keeps an accessible name containing "Sync" and is disabled.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SyncStatusProps } from '../contract';
import { SyncStatus, formatSyncTime } from './SyncStatus';

const renderStatus = (over: Partial<SyncStatusProps>) => {
  const props: SyncStatusProps = {
    state: 'idle',
    lastSyncedAt: null,
    onSyncNow: vi.fn(),
    onConnect: vi.fn(),
    ...over,
  };
  render(<SyncStatus {...props} />);
  return props;
};

describe('SyncStatus', () => {
  it('offers Connect Google Drive when not connected', async () => {
    const props = renderStatus({ state: 'not_connected' });
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(props.onConnect).toHaveBeenCalledTimes(1);
  });

  it('shows Last synced and a working Sync now button when idle', async () => {
    const props = renderStatus({ state: 'idle', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(props.onSyncNow).toHaveBeenCalledTimes(1);
  });

  it('disables the sync button while syncing', () => {
    renderStatus({ state: 'syncing', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.getByRole('button', { name: /sync/i })).toBeDisabled();
  });

  it('is unchanged without line: no status line', () => {
    renderStatus({ state: 'idle', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps the padding of the card form in global.css (Settings only), not inline on the element', () => {
    const view = render(<SyncStatus state="not_connected" lastSyncedAt={null} onSyncNow={vi.fn()} onConnect={vi.fn()} />);
    const card = view.container.querySelector('.sync-status') as HTMLElement;
    expect(card.style.padding).toBe('');
    view.unmount();
    const idle = render(<SyncStatus state="idle" lastSyncedAt={null} onSyncNow={vi.fn()} onConnect={vi.fn()} />);
    const idleCard = idle.container.querySelector('.sync-status') as HTMLElement;
    expect(idleCard.style.padding).toBe('');
  });
});

describe('SyncStatus with line', () => {
  const renderLine = (over: Partial<SyncStatusProps>) => {
    const props: SyncStatusProps = {
      state: 'idle',
      lastSyncedAt: null,
      onSyncNow: vi.fn(),
      onConnect: vi.fn(),
      ...over,
    };
    render(<SyncStatus {...props} line />);
    return props;
  };

  it('says Saved to Drive with the time when idle, and keeps Sync now as a small button', async () => {
    const props = renderLine({ state: 'idle', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Saved to Drive 12-12-2026 15:30 IST');
    expect(screen.getByText('Saved to Drive 12-12-2026 15:30 IST')).toHaveAttribute(
      'datetime',
      '2026-12-12T10:00:00.000Z',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(props.onSyncNow).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says Saved to Drive without a time when none is known yet', () => {
    renderLine({ state: 'idle', lastSyncedAt: null });
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved to Drive$/);
  });

  it('says Saved on this device, going to Drive while a local change waits', () => {
    const view = render(
      <SyncStatus state="idle" lastSyncedAt="2026-12-12T10:00:00.000Z" onSyncNow={vi.fn()} onConnect={vi.fn()} line pending />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Saved on this device, going to Drive');
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
    view.unmount();
  });

  it('says Saving to Drive while syncing and disables Sync now', () => {
    renderLine({ state: 'syncing', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.getByRole('status')).toHaveTextContent('Saving to Drive');
    expect(screen.getByRole('button', { name: /syncing/i })).toBeDisabled();
  });

  it('says Offline, will sync and disables Sync now', () => {
    renderLine({ state: 'offline', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.getByRole('status')).toHaveTextContent('Offline, will sync');
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeDisabled();
  });

  it('says Saved on this device only with Connect Google Drive when not connected', async () => {
    const props = renderLine({ state: 'not_connected' });
    expect(screen.getByRole('status')).toHaveTextContent('Saved on this device only');
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Connect Google Drive' }));
    expect(props.onConnect).toHaveBeenCalledTimes(1);
  });

  it('says Could not save to Drive with Try again, which calls sync now', async () => {
    const props = renderLine({ state: 'error', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    expect(screen.getByRole('status')).toHaveTextContent('Could not save to Drive');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(props.onSyncNow).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeEnabled();
  });
});

describe('the time of the last save', () => {
  it('is Indian time and turns the day at midnight in India', () => {
    expect(formatSyncTime('2026-12-14T18:29:00.000Z')).toBe('14-12-2026 23:59 IST');
    expect(formatSyncTime('2026-12-14T18:30:00.000Z')).toBe('15-12-2026 00:00 IST');
    expect(formatSyncTime('2026-12-31T23:21:00.000Z')).toBe('01-01-2027 04:51 IST');
  });
});
