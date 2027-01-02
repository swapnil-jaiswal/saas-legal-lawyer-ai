// Leaving a draft while a section is being drafted drops the paid answer, so the app asks first: stay (the default),
// or leave and lose the answer. Invented data only; the model is a held reply.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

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
let aborted = false;
const model = (async (_url: unknown, init?: RequestInit) => {
  if (typeof init?.body !== 'string') return new Response('{}', { status: 404 });
  const req = JSON.parse(init.body) as { requestId: string; task: string };
  init.signal?.addEventListener('abort', () => { aborted = true; });
  await new Promise<void>((resolve) => { release = resolve; });
  return new Response(JSON.stringify({ task: req.task, requestId: req.requestId, truncated: false,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 },
    output: { paragraphs: [{ id: 'm1', text: ANSWER, factIds: ['f1'] }], questions: [] } }), { status: 200 });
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

// The body with one drafted section more, whose instruction box can hold an unfinished edit.
const FACTS_TOO: MatterBodyV1 = { ...body, sections: { facts: {
  sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'An invented fact.', factIds: ['f1'], basis: 'records' }] }] } } };

const startDrafting = async (first: MatterBodyV1 = body, secondFirst = false) => {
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
  await press(grounds.getByRole('button', { name: /^Draft this section / }));
  const ahead = screen.queryByRole('button', { name: 'Go ahead' });
  if (ahead !== null) await press(ahead);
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
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe('leaving while a section is being drafted', () => {
  it('asks on Back to the list; Stay here has the focus and the answer then lands', async () => {
    const { rows } = await startDrafting();
    await press(document.querySelector('.draft-header__back')!);
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    expect(document.activeElement).toBe(button('Stay here'));
    await press(button('Stay here'));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(aborted).toBe(false);
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
  }, 20_000);

  it('asks before another draft is opened from the list; leaving loses the answer and writes it nowhere', async () => {
    const { rows } = await startDrafting();
    await goTo('Drafts');
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    await press(button('Invented second draft'));
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    await press(button(LEAVE));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(aborted).toBe(true);
    await answer();
    expect(texts(rows, 'd1')).not.toContain(ANSWER);
    expect(texts(rows, 'd2')).not.toContain(ANSWER);
    expect(unloadAsks()).toBe(false);
  }, 20_000);

  it('asks the browser before the tab closes, only while the call runs; other views and stages do not ask', async () => {
    const { rows } = await startDrafting();
    expect(unloadAsks()).toBe(true);
    await press(screen.getByRole('tab', { name: 'Brief' }));
    await goTo('Dates due');
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
    expect(unloadAsks()).toBe(false);
  }, 20_000);

  it('withdraws the question when the answer arrives while it is open, and stays on the draft', async () => {
    const { rows } = await startDrafting();
    await goTo('Drafts');
    await press(button('Invented second draft'));
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    await answer();
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(texts(rows, 'd1')).toContain(ANSWER);
    expect(window.location.hash).toContain('#/draft/d1/');
    await goTo('Drafts');
    await press(button('Invented second draft'));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
  }, 20_000);

  it('does not ask at Sign out: the request is stopped at once', async () => {
    await startDrafting();
    await press(screen.getAllByRole('button', { name: /^Sign out$/ })[0]!);
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(aborted).toBe(true);
  }, 20_000);

  it('does not hold Sign out up while the question is open, from another view too', async () => {
    await startDrafting();
    await press(document.querySelector('.draft-header__back')!);
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    await goTo('Dates due');
    await press(screen.getAllByRole('button', { name: /^Sign out$/ })[0]!);
    expect(aborted).toBe(true);
  }, 20_000);

  it('asks anew for the next move, and about words typed while it was open', async () => {
    await startDrafting(FACTS_TOO);
    await press(document.querySelector('.draft-header__back')!);
    const facts = within(screen.getByRole('region', { name: 'Facts' }));
    fireEvent.change(facts.getByRole('textbox'), { target: { value: 'Shorter, please.' } });
    await press(button(LEAVE));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(aborted).toBe(false);
    await press(button('Keep editing'));
    expect(aborted).toBe(false);
    await press(document.querySelector('.draft-header__back')!);
    await press(button('Discard changes'));
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    await press(button(LEAVE));
    expect(aborted).toBe(true);
  }, 20_000);

  it('keeps the draft in front when a Back was asked about from the list and another move follows', async () => {
    await startDrafting(FACTS_TOO, true);
    await goTo('Drafts');
    await act(async () => { window.history.go(-4); await new Promise((r) => setTimeout(r, 200)); });
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    const facts = within(screen.getByRole('region', { name: 'Facts' }));
    fireEvent.change(facts.getByRole('textbox'), { target: { value: 'Shorter, please.' } });
    await press(screen.getAllByRole('button', { name: /^Sign out$/ })[0]!);
    // getByRole finds only what is not hidden: the question about the typed words is on screen.
    expect(button('Discard changes')).toBeTruthy();
    await press(button('Discard changes'));
    expect(aborted).toBe(true);
  }, 20_000);

  it('leaves the keyboard in the field being typed in when the answer arrives', async () => {
    await startDrafting(FACTS_TOO);
    await press(document.querySelector('.draft-header__back')!);
    const box = within(screen.getByRole('region', { name: 'Facts' })).getByRole('textbox');
    box.focus();
    await answer();
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(document.activeElement).toBe(box);
  }, 20_000);

  it('asks when the browser goes Back to another draft; Stay here keeps the draft and the call', async () => {
    const { rows } = await startDrafting(body, true);
    await act(async () => { window.history.go(-3); await new Promise((r) => setTimeout(r, 200)); });
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    await press(button('Stay here'));
    expect(aborted).toBe(false);
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
  }, 20_000);

  it('does not ask when the draft stays open: its own row again, or Back to another stage of it', async () => {
    const { rows } = await startDrafting();
    await goTo('Drafts');
    await press(button('Invented first draft'));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    await press(screen.getByRole('tab', { name: /^Draft/ }));
    expect(window.location.hash).toBe('#/draft/d1/draft');
    await press(screen.getByRole('tab', { name: 'Brief' }));
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 200)); });
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    expect(aborted).toBe(false);
    await answer();
    expect(texts(rows, 'd1')).toContain(ANSWER);
  }, 20_000);

  it('asks about an unfinished edit first, then about the answer', async () => {
    await startDrafting(FACTS_TOO);
    const facts = within(screen.getByRole('region', { name: 'Facts' }));
    fireEvent.change(facts.getByRole('textbox'), { target: { value: 'Shorter, please.' } });
    await goTo('Drafts');
    await press(button('Invented second draft'));
    expect(screen.queryByRole('group', { name: QUESTION })).toBeNull();
    await press(button('Discard changes'));
    expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();
    expect(aborted).toBe(false);
  }, 20_000);
});
