// An answer that never comes (the laptop slept, a dead connection) must not hold the section locked: well after the
// relay's own time limit a "Stop waiting" button frees it, and the answer is dropped as when the draft is left.
// Invented data only; the model is a held reply that pays no heed to the abort, so a late answer can be tried.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { UI_LANG_STORAGE_KEY } from '../contractNext';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { STOP_WAITING_AFTER_MS } from './useDrafting';

const ANSWER = 'A new ground from the model.';
const QUESTION = 'A section is still being drafted. If you leave this draft, the answer is lost.';
const LEAVE = 'Leave and lose the answer';

const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: 'the employer' },
];
const body: MatterBodyV1 = { ...emptyMatter(), parties,
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }] };

let release: () => void = () => undefined;
let calls = 0;
let aborted = false;
const model = (async (_url: unknown, init?: RequestInit) => {
  if (typeof init?.body !== 'string') return new Response('{}', { status: 404 });
  const req = JSON.parse(init.body) as { requestId: string; task: string };
  calls += 1;
  init.signal?.addEventListener('abort', () => { aborted = true; });
  await new Promise<void>((resolve) => { release = resolve; });
  return new Response(JSON.stringify({ task: req.task, requestId: req.requestId, truncated: false,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 },
    output: req.task === 'extract'
      ? { facts: [{ text: ANSWER, quote: 'The notice was served.' }], chronology: [], questions: [] }
      : { paragraphs: [{ id: 'm1', text: ANSWER, factIds: ['f1'] }], questions: [] } }), { status: 200 });
}) as unknown as typeof fetch;

const wait = async (ms = 30): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};
const press = async (element: Element): Promise<void> => {
  await act(async () => { fireEvent.click(element); await new Promise((r) => setTimeout(r, 30)); });
};
const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
const goTo = async (label: string): Promise<void> => {
  const nav = screen.getByRole('navigation', { name: 'Main' });
  await press(within(nav).getByRole('button', { name: label }));
};
const unloadAsks = (): boolean => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

const startDrafting = async (first: MatterBodyV1 = body, secondFirst = false, instruction: string | null = null) => {
  const kept = new Map<string, string>();
  const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, first),
    record({ id: 'd2', title: 'Invented second draft' }, emptyMatter())]);
  render(<App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })}
    openStore={async () => fake.store} deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync}
    clientId="test-client-id" today={() => '2026-12-12'} now={() => NOW} newId={(() => { let n = 0; return () => `new-${String(++n)}`; })()}
    approval={createApprovalStore({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); },
      removeItem: (key) => { kept.delete(key); } })}
    workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com',
      getIdToken: () => sessionA.idToken, fetchImpl: model }} />);
  await wait();
  await goTo('Drafts');
  if (secondFirst) {
    await press(button('Invented second draft'));
    await goTo('Drafts');
  }
  await press(button('Invented first draft'));
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(button('Edit sections'));
  const grounds = within(screen.getByRole('region', { name: 'Grounds' }));
  if (instruction === null) await press(grounds.getByRole('button', { name: /^Draft this section / }));
  else {
    fireEvent.change(grounds.getByRole('textbox'), { target: { value: instruction } });
    await press(grounds.getByRole('button', { name: translate('en', 'polish_paper.redraft') }));
  }
  const ahead = screen.queryByRole('button', { name: 'Go ahead' });
  if (ahead !== null) await press(ahead);
  // The send sheet carries a second Confirm and send at the top when the section has earlier ones; the first one is pressed.
  await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
  return fake;
};
const answer = async (): Promise<void> => {
  await act(async () => { release(); await new Promise((r) => setTimeout(r, 1300)); });
};
const texts = (rows: ReturnType<typeof fakeStore>['rows'], id: string): string =>
  JSON.stringify((rows.get(id)?.body as MatterBodyV1).sections);

beforeEach(() => {
  aborted = false;
  calls = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });

