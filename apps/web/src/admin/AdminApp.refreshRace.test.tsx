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

  // Review B1 (regression): a newer read that fails must keep the last good numbers on screen and show the usual
  // failure notice, rather than clearing or hiding the failure.
  it('a failed Refresh keeps the last good overview and shows the failure notice', async () => {
    const { client, overview } = makeClient();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
  });

  // Review B1 / scan5-31: a newer failed reload must not count as applied, so an older good Refresh still lands;
  // but the failure notice stays, because the applied answer is older than the newest failed read.
  it('a newer failed reload does not discard an older good Refresh answer, and its notice stays', async () => {
    const { client, overview } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(
      <AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>reload others</button>} />,
    );
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    // The reload after another change fails first: old data stays and the failure notice shows.
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    // The older Refresh then answers $4.00: nothing newer was applied, so it is applied; the notice stays because
    // that answer is older than the failed read.
    await act(async () => {
      refresh.resolve({ ok: true as const, value: overviewWith(4_000_000) });
      await refresh.promise;
    });
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.getByText('Could not reach the relay. Try again.')).toBeInTheDocument();
  });

  // Bug 31 (scan5-31): Refresh in flight; Pause drafting succeeds; its reload fails and shows the notice; the old
  // Refresh answers afterwards. The stale answer must not hide the notice (nor offer Pause drafting as if the
  // change had not happened).
  it('an older Refresh answered after a newer failed reload keeps the failure notice', async () => {
    const { client, overview, pause } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    pause.mockReturnValueOnce(ok({ result: 'applied', before: false, after: true }));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    await confirmPauseDrafting();
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Could not reach the relay. Try again.')).toBeInTheDocument();

    // The Refresh sent before the pause answers with stale numbers: it must not clear the failure notice.
    await act(async () => {
      refresh.resolve({ ok: true as const, value: overviewWith(5_000_000) });
      await refresh.promise;
    });
    expect(screen.getByText('$5.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.getByText('Could not reach the relay. Try again.')).toBeInTheDocument();
  });

  // Bug 31 (scan5-31): an older failed answer arriving while a newer read is still in flight must not clear the
  // loading state or show its error; the newer read alone decides both.
  it('an older failed answer ignored while a newer read is in flight', async () => {
    const { client, overview } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    const reload = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValueOnce(reload.promise);
    render(
      <AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()}
        renderAdvocates={({ reload: reloadAdvocates }) => (
          <button type="button" onClick={reloadAdvocates}>reload others</button>
        )} />,
    );
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(3));

    // The older Refresh fails while the newer reload is in flight: no notice and still loading.
    await act(async () => {
      refresh.resolve({ ok: false as const, kind: 'network' as const });
      await refresh.promise;
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();

    // The newer reload answers: its good answer lands with no notice and loading ends.
    await act(async () => {
      reload.resolve({ ok: true as const, value: overviewWith(4_000_000) });
      await reload.promise;
    });
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
  });

  // Review B2: a Retry sent while a Refresh is on its way re-stamps its kept id, so the Refresh's answer does not
  // drop it; a third send after that Retry is lost still carries the same id.
  it('a Retry sent during a Refresh keeps its safety number on the third send', async () => {
    const { client, overview, pause } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    const retryAnswer = deferred<AdminCall<AdminPauseResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise);
    pause
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }))
      .mockReturnValueOnce(retryAnswer.promise)
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(<AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    await confirmPauseDrafting();
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    const firstId = (pause.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));

    await act(async () => {
      refresh.resolve({ ok: true as const, value: overviewWith(4_000_000) });
      await refresh.promise;
    });
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();

    // The Refresh answered while the Retry was in flight: its id stays kept, so Retry is offered again.
    await act(async () => {
      retryAnswer.resolve({ ok: false as const, kind: 'network' as const });
      await retryAnswer.promise;
    });
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(3));
    const thirdId = (pause.mock.calls[2]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(thirdId).toBe(firstId);
  });

  // Review B3 / Fable B1: a Refresh overtaken by a newer successful reload still owes its clear; the newer answer
  // clears the older kept ids and the failure box.
  it('a Refresh overtaken by a newer successful reload still clears older kept ids and the failure box', async () => {
    const { client, overview, pause } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValueOnce(ok(overviewWith(4_000_000)))
      .mockReturnValue(ok(overviewWith(4_000_000)));
    pause
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }))
      .mockReturnValueOnce(Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(
      <AdminApp client={client} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>reload others</button>} />,
    );
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    await confirmPauseDrafting();
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    const firstId = (pause.mock.calls[0]?.[0] as { idempotencyId: string }).idempotencyId;

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    // A later-sent reload answers first and succeeds: the Refresh's clear is settled by that answer.
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());

    // The Refresh answer arrives later with older numbers and is ignored.
    await act(async () => {
      refresh.resolve({ ok: true as const, value: overviewWith(5_000_000) });
      await refresh.promise;
    });
    expect(screen.getByText('$4.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.queryByText('$5.00 of $20.00 this month')).toBeNull();

    // The id kept before the Refresh is gone: a new confirm sends a fresh id.
    await confirmPauseDrafting();
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    const secondId = (pause.mock.calls[1]?.[0] as { idempotencyId: string }).idempotencyId;
    expect(secondId).not.toBe(firstId);
  });

  // Review Fable B2: a stale 'gone' answer still fails closed, even when a newer answer was applied.
  it('a stale gone answer still fails closed', async () => {
    const { client, overview } = makeClient();
    const refresh = deferred<AdminCall<AdminOverviewResponse>>();
    overview
      .mockReturnValueOnce(ok(OVERVIEW))
      .mockReturnValueOnce(refresh.promise)
      .mockReturnValueOnce(ok(overviewWith(4_000_000)));
    const onSignOut = vi.fn();
    render(
      <AdminApp client={client} now={NOW_FN} onSignOut={onSignOut} laterClient={makeLater()}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>reload others</button>} />,
    );
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();

    clickRefresh();
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    expect(await screen.findByText('$4.00 of $20.00 this month')).toBeInTheDocument();

    await act(async () => {
      refresh.resolve({ ok: false as const, kind: 'gone' as const });
      await refresh.promise;
    });
    await waitFor(() => expect(onSignOut).toHaveBeenCalled());
    expect(await screen.findByText('This page is not available.')).toBeInTheDocument();
  });
});
