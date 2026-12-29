// Admin requests-for-more: a successful Refresh clears an old failed-read message, so the stale error does not stay.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
};
const ERRORS: AdminErrorsResponse = { days: [] };

const makeClient = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

describe('AdminApp: requests for more error after Refresh', () => {
  it('clears a failed list read once a later Refresh reads the list successfully', async () => {
    let good = false;
    const moreRequests = vi.fn(async (): Promise<AdminCall<{ rows: never[] }>> => (
      good ? { ok: true, value: { rows: [] } } : { ok: false, kind: 'refused', status: 500, code: 'internal' }
    ));
    const later: AdminLaterClient = {
      refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
      moreRequests,
    };
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByText('The change did not go through. Try again.')).toBeInTheDocument();
    good = true;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(moreRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => (
      expect(screen.queryByText('The change did not go through. Try again.')).not.toBeInTheDocument()
    ));
  });
});