const STOP = 'Stop waiting';
const stops = (): HTMLElement[] => screen.queryAllByRole('button', { name: STOP });
const pass = async (ms: number): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};
const grounds = () => within(screen.getByRole('region', { name: 'Grounds' }));
const line = (): HTMLElement => screen.getByRole('status', { name: 'Result of the last request' });
const OLD = 'The old invented ground.';
const WITH_GROUNDS: MatterBodyV1 = { ...body, sections: { grounds: {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: OLD, factIds: ['f1'], basis: 'records' }] }] } } };

describe('Stop waiting for a section whose answer never comes', () => {
  it('is not offered while a slow good answer could still come', async () => {
    const { rows } = await startDrafting();
    expect(stops()).toHaveLength(0);
    await pass(STOP_WAITING_AFTER_MS - 10_000);
    expect(stops()).toHaveLength(0);
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
    await pass(60_000);
    expect(stops()).toHaveLength(0);
  }, 20_000);

  it('is offered later, beside both waiting notices', async () => {
    await startDrafting();
    await pass(STOP_WAITING_AFTER_MS);
    expect(stops()).toHaveLength(2);
    expect(grounds().getByRole('button', { name: STOP })).toBeTruthy();
    expect(line().textContent).toContain(STOP);
    expect(aborted).toBe(false);
  }, 20_000);

  it('is offered soon after the laptop wakes, however little the timers ran', async () => {
    await startDrafting();
    vi.setSystemTime(Date.now() + 30 * 60_000);
    await pass(2_000);
    expect(stops().length).toBeGreaterThan(0);
  }, 20_000);

  it('frees the section, keeps the old text and the instruction, and says the count is not known', async () => {
    const { rows } = await startDrafting(WITH_GROUNDS, false, 'Shorter, please.');
    const before = texts(rows, 'd1');
    await pass(STOP_WAITING_AFTER_MS);
    await press(grounds().getByRole('button', { name: STOP }));
    expect(aborted).toBe(true);
    expect(stops()).toHaveLength(0);
    expect(line().textContent).toBe('');
    expect(screen.queryByText(/Drafting now/)).toBeNull();
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain(translate('en', 'relay_fault.model.counted.unknown'));
    expect(notice.textContent).toContain(translate('en', 'relay_fault.shared.timeout.happened'));
    expect(document.activeElement?.contains(notice)).toBe(true);
    expect((grounds().getByRole('textbox') as HTMLTextAreaElement).value).toBe('Shorter, please.');
    expect((grounds().getByRole('button', { name: /^Draft this section / }) as HTMLButtonElement).disabled).toBe(false);
    await answer();
    expect(texts(rows, 'd1')).toBe(before);
    expect(screen.getByRole('alert').textContent).toContain(translate('en', 'relay_fault.model.counted.unknown'));
    await goTo('Drafts');
    await press(button('Invented second draft'));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
  }, 20_000);

  it('lets the section be drafted again; the first answer arriving late touches neither call', async () => {
    const { rows } = await startDrafting();
    const late = release;
    expect(unloadAsks()).toBe(true);
    await pass(STOP_WAITING_AFTER_MS);
    await press(stops()[0]!);
    expect(unloadAsks()).toBe(false);
    await press(button('Try again'));
    // The send sheet carries a second Confirm and send at the top when the section has earlier ones; the first one is pressed.
  await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(calls).toBe(2);
    const second = release;
    await act(async () => { late(); await vi.advanceTimersByTimeAsync(1_500); });
    expect(texts(rows, 'd1')).not.toContain(ANSWER);
    expect(screen.getByText(/Drafting now/)).toBeTruthy();
    expect(stops()).toHaveLength(0);
    release = second;
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
    expect(screen.queryByText(/Drafting now/)).toBeNull();
  }, 20_000);

  it('still asks before the draft is left while waiting, and Stop waiting closes that question', async () => {
    await startDrafting();
    await pass(STOP_WAITING_AFTER_MS);
    await goTo('Drafts');
    await press(button('Invented second draft'));
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    expect(aborted).toBe(false);
    await press(button('Stay here'));
    await goTo('Drafts');
    await press(button('Invented second draft'));
    await press(button(LEAVE));
    expect(aborted).toBe(true);
  }, 20_000);

  it('is said in Hindi', async () => {
    await startDrafting();
    await act(async () => {
      localStorage.setItem(UI_LANG_STORAGE_KEY, 'hi');
      window.dispatchEvent(new StorageEvent('storage', { key: UI_LANG_STORAGE_KEY }));
    });
    await pass(STOP_WAITING_AFTER_MS);
    const hindi = screen.getAllByRole('button', { name: translate('hi', 'sections.stop_waiting') });
    expect(hindi).toHaveLength(2);
    await press(hindi[0]!);
    expect(screen.getByRole('alert').textContent).toContain(translate('hi', 'relay_fault.model.counted.unknown'));
  }, 20_000);
});

