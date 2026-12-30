// The life of a limit stop shown by the allowance banner: it goes away when its time passes, when a later section
// of the same visit is drafted or revised successfully, when another draft is opened, and when a newer /v1/me
// answer asked for after the stop lists no stop of that kind. A sent Request more goes back to none when its stop
// changes, sending is left running, and a stop of one account never shows for another.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { MeResponse } from '@arzi/core/api';
import type { AllowanceView } from '@arzi/core/limits';
import type { RelayClient, RelayResult } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import {
  DEVICE, NOW, fakeAuth, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB,
} from './appFakes';
import { publishLimitStop, publishSectionSuccess } from './useDrafting';

const startOf = '2026-12-12T10:00:00.000Z';
const START = Date.parse(startOf);
const NOTE = 'Please allow one more section for the invented draft.';
const SENT = 'Your request was sent. You will be able to go on once it is approved.';
const HOUR_STOP = /You have reached the limit for one hour/;
const DAY_STOP = /You have reached today's limit/;
const DOCUMENT_STOP = /This document has reached its safety limit/;

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const allowance = (over: Partial<AllowanceView> = {}): AllowanceView => ({
  period: null,
  leftMicroUsd: null,
  stops: [],
  pct: 0,
  ...over,
});

const ok = (data: MeResponse): RelayResult<MeResponse> => ({ ok: true, data });

const relayWith = (me: RelayClient['me']): RelayClient => ({
  health: vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } })),
  me,
});

type RenderOptions = {
  auth?: ReturnType<typeof fakeAuth>;
  relay?: RelayClient;
  store?: ReturnType<typeof fakeStore>;
  now?: () => string;
  fetchImpl?: typeof fetch;
};

const renderWith = (o: RenderOptions = {}) => {
  const auth = o.auth ?? fakeAuth(sessionA);
  const store = o.store ?? fakeStore();
  const relay = o.relay ?? relayWith(vi.fn(async () => ok(meOk)));
  const fetchImpl = o.fetchImpl ?? (async () =>
    new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })) as unknown as typeof fetch;
  render(
    <App
      auth={auth.auth}
      relay={relay}
      openStore={async () => store.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={o.now ?? (() => NOW)}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl,
      }}
    />,
  );
  return { auth, store, relay };
};

const flush = async (turns = 6): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < turns; i += 1) await Promise.resolve();
  });
};

const dynamicNow = (): string => new Date(Date.now()).toISOString();
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TIMEOUT = 2_147_483_647;

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  scrollTo.mockRestore();
  localStorage.clear();
});

describe('a stop goes away when its time has passed', () => {
  it('stays just before untilMs and goes exactly at untilMs', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(START);
    const until = START + 60_000;
    renderWith({
      relay: relayWith(vi.fn(async () => ok({
        ...meOk,
        allowance: allowance({ stops: [{ limit: 'day_drafts', untilMs: until }] }),
      }))),
      now: dynamicNow,
    });
    await flush();
    expect(screen.getByText(DAY_STOP)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(screen.getByText(DAY_STOP)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText(DAY_STOP)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();
  });

  it('schedules a stop further away than setTimeout allows in steps', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(START);
    const until = START + 40 * DAY_MS;
    renderWith({ now: dynamicNow });
    await flush();
    expect(screen.getByRole('navigation', { name: /^(Main|मुख्य)$/ })).toBeInTheDocument();

    act(() => {
      publishLimitStop({ limit: 'hour_dollars', untilMs: until });
    });
    expect(screen.getByText(HOUR_STOP)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(MAX_TIMEOUT);
    });
    expect(screen.getByText(HOUR_STOP)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(until - (START + MAX_TIMEOUT));
    });
    expect(screen.queryByText(HOUR_STOP)).toBeNull();
  });

  it('takes its timer down with the screen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(START);
    const until = START + 60_000;
    const setSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    renderWith({
      relay: relayWith(vi.fn(async () => ok({
        ...meOk,
        allowance: allowance({ stops: [{ limit: 'day_drafts', untilMs: until }] }),
      }))),
      now: dynamicNow,
    });
    await flush();
    const at = setSpy.mock.calls.findIndex((call) => call[1] === 60_000);
    expect(at).toBeGreaterThanOrEqual(0);
    const id = setSpy.mock.results[at]?.value;
    const view = screen.getByRole('region', { name: 'Drafting allowance' });
    expect(view).toBeInTheDocument();

    cleanup();
    expect(clearSpy).toHaveBeenCalledWith(id);
  });
});

