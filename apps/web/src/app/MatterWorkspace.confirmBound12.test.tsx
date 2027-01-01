// Review 12 in the whole workspace (piece Z1):
// 1. While a section's request is in flight, a paragraph box of that section already open is read-only: words typed
//    after Confirm and send change nothing. After the reply, a box holding no words of the advocate's follows the
//    revision in force (same paragraph id) or closes (new ids), and takes words again.
// 2. The answer to the unsaved-words choice raised at Confirm and send is bound to the preview that was confirmed. If
//    another preview takes its place (a Facts redraft started while the Grounds choice is open) or it is cancelled,
//    the answer sends nothing; the new preview still waits for its own Confirm and send.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { revisionInForce } from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetSpeech } from '../features/dictation/barTestKit';
import { hasPendingParagraphEdit, resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

vi.mock('../features/dictation/browserRecorder', async () =>
  (await import('../features/dictation/barTestState')).browserRecorderModule());
vi.mock('../features/dictation/dictationClient', async () =>
  (await import('../features/dictation/barTestState')).dictationClientModule());
// The workspace's own drafting hook, as it is, with a handle to it: a test can put another preview on screen without a
// second guarded press (review 23: a press while the question is open is refused, so it can no longer do that).
const draftingNow = vi.hoisted(() => ({ current: null as null | { revise(sectionId: 'facts', instruction: string): void } }));
vi.mock('./useDrafting', async (importOriginal) => {
  const real = await importOriginal<typeof import('./useDrafting')>();
  return {
    ...real,
    useDrafting: (...args: Parameters<typeof real.useDrafting>) => {
      const api = real.useDrafting(...args);
      draftingNow.current = api as never;
      return api;
    },
  };
});

// A whole workspace per test: in a full parallel run a test can pass the default 5 s, so this file allows 15 s.
vi.setConfig({ testTimeout: 15000 });

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const FACTS_P1 = 'The petitioner joined service in 2001.';
const GROUNDS_P1 = 'The order was passed without notice.';
const MODEL_TEXT = 'A redrafted ground from the model.';
const MINE = 'My own ground, typed after the preview.';
const LATE = ' Typed while the request was in flight.';
const REMADE = 'Your words are saved, so the draft has changed. What will be sent was made again from it. Read it, '
  + 'then press Confirm and send again.';

const paragraph = (text: string) => ({ id: 'p1', text, factIds: [], basis: 'records' as const });
const section = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [paragraph(text)] }],
});
const matterOf = (): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: { facts: section('facts', FACTS_P1), grounds: section('grounds', GROUNDS_P1) },
});

const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
// What each model request carried; the id the reply gives its one paragraph; and, when held, the reply waits for
// release().
const sentBodies: string[] = [];
let replyId = 'mp1';
let holdReply = false;
let release: (() => void) | null = null;
const relay = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.endsWith('/v1/model')) {
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }), { status: 404 });
  }
  const raw = typeof init?.body === 'string' ? init.body : '{}';
  const body = JSON.parse(raw) as { requestId: string; task: string };
  sentBodies.push(raw);
  if (holdReply) await new Promise<void>((resolve) => { release = resolve; });
  return new Response(JSON.stringify({ task: body.task, requestId: body.requestId, truncated: false, usage, drafts,
    output: { paragraphs: [{ id: replyId, text: MODEL_TEXT, factIds: ['f1'] }], questions: [] } }),
  { status: 200, headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;
const sentSection = (index: number): string | undefined =>
  (JSON.parse(sentBodies[index] ?? '{}') as { sectionId?: string }).sectionId;

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
let idn = 0;
const newId = (): string => `id-${String(++idn)}`;
const now = (): string => NOW;
const templates = [DEFAULT_TEMPLATE];

let rows: Map<string, DraftRecord>;
const mount = (onClose: () => void = () => undefined) => {
  const fake = fakeStore([record({ id: 'd1' }, matterOf())]);
  rows = fake.rows;
  return render(
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={templates}
      relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 600 }} fetchImpl={relay} now={now} newId={newId}
      onRelayCall={noRelayCall} onClose={onClose} />,
  );
};
const stored = (): MatterBodyV1 => rows.get('d1')?.body as MatterBodyV1;
const groundsInForce = (): string | undefined => revisionInForce(stored().sections.grounds)?.paragraphs[0]?.text;
const factsInForce = (): string | undefined => revisionInForce(stored().sections.facts)?.paragraphs[0]?.text;

