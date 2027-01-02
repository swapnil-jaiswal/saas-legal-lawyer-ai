// Review 10 on editing a paragraph in place on the paper, in the whole workspace (piece X1):
// 1. Facts and Grounds both hold a paragraph p1: edits in both survive the hand-over between the views and Save all
//    on Close, and the Dictate bar writes into the box it was asked to, not into the other section's p1.
// 2. A redraft that replaces the paragraph ids first asks about that section's unsaved paragraph words.
// 4. Ctrl+Shift+Y straight after "Edit paragraph" dictates into the box just opened.
// 5. Undo after a save on the paper, offered on the paper and on the card.
// 6. An explicit focus request wins over a carried editor; an editor whose paragraph left the revision in force,
//    with no words, is forgotten; and a switch of view while dictation listens still inserts into the paper's box.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { revisionInForce } from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { emitPiece, resetSpeech, speech } from '../features/dictation/barTestKit';
import { resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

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
const MODEL_TEXT = 'A redrafted ground from the model.';
const section = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    // Both sections hold a paragraph p1: ids are unique only inside a section.
    paragraphs: [{ id: 'p1', text, factIds: [], basis: 'records' }] }],
});
const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: { facts: section('facts', FACTS_P1), grounds: section('grounds', GROUNDS_P1) },
});

const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
const modelCalls: string[] = [];
// The relay answers a section request with one paragraph under a new id: the reply replaces the paragraph ids.
const relay = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.endsWith('/v1/model')) {
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }), { status: 404 });
  }
  const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { requestId: string; task: string };
  modelCalls.push(body.task);
  return new Response(JSON.stringify({ task: body.task, requestId: body.requestId, truncated: false, usage, drafts,
    output: { paragraphs: [{ id: 'mp1', text: MODEL_TEXT, factIds: ['f1'] }], questions: [] } }),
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
const mount = (onClose: () => void = () => undefined) => {
  const fake = fakeStore([record({ id: 'd1' }, matter())]);
  rows = fake.rows;
  return render(
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={templates}
      relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 600 }} fetchImpl={relay} now={now} newId={newId}
      onRelayCall={noRelayCall} onClose={onClose} />,
  );
};
const stored = (): MatterBodyV1 => rows.get('d1')?.body as MatterBodyV1;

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

beforeEach(() => {
  resetSpeech();
  resetPendingParagraphEdits();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
  modelCalls.length = 0;
});

afterEach(() => {
  cleanup();
  resetSpeech();
});

describe('Review 10, item 1: Facts p1 and Grounds p1 in the workspace', () => {
  it('keeps both edits through the hand-over, dictates into the box asked for, and Save all on Close stores both', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await openDraft('Reading view');
    await press(sheetRegion('Facts').getByRole('button', { name: /^Edit paragraph/ }));
    fireEvent.change(boxIn('Facts'), { target: { value: 'My facts.' } });
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    // The Grounds box opens on its own words, never on the words typed into Facts p1.
    expect(boxIn('Grounds').value).toBe(GROUNDS_P1);
    fireEvent.change(boxIn('Grounds'), { target: { value: 'My grounds.' } });

    // Hand-over to the cards and back: each box keeps its own words.
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    expect(boxIn('Facts').value).toBe('My facts.');
    expect(boxIn('Grounds').value).toBe('My grounds.');
    await press(screen.getByRole('button', { name: 'Reading view' }));
    expect(boxIn('Facts').value).toBe('My facts.');
    expect(boxIn('Grounds').value).toBe('My grounds.');

    // Dictation into Facts p1 lands in the Facts box: the two boxes are two targets of the bar.
    speech.autoText = 'dictated words';
    const facts = boxIn('Facts');
    act(() => { facts.focus(); });
    facts.setSelectionRange(facts.value.length, facts.value.length);
    expect(screen.getByText(/^Dictate into Facts/)).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Dictate' }));
    await emitPiece();
    await press(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Insert into Facts/ })).toBeEnabled());
    await press(screen.getByRole('button', { name: /^Insert into Facts/ }));
    expect(boxIn('Facts').value).toBe('My facts. dictated words');
    expect(boxIn('Grounds').value).toBe('My grounds.');

    // Close: one question for both edits, and Save all stores each into its own section.
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    await press(screen.getByRole('button', { name: 'Save all 2 edits' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const body = stored();
    expect(revisionInForce(body.sections.facts)?.paragraphs[0]?.text).toBe('My facts. dictated words');
    expect(revisionInForce(body.sections.grounds)?.paragraphs[0]?.text).toBe('My grounds.');
  });
});

