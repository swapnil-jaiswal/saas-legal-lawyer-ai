// Refresh answers can arrive out of order, and a change can be sent while a Refresh is still on its way. The newest
// applied overview stays on screen, and a Refresh clears only the kept ids recorded before it was sent. Invented
// values only.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdminPauseResponse } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;

const overviewWith = (usedMicroUsd: number): AdminOverviewResponse => ({
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: usedMicroUsd, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
});

const OVERVIEW = overviewWith(3_000_000);

const ok = <T,>(value: T): Promise<AdminCall<T>> => Promise.resolve({ ok: true as const, value });

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
}

const deferred = <T,>(): Deferred<T> => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

const makeClient = () => {
  const overview = vi.fn<AdminClient['overview']>();
  const pause = vi.fn<AdminClient['pause']>();
  const client: AdminClient = {
    nonce: vi.fn(),
    overview,
    previewBonus: vi.fn(),
    giveBonus: vi.fn(),
    pause,
    allowAdd: vi.fn(),
    allowRemove: vi.fn(),
    audit: vi.fn(() => ok({ rows: [], next: null })),
    signOut: vi.fn(() => Promise.resolve()),
  };
  return { client, overview, pause };
};

const makeLater = (): AdminLaterClient => ({
  refusals: vi.fn(),
  errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
  setOverride: vi.fn(),
  announce: vi.fn(),
});

const clickRefresh = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
};

const confirmPauseDrafting = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Pause drafting' }));
  await userEvent.click(screen.getByRole('button', { name: 'Yes, pause drafting' }));
};

describe('AdminApp Refresh races', () => {
  it('two Refreshes answered out of order: the newer answer stays on screen', async () => {
    const { client, overview } = makeClient();
    const first = deferred<AdminCall<AdminOverviewResponse>>();
    const second = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    // Both presses land before the first Refresh re-renders the button as disabled.
    act(() => {
      clickRefresh();
      clickRefresh();
    });
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(3));

    // The newer (second) Refresh answers first, with $7.00.
    await act(async () => {
      second.resolve({ ok: true as const, value: overviewWith(7_000_000) });
      await second.promise;
    });
    expect(await screen.findByText('$7.00 of $20.00 this month')).toBeInTheDocument();

    // The older (first) Refresh answers later, with $5.00: it must not overwrite the newer answer.
    await act(async () => {
      first.resolve({ ok: true as const, value: overviewWith(5_000_000) });
      await first.promise;
    });
    expect(screen.getByText('$7.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.queryByText('$5.00 of $20.00 this month')).toBeNull();
  });

  it('a kept id recorded after Refresh was sent survives its answer and its Retry repeats the same id', async () => {
    const { client, overview, pause } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    const pauseAnswer = deferred<AdminCall<AdminPauseResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValue(ok(OVERVIEW));
    pause
      .mockReturnValueOnce(pauseAnswer.promise)
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    // The pause is sent while the Refresh is on its way, so its kept id is newer than that Refresh.
    await confirmPauseDrafting();
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(1));

    await act(async () => {
      refresh.resolve({ ok: true as const, value: overviewWith(4_000_000) });
      await refresh.promise;
    });
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();

    await act(async () => {
      pauseAnswer.resolve({ ok: false as const, kind: 'network' as const });
      await pauseAnswer.promise;
    });
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    const firstId = (pause.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    const secondId = (pause.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(secondId).toBe(firstId);
  });

  it('a kept id recorded before Refresh was sent is cleared when that Refresh answers', async () => {
    const { client, overview, pause } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise);
    pause
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }))
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    await confirmPauseDrafting();
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(1));
    const firstId = (pause.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    await act(async () => {
      refresh.resolve({ ok: true as const, value: OVERVIEW });
      await refresh.promise;
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled());

    // The earlier id is gone: a new confirm sends a new request under a fresh id instead of asking for a Refresh.
    await confirmPauseDrafting();
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    const secondId = (pause.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(secondId).not.toBe(firstId);
  });
});