const wait = async (ms = 20): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};
const press = async (element: Element): Promise<void> => {
  await act(async () => {
    fireEvent.click(element);
    await new Promise((r) => setTimeout(r, 20));
  });
};
const openDraft = async (view: 'Reading view' | 'Edit sections'): Promise<void> => {
  await wait();
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(screen.getByRole('button', { name: view }));
};
const region = (name: string) => within(screen.getByRole('region', { name }));
const boxIn = (name: string) => region(name).getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const sheet = () => within(screen.getByRole('article', { name: 'Reading view' }));
const sheetRegion = (name: string) => within(sheet().getByRole('region', { name }));
const previewRegion = () => within(screen.getByRole('region', { name: 'What will be sent' }));
const previewShown = (): boolean => screen.queryByRole('region', { name: 'What will be sent' }) !== null;
const redraft = async (name: string, instruction: string): Promise<void> => {
  fireEvent.change(region(name).getByLabelText('Tell Arzi what to change'), { target: { value: instruction } });
  await press(region(name).getByRole('button', { name: 'Redraft' }));
};

beforeEach(() => {
  resetSpeech();
  resetPendingParagraphEdits();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
  sentBodies.length = 0;
  replyId = 'mp1';
  holdReply = false;
  release = null;
});

afterEach(() => {
  cleanup();
  resetSpeech();
});

