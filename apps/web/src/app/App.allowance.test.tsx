// The advocate's allowance banner wiring in App: every LimitKind maps to one banner kind, pct 79 shows nothing and
// 80 shows near, a missing or damaged allowance leaves the app as it was, and Request more sends the limit and note
// only to REQUEST_MORE_PATH. A failed request keeps the typed note and offers another try.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App, allowanceStateForStop } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';
import type { AllowanceView, LimitKind } from '@arzi/core/limits';

const AT = '2026-12-22T18:30:00.000Z';
const UNTIL = Date.parse(AT);
const NOTE = 'Please allow two more drafts for the invented review.';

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

const renderWithAllowance = (
  view: AllowanceView | undefined | unknown,
  fetchImpl: typeof fetch = (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch,
) => {
  const me = view === undefined ? meOk : { ...meOk, allowance: view } as unknown as typeof meOk;
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return fetchImpl(input, init);
  });
  render(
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
  return { calls, spy };
};

afterEach(() => {
  window.localStorage.clear();
});

describe('allowanceStateForStop: every LimitKind has one banner kind', () => {
  it.each<[LimitKind, unknown]>([
    ['period_dollars', { kind: 'ended' }],
    ['period_drafts', { kind: 'ended' }],
    ['period_days', { kind: 'ended' }],
    ['paper_dollars', { kind: 'document' }],
    ['hour_dollars', { kind: 'hour', againMs: UNTIL }],
    ['day_dollars', { kind: 'day', againMs: UNTIL }],
    ['day_drafts', { kind: 'dayDrafts', againMs: UNTIL }],
  ])('maps %s', (limit, expected) => {
    expect(allowanceStateForStop({ limit, untilMs: UNTIL })).toEqual(expected);
  });

  it.each<LimitKind>(['hour_dollars', 'day_dollars', 'day_drafts'])(
    'a %s stop with no end is the document banner, which offers Request more',
    (limit) => {
      expect(allowanceStateForStop({ limit, untilMs: null })).toEqual({ kind: 'document' });
    },
  );
});

describe('App allowance banner thresholds', () => {
  it('shows no banner at 79 percent', async () => {
    renderWithAllowance(allowance({ pct: 79 }));
    expect(await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();
    expect(screen.queryByText(/of your drafting allowance/)).toBeNull();
  });

  it('shows the near banner at 80 percent', async () => {
    renderWithAllowance(allowance({ pct: 80 }));
    expect(await screen.findByText('You have used 80% of your drafting allowance.')).toBeInTheDocument();
  });

  it('shows no banner when the allowance field is missing or damaged', async () => {
    renderWithAllowance(undefined);
    expect(await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();
  });

  it('shows no banner for an answer with no stops and share 0', async () => {
    renderWithAllowance(allowance({ stops: [], pct: 0 }));
    expect(await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Drafting allowance' })).toBeNull();
    expect(screen.queryByText(/drafting allowance/)).toBeNull();
  });
});

describe('Request more sends the limit and note to REQUEST_MORE_PATH', () => {
  it('posts { limit, note } there and shows the sent answer', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ state: 'open', askedMs: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;
    const { calls } = renderWithAllowance(
      allowance({ pct: 100, stops: [{ limit: 'day_drafts', untilMs: UNTIL }] }),
      fetchImpl,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Request more' }));
    await userEvent.type(screen.getByLabelText('Note'), NOTE);
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Your request was sent. You will be able to go on once it is approved.')).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://relay.example.com/v1/me/request-more');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ limit: 'day_drafts', note: NOTE });
    expect(window.localStorage.getItem('arzi.requestMore')).toBeNull();
  });

  it('a failed request keeps the typed note and offers another try', async () => {
    let fail = true;
    const fetchImpl = (async () => {
      if (fail) return new Response('{}', { status: 500 });
      return new Response(JSON.stringify({ state: 'open', askedMs: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    const { calls } = renderWithAllowance(allowance({ pct: 100, stops: [{ limit: 'paper_dollars', untilMs: null }] }), fetchImpl);
    await userEvent.click(await screen.findByRole('button', { name: 'Request more' }));
    await userEvent.type(screen.getByLabelText('Note'), NOTE);
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The request could not be sent. Please try again.');
    expect(screen.getByLabelText('Note')).toHaveValue(NOTE);
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled();
    expect(JSON.stringify(calls[0]?.init?.body)).not.toContain('could not be sent');
    expect(Object.values(window.localStorage)).not.toContain(NOTE);
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(await screen.findByText('Your request was sent. You will be able to go on once it is approved.')).toBeInTheDocument();
    expect(calls[1]).toBeDefined();
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({ limit: 'paper_dollars', note: NOTE });
  });
});