describe('Stop waiting while the facts are read out of the order', () => {
  const READ: MatterBodyV1 = { ...body, bareFacts: 'The notice was served.' };
  const stored = (rows: ReturnType<typeof fakeStore>['rows']): string => JSON.stringify(rows.get('d1')?.body);
  const read = async () => {
    const fake = fakeStore([record({ id: 'd1', title: 'Invented first draft' }, READ),
      record({ id: 'd2', title: 'Invented second draft' }, emptyMatter())]);
    render(<App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store} deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync}
      clientId="test-client-id" today={() => '2026-12-12'} now={() => NOW} newId={(() => { let n = 0; return () => `new-${n += 1}`; })()}
      approval={createApprovalStore(localStorage)}
      workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken, fetchImpl: model }} />);
    await wait();
    await goTo('Drafts');
    await press(button('Invented first draft'));
    await press(button('Check what will be sent'));
    // The send sheet carries a second Confirm and send at the top when the section has earlier ones; the first one is pressed.
  await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(calls).toBe(1);
    return fake;
  };

  it('is offered only late, frees the reading, says the count is not known, and a late answer writes nothing', async () => {
    const { rows } = await read();
    const late = release;
    await pass(STOP_WAITING_AFTER_MS - 10_000);
    expect(stops()).toHaveLength(0);
    await pass(10_000);
    expect(stops()).toHaveLength(1);
    expect(aborted).toBe(false);
    await press(stops()[0]!);
    expect(aborted).toBe(true);
    expect(stops()).toHaveLength(0);
    const notice = screen.getByRole('alert');
    expect(notice.textContent).toContain(translate('en', 'relay_fault.model.counted.unknown'));
    expect(notice.textContent).toContain(translate('en', 'relay_fault.shared.timeout.happened'));
    expect(document.activeElement?.contains(notice)).toBe(true);
    expect((button('Check what will be sent') as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { late(); await vi.advanceTimersByTimeAsync(1_500); });
    expect(stored(rows)).not.toContain(ANSWER);
  }, 20_000);

  it('the reading can be asked again, and the first answer arriving late touches neither call', async () => {
    const { rows } = await read();
    const late = release;
    await pass(STOP_WAITING_AFTER_MS);
    await press(stops()[0]!);
    await press(button('Try again'));
    // The send sheet carries a second Confirm and send at the top when the section has earlier ones; the first one is pressed.
  await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(calls).toBe(2);
    const second = release;
    await act(async () => { late(); await vi.advanceTimersByTimeAsync(1_500); });
    expect(stored(rows)).not.toContain(ANSWER);
    expect(stops()).toHaveLength(0);
    expect((button('Check what will be sent') as HTMLButtonElement).disabled).toBe(true);
    release = second;
    await answer();
    expect(stored(rows)).toContain(ANSWER);
  }, 20_000);
});