describe('Review 12, 1: an open box of the section is read-only while its request is in flight', () => {
  // The Grounds box is open on the paper with nothing typed; a redraft is confirmed (nothing to ask) and its reply
  // is held back.
  const confirmWithBoxOpen = async (): Promise<void> => {
    holdReply = true;
    await openDraft('Reading view');
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    expect(boxIn('Grounds').value).toBe(GROUNDS_P1);
    await redraft('Grounds', 'Shorter');
    // Grounds is the second section of the draft (Facts is drafted before it): Confirm and send stands at the top too.
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(2);
    await press((await screen.findAllByRole('button', { name: 'Confirm and send' }))[0]!);
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    expect(release).not.toBeNull();
  };
  const typeWhileInFlight = async (): Promise<void> => {
    const box = boxIn('Grounds');
    expect(box.readOnly).toBe(true);
    await userEvent.type(box, LATE);
    fireEvent.change(box, { target: { value: `${GROUNDS_P1}${LATE}` } });
    await wait();
    // Nothing was taken in: no words, no copy held in the browser, and Save stays shut.
    expect(boxIn('Grounds').value).toBe(GROUNDS_P1);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    expect((region('Grounds').getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  };

  it('a reply with new paragraph ids closes the box: nothing stranded, nothing asked on Close', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await confirmWithBoxOpen();
    await typeWhileInFlight();
    await act(async () => { release?.(); await new Promise((r) => setTimeout(r, 20)); });
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    await wait();
    expect(region('Grounds').queryAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(0);
    expect(region('Grounds').getByText(MODEL_TEXT)).toBeTruthy();
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    expect(hasPendingParagraphEdit('grounds', 'mp1')).toBe(false);
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(groundsInForce()).toBe(MODEL_TEXT);
  });

  it('a reply that keeps the paragraph id: the box follows the new words and takes words again', async () => {
    replyId = 'p1';
    mount();
    await confirmWithBoxOpen();
    await typeWhileInFlight();
    await act(async () => { release?.(); await new Promise((r) => setTimeout(r, 20)); });
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    await wait();
    // Either the box follows the revision in force or it has closed; it never shows the old words.
    const boxes = region('Grounds').queryAllByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement[];
    expect(boxes.every((box) => box.value === MODEL_TEXT && !box.readOnly)).toBe(true);
    expect(region('Grounds').queryByText(GROUNDS_P1)).toBeNull();
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    if (boxes.length === 0) await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    const box = boxIn('Grounds');
    await userEvent.type(box, ' Mine.');
    expect(boxIn('Grounds').value).toBe(`${MODEL_TEXT} Mine.`);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
  });

  it('another section\'s box is not held: Facts still takes words while Grounds is drafted', async () => {
    mount();
    await confirmWithBoxOpen();
    await press(region('Facts').getByRole('button', { name: 'Edit' }));
    expect(boxIn('Facts').readOnly).toBe(false);
    await userEvent.type(boxIn('Facts'), ' More.');
    expect(boxIn('Facts').value).toBe(`${FACTS_P1} More.`);
    await act(async () => { release?.(); await new Promise((r) => setTimeout(r, 20)); });
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    expect(boxIn('Facts').value).toBe(`${FACTS_P1} More.`);
  });
});

describe('Review 12, 2: the answer at Confirm and send is bound to the preview that was confirmed', () => {
  // A Grounds redraft preview, a Grounds paragraph changed on its card, and Confirm and send: the choice is open.
  const groundsChoiceOpen = async (): Promise<void> => {
    await openDraft('Edit sections');
    await redraft('Grounds', 'Shorter');
    await screen.findByRole('region', { name: 'What will be sent' });
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Grounds'), { target: { value: MINE } });
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeTruthy();
    expect(sentBodies).toHaveLength(0);
  };
  // While it is open, a Facts preview takes the place of the Grounds one. It is put there by the drafting hook itself,
  // not by a second press: a Redraft pressed while the question is open is refused (review 23, tested below).
  const startFactsPreview = async (): Promise<void> => {
    const before = screen.getByRole('region', { name: 'What will be sent' }).textContent;
    // The words are typed into the Facts box as the advocate would (typing is not a guarded action).
    fireEvent.change(region('Facts').getByLabelText('Tell Arzi what to change'),
      { target: { value: 'Add the date of joining' } });
    await act(async () => {
      draftingNow.current?.revise('facts', 'Add the date of joining');
      await new Promise((r) => setTimeout(r, 20));
    });
    await wait();
    expect(previewShown()).toBe(true);
    // Facts is the first section of the draft: Confirm and send stands at the foot alone.
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'What will be sent' }).textContent).not.toBe(before);
    expect(sentBodies).toHaveLength(0);
  };
  const FIRST = 'Answer the open question first.';
  const REPLACED_LINE = 'That preview was replaced, so nothing was sent.';
  const CANCELLED_LINE = 'That preview was cancelled, so nothing was sent.';

  it('Discard on the Grounds choice after a Facts preview replaced it sends nothing; Facts needs its own Confirm', async () => {
    mount();
    await groundsChoiceOpen();
    await startFactsPreview();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await wait(60);
    expect(sentBodies).toHaveLength(0);
    // The status line says plainly why nothing was sent.
    expect(screen.getByText(REPLACED_LINE)).toBeTruthy();
    expect(screen.queryByText(CANCELLED_LINE)).toBeNull();
    // The Grounds words were discarded, as asked; the draft is as it was.
    expect(groundsInForce()).toBe(GROUNDS_P1);
    expect(factsInForce()).toBe(FACTS_P1);
    // The Facts preview is still there, waiting for its own press.
    expect(previewShown()).toBe(true);
    await press(previewRegion().getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    expect(sentSection(0)).toBe('facts');
    await waitFor(() => expect(factsInForce()).toBe(MODEL_TEXT));
    expect(groundsInForce()).toBe(GROUNDS_P1);
  });

  it('a pressed Facts preview replaces the Grounds one: the dropped-send line goes with the preview it was about', async () => {
    mount();
    await groundsChoiceOpen();
    await startFactsPreview();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await wait(60);
    expect(screen.getByText(REPLACED_LINE)).toBeTruthy();
    // A new preview cancels the old line.
    await press(previewRegion().getByRole('button', { name: 'Cancel' }));
    await wait();
    expect(screen.queryByText(REPLACED_LINE)).toBeNull();
  });

  it('Save on the Grounds choice after a Facts preview replaced it saves the words, sends nothing, remakes nothing', async () => {
    mount();
    await groundsChoiceOpen();
    await startFactsPreview();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    await wait(60);
    await waitFor(() => expect(groundsInForce()).toBe(MINE));
    expect(sentBodies).toHaveLength(0);
    // No line says the Facts preview was made again on the Grounds answer.
    expect(screen.queryByText(REMADE)).toBeNull();
    // The status line still says why the answer sent nothing.
    expect(screen.getByText(REPLACED_LINE)).toBeTruthy();
    expect(factsInForce()).toBe(FACTS_P1);
  });

  it('Discard after the Grounds preview was cancelled sends nothing and brings no preview back', async () => {
    mount();
    await groundsChoiceOpen();
    await press(previewRegion().getByRole('button', { name: 'Cancel' }));
    expect(previewShown()).toBe(false);
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await wait(60);
    expect(sentBodies).toHaveLength(0);
    expect(previewShown()).toBe(false);
    expect(groundsInForce()).toBe(GROUNDS_P1);
    expect(screen.getByText(CANCELLED_LINE)).toBeTruthy();
    expect(screen.queryByText(REPLACED_LINE)).toBeNull();
  });

  // Review 20 (minor): the line remembers the preview it was set for, so a cancel that lands in the same commit as the
  // answer does not swallow it.
  it('a cancel landing in the same commit as the Discard answer still says why nothing was sent', async () => {
    mount();
    await groundsChoiceOpen();
    const discard = screen.getByRole('button', { name: 'Discard changes' });
    const cancel = previewRegion().getByRole('button', { name: 'Cancel' });
    await act(async () => {
      fireEvent.click(discard);
      fireEvent.click(cancel);
    });
    await wait(60);
    expect(sentBodies).toHaveLength(0);
    expect(previewShown()).toBe(false);
    expect(groundsInForce()).toBe(GROUNDS_P1);
    expect(screen.getByText(CANCELLED_LINE)).toBeTruthy();
  });

  // Review 23 (blocker): while the Grounds question is open, a Facts Redraft is refused before it does anything, and
  // so is a Confirm and send of any preview: nothing is sent until the open question is answered.
  it('refuses a Facts Redraft and a second Confirm and send while the Grounds question is open: nothing is sent', async () => {
    mount();
    await groundsChoiceOpen();
    const previewText = (): string | null => screen.getByRole('region', { name: 'What will be sent' }).textContent;
    const shown = previewText();
    await redraft('Facts', 'Add the date of joining');
    await wait();
    expect(sentBodies).toHaveLength(0);
    // The Grounds preview is still the one on screen, and one question stays, with the line saying why.
    expect(previewText()).toBe(shown);
    expect(screen.getAllByRole('button', { name: 'Discard changes' })).toHaveLength(1);
    expect(screen.getByText(FIRST, { selector: '[data-open-question-first]' })).toBeTruthy();
    await press(previewRegion().getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await wait(60);
    expect(sentBodies).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Discard changes' })).toHaveLength(1);
    // A Facts preview put there another way still cannot be confirmed past the open question.
    await startFactsPreview();
    await press(previewRegion().getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await wait(60);
    expect(sentBodies).toHaveLength(0);
    expect(factsInForce()).toBe(FACTS_P1);
    // Keep editing on the Grounds question sends nothing either.
    await press(screen.getByRole('button', { name: 'Keep editing' }));
    await wait(60);
    expect(sentBodies).toHaveLength(0);
  });

  it('the same preview still sends on Discard, as before', async () => {
    mount();
    await groundsChoiceOpen();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    expect(sentSection(0)).toBe('grounds');
    expect(sentBodies[0]).not.toContain(MINE);
    expect(screen.queryByText(REPLACED_LINE)).toBeNull();
    expect(screen.queryByText(CANCELLED_LINE)).toBeNull();
  });
});
