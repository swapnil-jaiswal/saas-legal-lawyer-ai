// Save all with several unfinished edits (review 7, first Blocker). Each save is made on the newest matter, so the
// second edit never writes over the first: after Save all, Close and opening the draft again from the store, every
// saved text is there. The real autosave hook and a store that keeps what it is given are used, not stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party, Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';
import { resetKeptInstructions } from './useDrafting';
import { translate } from '@arzi/core/i18n';
// The text as its section shows it; the basis panel on the Draft stage lists each sworn paragraph's text as well.
const inSection = (text: string): boolean => screen.getAllByText(text)
  .some((one) => one.closest(`[role="group"][aria-label="${translate('en', 'sections.basis_selected_title')}"]`) === null);

const parties: Party[] = [
  { id: 'pa1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'pa2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const section = (sectionId: 'facts' | 'grounds', paragraphs: [string, string][]) => ({
  sectionId, status: 'drafted' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paragraphs.map(([id, text]) => ({ id, text, factIds: [], basis: 'records' as const })) }],
});
const question: Question = { id: 'q1', origin: 'model', sectionId: 'facts', text: 'When was the notice served?',
  factKey: null, status: 'open', answer: null, createdAt: NOW, answeredAt: null };
const matter = (o: { factsTwo?: boolean; question?: boolean } = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  questions: o.question === true ? [question] : [],
  sections: {
    facts: section('facts', o.factsTwo === true
      ? [['f1', 'The order was passed on 3 March 2026.'], ['f2', 'The petitioner wrote to the office.']]
      : [['f1', 'The order was passed on 3 March 2026.']]),
    grounds: section('grounds', [['g1', 'The order gives no reasons.']]),
  },
});

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const noClose = (): void => undefined;
let ids = 0;
const newId = (): string => `id-${++ids}`;
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const view = (store: ReturnType<typeof fakeStore>['store'], onClose: () => void = noClose) => (
  <MatterWorkspace
    draftId="d1"
    store={store}
    deviceId={DEVICE}
    templates={templates}
    relayBaseUrl="https://relay.example.com"
    getIdToken={getIdToken}
    accountKey="sub-0001"
    fetchImpl={noFetch}
    now={now}
    newId={newId}
    onRelayCall={noRelayCall}
    onClose={onClose}
  />
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  // Unsaved words are held in the page between mounts; one test's must not open in the next.
  resetPendingParagraphEdits();
  resetKeptInstructions();
  window.localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// Opens the first paragraph of a section whose editor is still closed (an open editor shows no Edit button) and types
// new words, leaving them unsaved.
const typeInto = (sectionName: string, words: string): void => {
  const region = screen.getByRole('region', { name: sectionName });
  const [edit] = within(region).getAllByRole('button', { name: 'Edit' });
  if (edit === undefined) throw new Error('no closed paragraph left');
  fireEvent.click(edit);
  const boxes = within(region).getAllByLabelText('Paragraph text') as HTMLTextAreaElement[];
  const box = boxes[boxes.length - 1];
  if (box === undefined) throw new Error('no paragraph box');
  fireEvent.change(box, { target: { value: words } });
};

const storedTexts = (rows: ReturnType<typeof fakeStore>['rows']): string[] => {
  const body = rows.get('d1')?.body as MatterBodyV1 | undefined;
  if (body === undefined) return [];
  return Object.values(body.sections).flatMap((draft) =>
    draft?.revisions.find((revision) => revision.rev === draft.currentRev)?.paragraphs.map((p) => p.text) ?? []);
};

const openDraftStage = async (): Promise<void> => {
  fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
  await tick(20);
  fireEvent.click(screen.getByRole('button', { name: 'Edit sections' }));
};

describe('MatterWorkspace: Save all keeps every edit (review 7 Blocker)', () => {
  it('two paragraphs in two sections both survive Close and reopening', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented save-all writ' }, matter())]);
    const onClose = vi.fn();
    render(view(store, onClose));
    await tick(20);
    await openDraftStage();
    typeInto('Facts', 'The order was passed on 4 March 2026.');
    typeInto('Grounds', 'The order gives no reason at all.');
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const choice = screen.getByRole('group', { name: /unfinished edit/ });
    await act(async () => {
      fireEvent.click(within(choice).getByRole('button', { name: 'Save all 2 edits' }));
    });
    await tick(20);
    // Both edits are in the matter Close flushes to the store.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await tick(20);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(storedTexts(rows)).toEqual(['The order was passed on 4 March 2026.', 'The order gives no reason at all.']);

    // Close and open again from the store: both texts are on the screen.
    cleanup();
    render(view(store));
    await tick(20);
    await openDraftStage();
    expect(inSection('The order was passed on 4 March 2026.')).toBe(true);
    expect(inSection('The order gives no reason at all.')).toBe(true);
  }, 20_000);

  it('two paragraphs of one section both survive Close and reopening', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented save-all writ' }, matter({ factsTwo: true }))]);
    const onClose = vi.fn();
    render(view(store, onClose));
    await tick(20);
    await openDraftStage();
    typeInto('Facts', 'The order was passed on 5 March 2026.');
    typeInto('Facts', 'The petitioner wrote to the office twice.');
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const choice = screen.getByRole('group', { name: /unfinished edit/ });
    await act(async () => {
      fireEvent.click(within(choice).getByRole('button', { name: 'Save all 2 edits' }));
    });
    await tick(20);
    // Close flushes the newest matter to the store before it closes.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await tick(20);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(storedTexts(rows)).toEqual(['The order was passed on 5 March 2026.',
      'The petitioner wrote to the office twice.', 'The order gives no reasons.']);

    cleanup();
    render(view(store));
    await tick(20);
    await openDraftStage();
    expect(inSection('The order was passed on 5 March 2026.')).toBe(true);
    expect(inSection('The petitioner wrote to the office twice.')).toBe(true);
  }, 20_000);

  it('a paragraph and a revision instruction both survive Close and reopening', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented save-all writ' }, matter())]);
    const onClose = vi.fn();
    render(view(store, onClose));
    await tick(20);
    await openDraftStage();
    typeInto('Facts', 'The order was passed on 6 March 2026.');
    const grounds = screen.getByRole('region', { name: 'Grounds' });
    fireEvent.change(within(grounds).getByLabelText('Tell Arzi what to change'),
      { target: { value: 'Add the ground of delay.' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
    const choice = screen.getByRole('group', { name: /unfinished edit/ });
    await act(async () => {
      fireEvent.click(within(choice).getByRole('button', { name: 'Save all 2 edits' }));
    });
    await tick(20);
    expect(screen.queryByRole('group', { name: /unfinished edit/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await tick(20);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(storedTexts(rows)).toEqual(['The order was passed on 6 March 2026.', 'The order gives no reasons.']);

    cleanup();
    render(view(store));
    await tick(20);
    await openDraftStage();
    expect(inSection('The order was passed on 6 March 2026.')).toBe(true);
    const again = screen.getByRole('region', { name: 'Grounds' });
    expect((within(again).getByLabelText('Tell Arzi what to change') as HTMLTextAreaElement).value)
      .toBe('Add the ground of delay.');
  }, 20_000);
});