describe('a stop goes away on a later successful section of the same visit', () => {
  const openDraft = async (title: string): Promise<void> => {
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await userEvent.click(await screen.findByRole('button', { name: title }));
  };

  it('clears only on a success of the open draft, and when another draft is opened', async () => {
    const store = fakeStore([
      record({ id: 'd1', title: 'Invented bail plea' }),
      record({ id: 'd2', title: 'Invented second plea', updatedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    renderWith({ store });
    await openDraft('Invented bail plea');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Invented bail plea' })).toBeInTheDocument());

    act(() => {
      publishLimitStop({ limit: 'paper_dollars', untilMs: null });
    });
    expect(await screen.findByText(DOCUMENT_STOP)).toBeInTheDocument();

    // A success of another draft is not this visit and leaves the stop alone.
    act(() => {
      publishSectionSuccess('d2');
    });
    expect(screen.getByText(DOCUMENT_STOP)).toBeInTheDocument();

    act(() => {
      publishSectionSuccess('d1');
    });
    await waitFor(() => expect(screen.queryByText(DOCUMENT_STOP)).toBeNull());

    act(() => {
      publishLimitStop({ limit: 'paper_dollars', untilMs: null });
    });
    expect(await screen.findByText(DOCUMENT_STOP)).toBeInTheDocument();

    await openDraft('Invented second plea');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Invented second plea' })).toBeInTheDocument());
    expect(screen.queryByText(DOCUMENT_STOP)).toBeNull();
  });
});

describe('a newer /v1/me answer clears a stop only when it was asked for after the stop', () => {
  it('an older answer arriving late keeps the stop, a newer one listing no stop of that kind removes it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const start = Date.parse('2026-12-12T23:59:30.000Z');
    vi.setSystemTime(start);
    const first = deferred<RelayResult<MeResponse>>();
    const second = deferred<RelayResult<MeResponse>>();
    const me = vi.fn<RelayClient['me']>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockImplementation(async () => ok(meOk));
    renderWith({ relay: relayWith(me), now: dynamicNow });
    await flush();
    expect(me).toHaveBeenCalledTimes(1);

    act(() => {
      publishLimitStop({ limit: 'hour_dollars', untilMs: start + 3_600_000 });
    });
    await act(async () => {
      first.resolve(ok({ ...meOk, allowance: allowance({ stops: [] }) }));
      await Promise.resolve();
    });
    await flush();
    expect(screen.getByText(HOUR_STOP)).toBeInTheDocument();

    // The UTC day change asks /v1/me again, after the stop arrived.
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    await flush();
    expect(me).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.resolve(ok({ ...meOk, allowance: allowance({ stops: [] }) }));
      await Promise.resolve();
    });
    await flush();
    expect(screen.queryByText(HOUR_STOP)).toBeNull();
  });

  it('keeps a stop when the newer answer still lists a stop of that kind', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const start = Date.parse('2026-12-12T23:59:30.000Z');
    vi.setSystemTime(start);
    const second = deferred<RelayResult<MeResponse>>();
    const me = vi.fn<RelayClient['me']>()
      .mockImplementationOnce(async () => ok({ ...meOk, allowance: allowance({ stops: [] }) }))
      .mockReturnValueOnce(second.promise);
    renderWith({ relay: relayWith(me), now: dynamicNow });
    await flush();
    act(() => {
      publishLimitStop({ limit: 'hour_dollars', untilMs: start + 3_600_000 });
    });
    expect(screen.getByText(HOUR_STOP)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    await flush();
    await act(async () => {
      second.resolve(ok({
        ...meOk,
        allowance: allowance({ stops: [{ limit: 'hour_dollars', untilMs: start + 3_600_000 }] }),
      }));
      await Promise.resolve();
    });
    await flush();
    expect(screen.getByText(HOUR_STOP)).toBeInTheDocument();
  });

  it('never clears a paper_dollars stop from /v1/me, because that answer does not list it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const start = Date.parse('2026-12-12T23:59:30.000Z');
    vi.setSystemTime(start);
    const second = deferred<RelayResult<MeResponse>>();
    const me = vi.fn<RelayClient['me']>()
      .mockImplementationOnce(async () => ok({ ...meOk, allowance: allowance({ stops: [] }) }))
      .mockReturnValueOnce(second.promise);
    renderWith({ relay: relayWith(me), now: dynamicNow });
    await flush();
    act(() => {
      publishLimitStop({ limit: 'paper_dollars', untilMs: null });
    });
    expect(screen.getByText(DOCUMENT_STOP)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    await flush();
    await act(async () => {
      second.resolve(ok({ ...meOk, allowance: allowance({ stops: [] }) }));
      await Promise.resolve();
    });
    await flush();
    expect(screen.getByText(DOCUMENT_STOP)).toBeInTheDocument();
  });
});

describe('Request more answer after a stop changes', () => {
  const sendRequest = async (): Promise<void> => {
    fireEvent.click(screen.getByRole('button', { name: 'Request more' }));
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: NOTE } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  };

  it('a sent answer goes back to none when the limit kind changes', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ state: 'open', askedMs: 1 }), { status: 200 })) as unknown as typeof fetch;
    renderWith({ fetchImpl });
    expect(await screen.findByRole('button', { name: 'Dates due' })).toBeInTheDocument();
    act(() => {
      publishLimitStop({ limit: 'day_drafts', untilMs: null });
    });
    expect(await screen.findByRole('button', { name: 'Request more' })).toBeInTheDocument();
    await sendRequest();
    expect(await screen.findByText(SENT)).toBeInTheDocument();

    act(() => {
      publishLimitStop({ limit: 'period_dollars', untilMs: null });
    });
    await waitFor(() => expect(screen.queryByText(SENT)).toBeNull());
    expect(screen.getByRole('button', { name: 'Request more' })).toBeInTheDocument();
  });

  it('a sent answer goes back to none when the stop goes away, so a later stop can be asked about', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(START);
    const until = START + 60_000;
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ state: 'open', askedMs: 1 }), { status: 200 })) as unknown as typeof fetch;
    renderWith({
      relay: relayWith(vi.fn(async () => ok({
        ...meOk,
        allowance: allowance({ stops: [{ limit: 'day_drafts', untilMs: until }] }),
      }))),
      fetchImpl,
      now: dynamicNow,
    });
    await flush();
    expect(screen.getByText(DAY_STOP)).toBeInTheDocument();
    await sendRequest();
    await flush();
    expect(screen.getByText(SENT)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    await flush();
    expect(screen.queryByText(DAY_STOP)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();

    act(() => {
      publishLimitStop({ limit: 'day_drafts', untilMs: null });
    });
    await flush();
    expect(screen.getByRole('button', { name: 'Request more' })).toBeInTheDocument();
    expect(screen.queryByText(SENT)).toBeNull();
  });

  it('leaves a sending request running when the limit kind changes', async () => {
    const response = deferred<Response>();
    const fetchImpl = vi.fn(() => response.promise) as unknown as typeof fetch;
    renderWith({ fetchImpl });
    expect(await screen.findByRole('button', { name: 'Dates due' })).toBeInTheDocument();
    act(() => {
      publishLimitStop({ limit: 'day_drafts', untilMs: null });
    });
    await act(async () => {
      await sendRequest();
    });
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();

    act(() => {
      publishLimitStop({ limit: 'period_dollars', untilMs: null });
    });
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
    expect(screen.queryByText(SENT)).toBeNull();

    await act(async () => {
      response.resolve(new Response(JSON.stringify({ state: 'open', askedMs: 1 }), { status: 200 }));
      await Promise.resolve();
    });
    await flush();
    expect(screen.queryByText(SENT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });
});

describe('a stop of one account never shows for another', () => {
  it('clears the stop and the sent answer on an account switch', async () => {
    const auth = fakeAuth(sessionA);
    const me = vi.fn<RelayClient['me']>()
      .mockImplementationOnce(async () => ok({
        ...meOk,
        allowance: allowance({ stops: [{ limit: 'day_drafts', untilMs: Date.parse('2026-12-12T11:00:00.000Z') }] }),
      }))
      .mockImplementation(async () => ok(meOk));
    renderWith({ auth, relay: relayWith(me) });
    expect(await screen.findByText(DAY_STOP)).toBeInTheDocument();
    act(() => {
      publishLimitStop({ limit: 'paper_dollars', untilMs: null });
    });
    expect(screen.getByText(DOCUMENT_STOP)).toBeInTheDocument();

    act(() => {
      auth.emit(sessionB);
    });
    await waitFor(() => expect(screen.queryByText(DOCUMENT_STOP)).toBeNull());
    await waitFor(() => expect(screen.queryByText(DAY_STOP)).toBeNull());
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();
  });
});