describe('Review 10, item 2: a redraft asks about that section\'s unsaved paragraph words first', () => {
  const startRedraft = async (): Promise<void> => {
    await openDraft('Edit sections');
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Grounds'), { target: { value: 'My own ground.' } });
    // Unsaved words in another section are not asked about by a redraft of Grounds.
    await press(region('Facts').getByRole('button', { name: 'Edit' }));
    fireEvent.change(boxIn('Facts'), { target: { value: 'My own facts.' } });
    fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } });
    await press(region('Grounds').getByRole('button', { name: 'Redraft' }));
  };

  it('Keep editing sends nothing; Save changes stores the words, then the redraft with new ids goes ahead', async () => {
    mount();
    await startRedraft();
    // The same choice as a change of stage, about the Grounds paragraph only.
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Save all/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull();
    await press(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull();
    expect(boxIn('Grounds').value).toBe('My own ground.');

    await press(region('Grounds').getByRole('button', { name: 'Redraft' }));
    await press(screen.getByRole('button', { name: 'Save changes' }));
    // Saved into the revision in force before the redraft replaces it (the paper shows it once the send is
    // confirmed, in the earlier revision); the Facts words wait, still open.
    expect(region('Grounds').getByText('My own ground.')).toBeTruthy();
    expect(region('Grounds').queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    expect(boxIn('Facts').value).toBe('My own facts.');
    await screen.findByRole('region', { name: 'What will be sent' });
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await waitFor(() => expect(region('Grounds').getByText(MODEL_TEXT)).toBeTruthy());
    expect(modelCalls).toHaveLength(1);
    // The redraft replaced the ids and dropped the Undo of the save; the saved words are in the earlier revision.
    expect(region('Grounds').queryByRole('button', { name: 'Undo' })).toBeNull();
    await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
    fireEvent.change(region('Grounds').getByLabelText('Revision'), { target: { value: '1' } });
    await wait();
    expect(region('Grounds').getByText('My own ground.')).toBeTruthy();
  });

  it('Discard changes drops the words and the redraft goes ahead', async () => {
    mount();
    await startRedraft();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    expect(region('Grounds').queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    await screen.findByRole('region', { name: 'What will be sent' });
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await waitFor(() => expect(region('Grounds').getByText(MODEL_TEXT)).toBeTruthy());
    await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
    fireEvent.change(region('Grounds').getByLabelText('Revision'), { target: { value: '1' } });
    await wait();
    expect(region('Grounds').getByText(GROUNDS_P1)).toBeTruthy();
    expect(boxIn('Facts').value).toBe('My own facts.');
  });
});

describe('Review 10, item 4: the Dictate shortcut straight after Edit paragraph', () => {
  it('starts dictating into the box Edit paragraph just opened', async () => {
    mount();
    await openDraft('Reading view');
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    const box = boxIn('Grounds');
    expect(document.activeElement).toBe(box);
    // No blur and second focus: the bar already knows the box.
    expect(screen.getByText(/^Dictate into Grounds/)).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Y', ctrlKey: true, shiftKey: true });
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
  });
});

describe('Review 10, item 5: Undo after a save on the paper', () => {
  it('offers Undo beside Edit paragraph on the paper and on the card, and puts the stored words back', async () => {
    mount();
    await openDraft('Reading view');
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    fireEvent.change(boxIn('Grounds'), { target: { value: 'My own ground.' } });
    await press(sheetRegion('Grounds').getByRole('button', { name: 'Save' }));
    expect(sheetRegion('Grounds').getByText('My own ground.')).toBeTruthy();
    const undo = sheetRegion('Grounds').getByRole('button', { name: /^Undo/ });
    expect(undo.parentElement?.querySelector('[data-return="grounds:p1"]')).not.toBeNull();
    // Only the saved paragraph offers it.
    expect(sheetRegion('Facts').queryByRole('button', { name: /^Undo/ })).toBeNull();
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    await press(region('Grounds').getByRole('button', { name: 'Undo' }));
    expect(region('Grounds').getByText(GROUNDS_P1)).toBeTruthy();
    expect(region('Grounds').queryByRole('button', { name: 'Undo' })).toBeNull();
    await press(screen.getByRole('button', { name: 'Reading view' }));
    expect(sheetRegion('Grounds').queryByRole('button', { name: /^Undo/ })).toBeNull();
  });
});

describe('Review 10, item 6: focus and the open editors', () => {
  it('gives the focus to the section asked for, not to an editor carried to the cards', async () => {
    mount();
    await openDraft('Reading view');
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    await press(sheetRegion('Facts').getByRole('button', { name: 'Change this section' }));
    // The Grounds editor came along to its card, open, and the focus is on the Facts card's heading.
    expect(boxIn('Grounds')).toBeTruthy();
    await wait();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Facts', level: 2 }));
  });

  it('forgets an editor with no words once a redraft takes its paragraph away', async () => {
    mount();
    await openDraft('Edit sections');
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    expect(boxIn('Grounds')).toBeTruthy();
    fireEvent.change(region('Grounds').getByLabelText('Tell Arzi what to change'), { target: { value: 'Shorter' } });
    await press(region('Grounds').getByRole('button', { name: 'Redraft' }));
    // No words: nothing to ask.
    await screen.findByRole('region', { name: 'What will be sent' });
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await waitFor(() => expect(region('Grounds').getByText(MODEL_TEXT)).toBeTruthy());
    // Back to the earlier revision, which holds p1 again: no editor springs open.
    await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
    fireEvent.change(region('Grounds').getByLabelText('Revision'), { target: { value: '1' } });
    await wait();
    expect(region('Grounds').getByText(GROUNDS_P1)).toBeTruthy();
    expect(region('Grounds').queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
  });

  it('still inserts dictated words into the paper\'s box after a switch of view while the bar listens', async () => {
    mount();
    await openDraft('Edit sections');
    await press(region('Grounds').getByRole('button', { name: 'Edit' }));
    const card = boxIn('Grounds');
    expect(document.activeElement).toBe(card);
    card.setSelectionRange(card.value.length, card.value.length);
    speech.autoText = 'spoken on the move';
    await press(screen.getByRole('button', { name: 'Dictate' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
    // Listening: the advocate switches to the Reading view, and the open editor goes with them to the paper.
    await press(screen.getByRole('button', { name: 'Reading view' }));
    expect(sheetRegion('Grounds').getByRole('textbox', { name: 'Paragraph text' })).toBeTruthy();
    await emitPiece();
    await press(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Insert into Grounds/ })).toBeEnabled());
    await press(screen.getByRole('button', { name: /^Insert into Grounds/ }));
    await waitFor(() => expect((sheetRegion('Grounds').getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement)
      .value).toBe(`${GROUNDS_P1} spoken on the move`));
    expect(screen.getAllByRole('textbox', { name: 'Paragraph text' })).toHaveLength(1);
  });
});
