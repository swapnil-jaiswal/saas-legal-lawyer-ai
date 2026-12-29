// A Request more from a stopped reading that never answers is given up after the wait of the app's other short relay
// calls: the reading offers another try with its existing words, a late answer changes nothing, a second press sends
// once, and leaving the screen aborts the call quietly. Invented words and data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { ReadingRecord } from '@arzi/core/reading/contract';
import { withReadings } from '@arzi/core/drafts';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes';
import { LOOKUP_WAIT_MS } from './useDrafting';
import { MatterWorkspace } from './MatterWorkspace';

const NOTE = 'Please allow more reading for the invented review.';
const FAILED = 'The request could not be sent. Please try again.';
const SENT = 'Your request was sent on 2 January 2026.';
const ASKED_MS = Date.UTC(2026, 0, 2, 3, 4, 0);

const stoppedReading: ReadingRecord = {
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
  name: 'notice.txt',
  createdAt: NOW,
  docHidden: [],
  results: [{
    task: 'summary', question: null, points: [], notFound: [], unread: [], lookedAt: null,
    stopped: { limit: 'day_dollars', untilMs: null, partsDone: 1, of: 2 },
  }],
  followUps: { used: 0, limit: 15 },
};

type Held = { init: RequestInit | undefined; answer: (response: Response) => void };

/** Renders the real workspace with a stopped stored reading; every request-more call is held until answered. */
const renderHeld = () => {
  const held: Held[] = [];
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/me')) return new Response(JSON.stringify(meOk), { status: 200 });
    if (url.endsWith('/v1/me/request-more')) {
      return new Promise<Response>((answer) => { held.push({ init, answer }); });
    }
    return new Response('{}', { status: 404 });
  });
  const body = withReadings({ ...emptyMatter() } as MatterBodyV1, [stoppedReading]);
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body as unknown as Record<string, unknown>)]);
  let idn = 0;
  const view = render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={spy as unknown as typeof fetch}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );
  return { held, spy, view };
};

const pressSend = async (): Promise<void> => {
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(await screen.findByRole('button', { name: 'Request more' }));
  fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: NOTE } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  await act(async () => { await Promise.resolve(); });
};

const pass = async (ms: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};

const reply = async (held: Held): Promise<void> => {
  await act(async () => {
    held.answer(new Response(JSON.stringify({ state: 'open', askedMs: ASKED_MS }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }));
    await Promise.resolve();
  });
};

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  window.localStorage.clear();
});

describe('Request more from a stopped reading: the wait and its answers', () => {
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
    expect(screen.getByLabelText('Note (optional)')).toHaveValue(NOTE);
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
    expect(JSON.parse(String(held[1]?.init?.body))).toEqual({ limit: 'day_dollars', note: NOTE });
    await reply(held[1] as Held);
    expect(await screen.findByText(SENT)).toBeInTheDocument();
    expect(held).toHaveLength(2);
    const asked = spy.mock.calls.filter(([input]) => String(input).endsWith('/v1/me/request-more'));
    expect(asked).toHaveLength(2);
  });

  it('leaving the screen aborts the request quietly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { held, view } = renderHeld();
    await pressSend();
    expect(held).toHaveLength(1);
    expect(held[0]?.init?.signal?.aborted).toBe(false);
    view.unmount();
    await waitFor(() => expect(held[0]?.init?.signal?.aborted).toBe(true));
    // The answer that arrives afterwards is dropped without a word.
    await reply(held[0] as Held);
    expect(held).toHaveLength(1);
  });
});
