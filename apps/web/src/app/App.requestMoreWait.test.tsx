// A Request more that never answers is given up after the wait of the app's other short relay calls: the banner
// offers another try with its existing words, a late answer changes nothing, a second press sends once, and leaving
// the screen aborts the call quietly. Invented words and data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';
import { LOOKUP_WAIT_MS } from './useDrafting';
import type { AllowanceView } from '@arzi/core/limits';

const NOTE = 'Please allow two more drafts for the invented review.';
const FAILED = 'The request could not be sent. Please try again.';
const SENT = 'Your request was sent. You will be able to go on once it is approved.';

const approvals = () =>
  createApprovalStore({
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });

const allowance = (over: Partial<AllowanceView> = {}): AllowanceView => ({
  period: null,
  leftMicroUsd: null,
  stops: [],
  pct: 0,
  ...over,
});

type Held = { init: RequestInit | undefined; answer: (response: Response) => void };

const okBody = () => JSON.stringify({ state: 'open', askedMs: 1 });

/** Renders App with a banner that offers Request more; every request-more call is held until answered. */
const renderHeld = () => {
  const held: Held[] = [];
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/v1/me/request-more')) {
      return new Promise<Response>((answer) => { held.push({ init, answer }); });
    }
    return new Response('{}', { status: 404 });
  });
  const me = { ...meOk, allowance: allowance({ pct: 100, stops: [{ limit: 'paper_dollars', untilMs: null }] }) };
  const view = render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: me })}
      openStore={async () => fakeStore().store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-22'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: spy as unknown as typeof fetch,
      }}
    />,
  );
  return { held, spy, view };
};

const pressSend = async (): Promise<void> => {
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(await screen.findByRole('button', { name: 'Request more' }));
  fireEvent.change(screen.getByLabelText('Note'), { target: { value: NOTE } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  await act(async () => { await Promise.resolve(); });
};

const pass = async (ms: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};

const reply = async (held: Held): Promise<void> => {
  await act(async () => {
    held.answer(new Response(okBody(), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await Promise.resolve();
  });
};

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('Request more: the wait and its answers', () => {
  it('a request that never answers is given up at the wait and the button is free again with the failed words', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { held } = renderHeld();
    await pressSend();
    expect(held).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
    expect(held[0]?.init?.signal?.aborted).toBe(false);

    await pass(LOOKUP_WAIT_MS - 1_000);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();

    await pass(1_000);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(held[0]?.init?.signal?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
    expect(screen.getByLabelText('Note')).toHaveValue(NOTE);
  });

  it('a late answer after the wait does not change the screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { held } = renderHeld();
    await pressSend();
    await pass(LOOKUP_WAIT_MS);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);

    await reply(held[0] as Held);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.queryByText(SENT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  it('a second press after the wait sends one more request only and shows the sent words', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { held, spy } = renderHeld();
    await pressSend();
    await pass(LOOKUP_WAIT_MS);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(held).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await act(async () => { await Promise.resolve(); });
    expect(held).toHaveLength(2);
    expect(JSON.parse(String(held[1]?.init?.body))).toEqual({ limit: 'paper_dollars', note: NOTE });
    await reply(held[1] as Held);
    expect(await screen.findByText(SENT)).toBeInTheDocument();
    expect(held).toHaveLength(2);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('leaving the screen aborts the request quietly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { held, view } = renderHeld();
    await pressSend();
    expect(held).toHaveLength(1);
    expect(held[0]?.init?.signal?.aborted).toBe(false);
    view.unmount();
    expect(held[0]?.init?.signal?.aborted).toBe(true);
    // The answer that arrives afterwards is dropped without a word.
    await reply(held[0] as Held);
    expect(held).toHaveLength(1);
  });
});
