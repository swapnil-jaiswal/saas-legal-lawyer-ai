// Review 11 on editing a paragraph in place, in the whole workspace (piece Y1):
// A. Confirm and send asks about the previewed section's unsaved paragraph words, typed after the preview opened, on
//    the paper or on a card. Keep editing keeps the preview; Save changes stores the words and makes the preview again
//    (nothing goes out until Confirm and send is pressed again); Discard changes sends. A reply with new paragraph ids
//    then leaves no box, no held words and no unsaved edit behind.
// B. An open box with no typed words follows the revision in force: a redraft that keeps the paragraph ids, or an
//    earlier revision chosen, shows the new words and reports no unsaved edit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const FACTS_P1 = 'The petitioner joined service in 2001.';
const GROUNDS_P1 = 'The order was passed without notice.';
const GROUNDS_OLDER = 'An older ground, from the first draft.';
const MODEL_TEXT = 'A redrafted ground from the model.';
const MINE = 'My own ground, typed after the preview.';
const REMADE = 'Your words are saved, so the draft has changed. What will be sent was made again from it. Read it, '
  + 'then press Confirm and send again.';

const paragraph = (text: string) => ({ id: 'p1', text, factIds: [], basis: 'records' as const });
const section = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [paragraph(text)] }],
});
// Grounds with two revisions that both hold a paragraph p1: the second is in force.
const twoRevisions = (): SectionDraft => ({
  sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
  revisions: [
    { rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [paragraph(GROUNDS_OLDER)] },
    { rev: 2, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [paragraph(GROUNDS_P1)] },
  ],
});
const matterWith = (grounds: SectionDraft): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: { facts: section('facts', FACTS_P1), grounds },
});

const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
// What each model request carried, and the id the reply gives its one paragraph: a new id, or the same p1.
const sentBodies: string[] = [];
let replyId = 'mp1';
const relay = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.endsWith('/v1/model')) {
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }), { status: 404 });
  }
  const raw = typeof init?.body === 'string' ? init.body : '{}';
  const body = JSON.parse(raw) as { requestId: string; task: string };
  sentBodies.push(raw);
  return new Response(JSON.stringify({ task: body.task, requestId: body.requestId, truncated: false, usage, drafts,
    output: { paragraphs: [{ id: replyId, text: MODEL_TEXT, factIds: ['f1'] }], questions: [] } }),
  { status: 200, headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
let idn = 0;
const newId = (): string => `id-${String(++idn)}`;
const now = (): string => NOW;
const templates = [DEFAULT_TEMPLATE];

let rows: Map<string, DraftRecord>;
const mount = (onClose: () => void = () => undefined, grounds: SectionDraft = section('grounds', GROUNDS_P1)) => {
  const fake = fakeStore([record({ id: 'd1' }, matterWith(grounds))]);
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
const previewShown = (): boolean => screen.queryByRole('region', { name: 'What will be sent' }) !== null;

// Redraft of Grounds with no unsaved words: nothing to ask, the preview opens.
const openPreview = async (): Promise<void> => {
  await openDraft('Edit sections');
  fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } });
  await press(region('Grounds').getByRole('button', { name: 'Redraft' }));
  await screen.findByRole('region', { name: 'What will be sent' });
};
// With the preview open, the advocate types into Grounds p1 on the paper and presses Confirm and send.
const typeOnPaperThenConfirm = async (): Promise<void> => {
  await openPreview();
  await press(screen.getByRole('button', { name: 'Reading view' }));
  await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
  fireEvent.change(boxIn('Grounds'), { target: { value: MINE } });
  await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
};

beforeEach(() => {
  resetSpeech();
  resetPendingParagraphEdits();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
  sentBodies.length = 0;
  replyId = 'mp1';
});

afterEach(() => {
  cleanup();
  resetSpeech();
});

