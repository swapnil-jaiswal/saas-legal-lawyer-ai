// Admin requests-for-more: a successful Refresh clears an old failed-read message, so the stale error does not stay.
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
  it('a slow Refresh answer does not erase a newer renewal error', async () => {
    const ASKER = 'advocate@example.com';
    const ROW = { email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' };
    const SPEND = {
      month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
      notSplitMicroUsd: 0, days: [], periods: [],
    };
    let resolveRefresh: (value: AdminCall<{ rows: typeof ROW[] }>) => void = () => undefined;
    const slow = new Promise<AdminCall<{ rows: typeof ROW[] }>>((done) => { resolveRefresh = done; });
    const moreRequests = vi.fn()
      .mockReturnValueOnce(ok({ rows: [ROW] }))
      .mockReturnValueOnce(slow);
    const later: AdminLaterClient = {
      refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
      moreRequests, renewPeriod: vi.fn(() => Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 500, code: 'internal' })),
    } as AdminLaterClient;
    (later as unknown as { spend: unknown }).spend = vi.fn(() => ok(SPEND));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(moreRequests).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through. Try again.');

    await act(async () => {
      resolveRefresh({ ok: true as const, value: { rows: [ROW] } });
      await slow;
    });
    expect(screen.getByRole('alert')).toHaveTextContent('The change did not go through. Try again.');
  });

  it('a failed act on one advocate keeps the list refresh a success on another started', async () => {
    const A = `one${String.fromCharCode(64)}example.com`;
    const B = `two${String.fromCharCode(64)}example.com`;
    const ROW_A = { email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' };
    const ROW_B = { email: B, askedMs: NOW - 30_000, limit: null, note: 'Need more days' };
    const SPEND = {
      month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
      notSplitMicroUsd: 0, days: [], periods: [],
    };
    let resolveRefresh: (value: AdminCall<{ rows: (typeof ROW_A)[] }>) => void = () => undefined;
    const slow = new Promise<AdminCall<{ rows: (typeof ROW_A)[] }>>((done) => { resolveRefresh = done; });
    const moreRequests = vi.fn()
      .mockReturnValueOnce(ok({ rows: [ROW_A, ROW_B] }))
      .mockReturnValueOnce(slow);
    const renewPeriod = vi.fn((req: { email: string }) => req.email === A
      ? Promise.resolve({ ok: true as const, value: { result: 'renewed' as const, before: null, after: null } } as unknown as AdminCall<never>)
      : Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 500, code: 'internal' }));
    const later: AdminLaterClient = {
      refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
      moreRequests, renewPeriod: renewPeriod as unknown as AdminLaterClient['renewPeriod'],
    } as AdminLaterClient;
    (later as unknown as { spend: unknown }).spend = vi.fn(() => ok(SPEND));
    render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);
    expect(await screen.findByRole('heading', { name: 'Requests for more (2)' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: `Renew for ${A}` }));
    let dialog = screen.getByRole('dialog', { name: `Confirm renew for ${A}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(moreRequests).toHaveBeenCalledTimes(2));

    await userEvent.click(screen.getByRole('button', { name: `Renew for ${B}` }));
    dialog = screen.getByRole('dialog', { name: `Confirm renew for ${B}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through. Try again.');

    await act(async () => {
      resolveRefresh({ ok: true as const, value: { rows: [ROW_B] } });
      await slow;
    });
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Renew for ${A}` })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Renew for ${B}` })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('The change did not go through. Try again.');
  });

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
