// U11-FRAME: the sync status in Hindi, in every state it can be in. The buttons are found by their Hindi names and
// call the same callbacks, and the sync time stays a time.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { SyncStatusProps } from '../contract';
import { UiLangProvider } from '../i18n/language';
import { englishLeft, renderHindi } from '../i18n/testing';
import { SyncStatus } from './SyncStatus';

const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);

// A product name, kept as it is in both languages, and a time, which is a time.
const BRAND = 'Google Drive';
const data = [BRAND, 'UTC'];

const props = (over: Partial<SyncStatusProps> = {}): SyncStatusProps => ({
  state: 'idle',
  lastSyncedAt: null,
  onSyncNow: vi.fn(),
  onConnect: vi.fn(),
  ...over,
});

describe('SyncStatus in Hindi', () => {
  it('offers to connect in Hindi and calls back the same', async () => {
    const given = props({ state: 'not_connected' });
    const { container } = renderHindi(<SyncStatus {...given} />);
    expect(screen.getByText(hi('frame.sync.not_connected'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: hi('frame.sync.connect') }));
    expect(given.onConnect).toHaveBeenCalledTimes(1);
    expect(given.onSyncNow).not.toHaveBeenCalled();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('says it has never synced in Hindi', () => {
    const { container } = renderHindi(<SyncStatus {...props({ state: 'idle', lastSyncedAt: null })} />);
    expect(screen.getByText(hi('frame.sync.never'))).toBeInTheDocument();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('shows the last sync as a time in Hindi and calls back from the Hindi button', async () => {
    const given = props({ state: 'idle', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    const { container } = renderHindi(<SyncStatus {...given} />);
    expect(screen.getByText(hi('frame.sync.last_synced', { time: '2026-12-12 10:00 UTC' }))).toBeInTheDocument();
    // The value the machine reads stays the same.
    expect(screen.getByText(/2026-12-12 10:00 UTC/)).toHaveAttribute('datetime', '2026-12-12T10:00:00.000Z');
    await userEvent.click(screen.getByRole('button', { name: hi('frame.sync.now') }));
    expect(given.onSyncNow).toHaveBeenCalledTimes(1);
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('says it is syncing in Hindi and disables the button', () => {
    const { container } = renderHindi(
      <SyncStatus {...props({ state: 'syncing', lastSyncedAt: '2026-12-12T10:00:00.000Z' })} />,
    );
    expect(screen.getByRole('button', { name: hi('frame.sync.syncing') })).toBeDisabled();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('says the sync failed in Hindi, as plainly as in English', () => {
    const { container } = renderHindi(
      <SyncStatus {...props({ state: 'error', lastSyncedAt: '2026-12-12T10:00:00.000Z' })} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(hi('frame.sync.failed'));
    // The button still says what it does, and it is still there to press again.
    expect(screen.getByRole('button', { name: hi('frame.sync.now') })).toBeEnabled();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('says it is offline in Hindi and does not offer a sync that cannot run', async () => {
    const given = props({ state: 'offline', lastSyncedAt: '2026-12-12T10:00:00.000Z' });
    const { container } = renderHindi(<SyncStatus {...given} />);
    expect(screen.getByText(hi('frame.sync.offline'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('frame.sync.now') })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: hi('frame.sync.now') }));
    expect(given.onSyncNow).not.toHaveBeenCalled();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('reads the same state in the new language when the language changes', () => {
    const Screen = ({ lang }: { lang: UiLang }) => (
      <UiLangProvider value={lang}>
        <SyncStatus {...props({ state: 'offline', lastSyncedAt: null })} />
      </UiLangProvider>
    );
    const { rerender } = render(<Screen lang="en" />);
    expect(screen.getByText(/^Offline/)).toBeInTheDocument();
    rerender(<Screen lang="hi" />);
    expect(screen.getByText(hi('frame.sync.offline'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('frame.sync.now') })).toBeDisabled();
  });
});
