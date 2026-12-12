// While syncing, the sync button keeps an accessible name containing "Sync" and is disabled.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SyncStatusProps } from '../contract';
import { SyncStatus } from './SyncStatus';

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
});
