// An answer that never comes must not leave Indian Kanoon lookups a citation check or a document reading locked. The real workspace
// with a relay that never replies. Invented names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { contextText, sha256Hex } from '@arzi/core/checks';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, meOk, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { LOOKUP_WAIT_MS, STOP_WAITING_AFTER_MS } from './useDrafting';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const PAGE_TEXT = 'The old account was settled and the ledger closed.';
const READING_ANSWER = {
  task: 'reading_summary', requestId: 'req-1', truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 10, remaining: 10 },
  output: { points: [{ heading: 'facts', text: 'A late invented point.', para: 1, quote: 'The old account was settled' }] },
};

// Every request but /v1/me is held for good; `release` answers them late, whatever was aborted meanwhile.
const held: { url: string; signal: AbortSignal | null | undefined; release(body: unknown): void }[] = [];
const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.endsWith('/v1/me')) return new Response(JSON.stringify(meOk), { status: 200 });
  return new Promise<Response>((resolve) => {
    held.push({ url, signal: init?.signal, release: (body) => resolve(new Response(JSON.stringify(body), { status: 200 })) });
  });
}) as typeof fetch;

const mount = (over: Partial<MatterBodyV1> = {}) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition' },
    { ...emptyMatter(), parties, ...over } as unknown as Record<string, unknown>)]);
  let ids = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={fetchImpl} now={() => NOW} newId={() => `id-${String(++ids)}`} onRelayCall={() => undefined}
    onClose={() => undefined} />);
  return rows;
};
const pass = async (ms: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};
const press = async (element: Element): Promise<void> => {
  await act(async () => { fireEvent.click(element); await vi.advanceTimersByTimeAsync(50); });
};
const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement;
const until = async (check: () => boolean): Promise<void> => {
  for (let at = 0; at < 100 && !check(); at += 1) await pass(20);
  expect(check()).toBe(true);
};

beforeEach(() => { held.length = 0; vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the waits', () => {
  it('are longer than the relay may take: 280 seconds for the model, 30 for a lookup', () => {
    expect(STOP_WAITING_AFTER_MS).toBeGreaterThanOrEqual(280_000 + 30_000);
    expect(LOOKUP_WAIT_MS).toBeGreaterThanOrEqual(30_000 + 30_000);
    expect(LOOKUP_WAIT_MS).toBeLessThan(120_000);
  });
});

describe('a lookup that is never answered', () => {
  const addLink = async (): Promise<void> => {
    mount();
    await until(() => screen.queryByRole('tab', { name: 'Brief' }) !== null);
    await press(screen.getByRole('tab', { name: 'Authorities' }));
    fireEvent.change(screen.getByLabelText('Indian Kanoon link'), { target: { value: 'https://indiankanoon.org/doc/4242/' } });
    await press(button('Add link'));
  };

  it('lets the link be tried again, drops the late answer and says no answer came', async () => {
    await addLink();
    expect(button('Add link').disabled).toBe(true);
    await pass(LOOKUP_WAIT_MS - 1_000);
    expect(button('Add link').disabled).toBe(true);
    await pass(2_000);
    expect(button('Add link').disabled).toBe(false);
    expect(held[0]?.signal?.aborted).toBe(true);
    expect(document.body.textContent).toContain('took too long');
    await act(async () => {
      held[0]?.release({ found: true, meta: { docId: '4242', title: 'Invented Late Judgment', court: 'Invented Court',
        date: '2001-01-01', citations: [] } });
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(document.body.textContent).not.toContain('Invented Late Judgment');
    expect(held).toHaveLength(1);
  }, 20000);

  it('frees the search button', async () => {
    mount();
    await until(() => screen.queryByRole('tab', { name: 'Brief' }) !== null);
    await press(screen.getByRole('tab', { name: 'Authorities' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'boundary wall' } });
    await press(button('Search'));
    expect(button('Search').disabled).toBe(true);
    await pass(LOOKUP_WAIT_MS + 1_000);
    expect(button('Search').disabled).toBe(false);
    expect(held).toHaveLength(1);
  }, 20000);
});

describe('a citation check that is never answered', () => {
  it('frees Check citations', async () => {
    const passage = { id: 'ps1', start: 0, end: 8, sha256: await sha256Hex(contextText('Invented')) };
    mount({
      authorities: [{ authority: { id: 'a1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk',
        citation: '(2001) 1 INV 1', court: 'Invented Court', date: '2001-01-01', fetchedAt: NOW },
        source: 'search', addedAt: NOW, passages: [passage] } as MatterBodyV1['authorities'][number]],
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'g1', text: 'The order is void. {{cite:a1#ps1}}', factIds: [], basis: null }] }] } },
    });
    await until(() => screen.queryByRole('tab', { name: 'Brief' }) !== null);
    await press(screen.getByRole('tab', { name: 'Authorities' }));
    await pass(500);
    if (!button('Check citations').disabled) await press(button('Check citations'));
    expect(held.length).toBeGreaterThan(0);
    expect(button('Check citations').disabled).toBe(true);
    // Each request of the run has its own wait.
    for (let at = 0; at < 12 && button('Check citations').disabled; at += 1) await pass(STOP_WAITING_AFTER_MS + 1_000);
    expect(button('Check citations').disabled).toBe(false);
  }, 30000);
});

describe('a document reading that is never answered', () => {
  const send = async () => {
    const rows = mount();
    await until(() => screen.queryByRole('tab', { name: 'Brief' }) !== null);
    await until(() => screen.queryByRole('button', { name: 'Summarise a document' }) !== null);
    await press(button('Summarise a document'));
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Document to read'),
        { target: { files: [new File([PAGE_TEXT], 'notice.txt', { type: 'text/plain' })] } });
      await vi.advanceTimersByTimeAsync(100);
    });
    await until(() => screen.queryByRole('button', { name: 'See what will be sent' }) !== null);
    await press(button('See what will be sent'));
    await press(button('Confirm and send'));
    await until(() => held.length === 1);
    return rows;
  };

  it('offers Stop waiting after the full wait, frees the panel, and a late answer writes nothing', async () => {
    const rows = await send();
    expect(screen.queryByRole('button', { name: 'Stop waiting' })).toBeNull();
    expect(button('See what will be sent').disabled).toBe(true);
    await pass(STOP_WAITING_AFTER_MS + 1_000);
    await press(button('Stop waiting'));
    expect(button('See what will be sent').disabled).toBe(false);
    expect(held[0]?.signal?.aborted).toBe(true);
    expect(document.body.textContent).toContain('took too long');
    expect(screen.queryByRole('button', { name: 'Stop waiting' })).toBeNull();
    await act(async () => { held[0]?.release(READING_ANSWER); await vi.advanceTimersByTimeAsync(1500); });
    expect(JSON.stringify(rows.get('d1')?.body)).not.toContain('A late invented point.');
    expect(held).toHaveLength(1);
  }, 20000);
});