describe('Review 11, A: Confirm and send asks about words typed in the section after the preview opened', () => {
  it('asks first, sends nothing, and Keep editing keeps the preview and the words', async () => {
    mount();
    await typeOnPaperThenConfirm();
    // The same choice as Redraft, about the Grounds paragraph only.
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save all/ })).toBeNull();
    expect(sentBodies).toHaveLength(0);
    await press(screen.getByRole('button', { name: 'Keep editing' }));
    await wait();
    expect(sentBodies).toHaveLength(0);
    expect(previewShown()).toBe(true);
    expect(boxIn('Grounds').value).toBe(MINE);
    expect(groundsInForce()).toBe(GROUNDS_P1);
  });

  it('Save changes stores the words, makes the preview again and says so; only a second Confirm sends', async () => {
    mount();
    await typeOnPaperThenConfirm();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    await wait();
    // Stored into the revision in force, the box closed, and nothing sent on the old body.
    await waitFor(() => expect(groundsInForce()).toBe(MINE));
    expect(sheetRegion('Grounds').queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    expect(sentBodies).toHaveLength(0);
    // A fresh preview, built from the draft as it now stands, and a plain line saying it must be confirmed again.
    expect(previewShown()).toBe(true);
    expect(screen.getByText(REMADE).getAttribute('role')).toBe('status');
    const confirm = screen.getAllByRole('button', { name: 'Confirm and send' })[0]! as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    await press(confirm);
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    // The body that went out holds the saved words, not the words the first preview was made from.
    expect(sentBodies[0]).toContain(MINE);
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    expect(screen.queryByText(REMADE)).toBeNull();
  });

  it('Discard changes sends at once; the reply with new ids leaves no box, held words or unsaved edit', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await typeOnPaperThenConfirm();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    expect(sentBodies[0]).not.toContain(MINE);
    expect(screen.queryByText(REMADE)).toBeNull();
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    expect(sheetRegion('Grounds').getByText(MODEL_TEXT)).toBeTruthy();
    // Nothing stranded: no open box, no words held in the browser for the old p1, nothing asked on Close.
    expect(screen.queryAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(0);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('covers an editor opened on the card during the preview, and never asks about another section\'s words', async () => {
    mount();
    await openPreview();
    // Words in Facts are not about the Grounds request.
    await press(region('Facts').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Facts'), { target: { value: 'My own facts.' } });
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Grounds'), { target: { value: MINE } });
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save all/ })).toBeNull();
    expect(sentBodies).toHaveLength(0);
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(sentBodies).toHaveLength(1));
    await waitFor(() => expect(region('Grounds').getByText(MODEL_TEXT)).toBeTruthy());
    // The Facts words wait in their box, untouched.
    expect(boxIn('Facts').value).toBe('My own facts.');
  });

  it('sends at once when the section holds no unsaved words', async () => {
    mount();
    await openPreview();
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await waitFor(() => expect(sentBodies).toHaveLength(1));
  });
});

describe('Review 11, B: an open box with no words follows the revision in force', () => {
  it('after a redraft that keeps the paragraph id, shows the new words and reports no unsaved edit', async () => {
    replyId = 'p1';
    const onClose = vi.fn();
    mount(onClose);
    await openDraft('Reading view');
    // The box is open on the paper with nothing typed.
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    expect(boxIn('Grounds').value).toBe(GROUNDS_P1);
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } });
    await press(region('Grounds').getByRole('button', { name: 'Redraft' }));
    await press((await screen.findAllByRole('button', { name: 'Confirm and send' }))[0]!);
    await waitFor(() => expect(groundsInForce()).toBe(MODEL_TEXT));
    expect(revisionInForce(stored().sections.grounds)?.paragraphs[0]?.id).toBe('p1');
    await wait();
    // No box shows the old words: the card and the paper show the new ones.
    const cardBoxes = region('Grounds').queryAllByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement[];
    expect(cardBoxes.every((box) => box.value === MODEL_TEXT)).toBe(true);
    expect(region('Grounds').queryByText(GROUNDS_P1)).toBeNull();
    await press(screen.getByRole('button', { name: 'Reading view' }));
    expect(sheetRegion('Grounds').queryByText(GROUNDS_P1)).toBeNull();
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    // Nothing to ask about on Close, and the model's words stay in force.
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(groundsInForce()).toBe(MODEL_TEXT);
  });

  it('after an earlier revision is chosen, shows its words and reports no unsaved edit', async () => {
    const onClose = vi.fn();
    mount(onClose, twoRevisions());
    await openDraft('Edit sections');
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    expect(boxIn('Grounds').value).toBe(GROUNDS_P1);
    await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
    fireEvent.change(region('Grounds').getByLabelText('Revision'), { target: { value: '1' } });
    await wait();
    await waitFor(() => expect(revisionInForce(stored().sections.grounds)?.rev).toBe(1));
    const boxes = region('Grounds').queryAllByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement[];
    expect(boxes.every((box) => box.value === GROUNDS_OLDER)).toBe(true);
    expect(region('Grounds').getByText(GROUNDS_OLDER)).toBeTruthy();
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(groundsInForce()).toBe(GROUNDS_OLDER);
  });

  it('keeps words the advocate typed when an earlier revision is chosen, and still asks about them', async () => {
    mount(undefined, twoRevisions());
    await openDraft('Edit sections');
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Grounds'), { target: { value: MINE } });
    await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
    fireEvent.change(region('Grounds').getByLabelText('Revision'), { target: { value: '1' } });
    await wait();
    expect(boxIn('Grounds').value).toBe(MINE);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });
});
