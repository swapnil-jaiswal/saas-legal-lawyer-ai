// A reading answer that arrives late must not overwrite text that was typed and saved after the request went out.
// The real workspace, the real autosave and the real reading hook, with a deferred fake relay. Invented names only.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderHook, act, waitFor as waitForHook } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMap } from '@arzi/core/masking';
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract';
import { readingsOf, withReadings } from '@arzi/core/drafts';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes';
import { useReading } from './useReading';
import { MatterWorkspace } from './MatterWorkspace';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const parties: Party[] = [{ id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' }];
const OLD = 'The old account.';
const NEW = 'The new and already saved account.';
const PAGE_TEXT = 'The old account was settled and the ledger closed.';
const READING_ANSWER = {
  task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 10, remaining: 10 },
  output: { points: [{ heading: 'facts', text: '[[PARTY_1]] was paid.', para: 1, quote: 'The old account was settled' }] },
};

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: a late reading answer and a saved edit', () => {
  it('keeps the typed and saved field when the reading answer arrives after it', async () => {
    let release: () => void = () => undefined;
    const readingStarted = new Promise<void>((resolve) => {
      release = resolve;
    });
    let readingPosted: () => void = () => undefined;
    const posted = new Promise<void>((resolve) => { readingPosted = resolve; });
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) {
        return new Response(JSON.stringify(meOk), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.endsWith('/v1/reading')) {
        readingPosted();
        await readingStarted;
        return new Response(JSON.stringify(READING_ANSWER), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }), { status: 500 });
    }) as unknown as typeof fetch;

    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition' },
      { ...emptyMatter(), parties, bareFacts: OLD } as unknown as Record<string, unknown>)]);
    let idn = 0;
    render(
      <MatterWorkspace
        draftId="d1"
        store={store}
        deviceId={DEVICE}
        templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com"
        getIdToken={() => 'fake-id-token'}
        accountKey="sub-0001"
        fetchImpl={fetchImpl}
        now={() => NOW}
        newId={() => `id-${++idn}`}
        onRelayCall={() => undefined}
        onClose={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Brief' })).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Summarise a document' }));
    const file = new File([PAGE_TEXT], 'notice.txt', { type: 'text/plain' });
    await userEvent.upload(screen.getByLabelText('Document to read'), file);
    await userEvent.click(await screen.findByRole('button', { name: 'See what will be sent' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    await posted;

    // Type the new facts and let the autosave store them while the reading answer is still held back.
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: NEW } });
    fireEvent.blur(screen.getByLabelText('Bare facts'));
    await waitFor(() => expect(JSON.stringify(rows.get('d1')?.body)).toContain(NEW));

    release();
    await waitFor(() => expect(JSON.stringify(rows.get('d1')?.body)).toContain('"readings"'), { timeout: 3000 });
    const stored = rows.get('d1')?.body as { bareFacts?: string; readings?: ReadingRecord[] };
    expect(stored.bareFacts).toBe(NEW);
    expect(stored.readings).toHaveLength(1);
  }, 15000);

  it('keeps the typed field when a follow-up answer arrives after it, on the latest readings list', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let posted: () => void = () => undefined;
    const postedOnce = new Promise<void>((resolve) => { posted = resolve; });
    const meAnswer = { ...meOk, limits: { ...meOk.limits, pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 } };
    const doc: ReadDocument = {
      name: 'notice.txt', source: 'text',
      pages: [{ ref: { kind: 'para', n: 1 }, status: 'read', text: PAGE_TEXT }],
    };
    const followup = {
      ...READING_ANSWER, task: 'reading_followup',
      output: { points: [{ heading: 'answer', text: '[[PARTY_1]] was paid.', para: 1, quote: 'The old account was settled' }] },
    };
    // The relay answers the summary at once and holds the follow-up until the test releases it.
    let calls = 0;
    const relayFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/me')) return new Response(JSON.stringify(meAnswer), { status: 200 });
      if (url.endsWith('/v1/reading')) {
        calls += 1;
        if (calls === 1) return new Response(JSON.stringify(READING_ANSWER), { status: 200 });
        posted();
        await held;
        return new Response(JSON.stringify(followup), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }), { status: 500 });
    }) as unknown as typeof fetch;

    let idn = 0;
    const uuids = ['0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'];
    const h = renderHook(() => {
      const [body, setBody] = useState<MatterBodyV1>(withReadings(
        { ...emptyMatter(), parties, bareFacts: OLD }, [] as ReadingRecord[]));
      const readings = readingsOf(body);
      const reading = useReading({
        relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relayFetch,
        maskMap: buildMaskMap([NAME_A]), readings,
        onReadings: (change) => setBody((current) => withReadings(current, change(readingsOf(current)))),
        now: () => NOW, newUuid: () => uuids[idn++ % uuids.length] ?? uuids[2] ?? '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f',
      });
      return { reading, body, setField: (text: string) => setBody((current) => ({ ...current, bareFacts: text })) };
    });
    act(() => h.result.current.reading.onToggle());
    await waitForHook(() => expect(h.result.current.reading.maxPages).toBe(40));
    act(() => h.result.current.reading.onRun({ doc, docHidden: [], task: 'summary' }));
    await waitForHook(() => expect(h.result.current.body.readings).toHaveLength(1));
    act(() => h.result.current.reading.onAsk('What was paid?', h.result.current.body.readings?.[0]?.id ?? ''));
    await postedOnce;
    act(() => h.result.current.setField(NEW));
    release();
    await waitForHook(() => expect(h.result.current.body.readings?.[0]?.results).toHaveLength(2));
    expect(h.result.current.body.bareFacts).toBe(NEW);
  });
});
