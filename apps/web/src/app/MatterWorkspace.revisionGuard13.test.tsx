// Review 13 in the whole workspace (piece Z2): choosing an earlier revision of a section, or taking a paragraph of a
// conflict copy into it, while a box of that section holds unsaved words first asks Save changes / Keep editing /
// Discard changes, the same choice a redraft asks. Save stores the words in the revision in force and then switches;
// Discard drops them and then switches; Keep editing changes nothing. Afterwards nothing is left held: Back to drafts
// asks nothing and closes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { revisionInForce } from '@arzi/core/sections';
import { CONFLICT_COPY_SUFFIX } from '@arzi/core/conflictCopies';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetSpeech } from '../features/dictation/barTestKit';
import { hasPendingParagraphEdit, resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

vi.setConfig({ testTimeout: 15000 });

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
const TITLE = 'Invented bail plea';
const REV1 = 'The order was passed without notice.';
const REV2 = 'The order was passed without any hearing.';
const MINE = 'My own ground, not yet saved.';
const FROM_COPY = 'The copy holds a further ground.';

// Grounds has revision 1 (paragraph p1) and revision 2 (paragraph p2, in force): a redraft gave new ids.
const grounds = (): SectionDraft => ({
  sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
  revisions: [
    { rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: REV1, factIds: [], basis: 'records' }] },
    { rev: 2, createdAt: NOW, instruction: 'Shorter', model: null, promptVersion: null,
      paragraphs: [{ id: 'p2', text: REV2, factIds: [], basis: 'records' }] },
  ],
});
const matterOf = (): MatterBodyV1 => ({ ...emptyMatter(), parties, sections: { grounds: grounds() } });
// A conflict copy whose Grounds holds one paragraph the draft does not.
const copyOf = (): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p2', text: REV2, factIds: [], basis: 'records' },
        { id: 'c9', text: FROM_COPY, factIds: [], basis: 'records' }] }] } },
});

// Stable functions, made once: a new one on every render would restart the workspace's effects.
const relay = (async () => new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }),
  { status: 404 })) as unknown as typeof fetch;
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
let idn = 0;
const newId = (): string => `id-${String(++idn)}`;
const now = (): string => NOW;
const templates = [DEFAULT_TEMPLATE];

let rows: Map<string, DraftRecord>;
const mount = (onClose: () => void = () => undefined, withCopy = false) => {
  const initial = [record({ id: 'd1', title: TITLE }, matterOf())];
  if (withCopy) initial.push(record({ id: 'c1', title: `${TITLE}${CONFLICT_COPY_SUFFIX}` }, copyOf()));
  const fake = fakeStore(initial);
  rows = fake.rows;
  return render(
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={templates}
      relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 600 }} fetchImpl={relay} now={now} newId={newId}
      onRelayCall={noRelayCall} onClose={onClose} />,
  );
};
const stored = (): MatterBodyV1 => rows.get('d1')?.body as MatterBodyV1;
const storedGrounds = (): SectionDraft | undefined => stored().sections.grounds;
const inForce = (): string[] => (revisionInForce(storedGrounds())?.paragraphs ?? []).map((one) => one.text);
const textOfRev = (rev: number): string[] =>
  (storedGrounds()?.revisions.find((one) => one.rev === rev)?.paragraphs ?? []).map((one) => one.text);

const wait = async (ms = 20): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};
const press = async (element: Element): Promise<void> => {
  await act(async () => {
    fireEvent.click(element);
    await new Promise((r) => setTimeout(r, 20));
  });
};
const region = (name: string) => within(screen.getByRole('region', { name }));
const boxes = (): HTMLTextAreaElement[] =>
  region('Grounds').queryAllByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement[];
const choiceOpen = (): boolean => screen.queryByRole('button', { name: 'Discard changes' }) !== null;

// The Edit sections view, the Grounds paragraph in force (p2) open on its card, and words typed into it.
const typeInP2 = async (): Promise<void> => {
  await wait();
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(screen.getByRole('button', { name: 'Edit sections' }));
  await press(region('Grounds').getByRole('button', { name: 'Edit' }));
  const box = boxes()[0];
  expect(box?.value).toBe(REV2);
  fireEvent.change(box as HTMLTextAreaElement, { target: { value: MINE } });
  await wait();
  expect(hasPendingParagraphEdit('grounds', 'p2')).toBe(true);
};
// Earlier versions, Revision 1.
const chooseRevision1 = async (): Promise<void> => {
  await press(region('Grounds').getByRole('button', { name: 'Earlier versions' }));
  const picker = region('Grounds').getByRole('combobox', { name: 'Revision' }) as HTMLSelectElement;
  await act(async () => {
    fireEvent.change(picker, { target: { value: '1' } });
    await new Promise((r) => setTimeout(r, 20));
  });
};
// Back to drafts closes at once, with nothing asked and nothing held.
const closesWithNothingAsked = async (onClose: ReturnType<typeof vi.fn>): Promise<void> => {
  expect(hasPendingParagraphEdit('grounds', 'p2')).toBe(false);
  await press(screen.getByRole('button', { name: 'Back to drafts' }));
  expect(choiceOpen()).toBe(false);
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
};

beforeEach(() => {
  resetSpeech();
  resetPendingParagraphEdits();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
});

afterEach(() => {
  cleanup();
  resetSpeech();
});

describe('Review 13: an earlier revision chosen while a box of the section holds words asks first', () => {
  it('the choice opens and nothing changes yet', async () => {
    mount();
    await typeInP2();
    await chooseRevision1();
    expect(choiceOpen()).toBe(true);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy();
    // Revision 2 is still in force, its box still holds the words, and the picker still shows Revision 2.
    expect(storedGrounds()?.currentRev).toBe(2);
    expect(boxes()[0]?.value).toBe(MINE);
    expect((region('Grounds').getByRole('combobox', { name: 'Revision' }) as HTMLSelectElement).value).toBe('2');
  });

  it('Save changes stores the words in revision 2, then switches to revision 1; Back to drafts asks nothing', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await typeInP2();
    await chooseRevision1();
    await press(screen.getByRole('button', { name: 'Save changes' }));
    await wait(60);
    expect(choiceOpen()).toBe(false);
    await waitFor(() => expect(storedGrounds()?.currentRev).toBe(1));
    expect(textOfRev(2)).toEqual([MINE]);
    expect(textOfRev(1)).toEqual([REV1]);
    expect(inForce()).toEqual([REV1]);
    expect(boxes()).toHaveLength(0);
    expect(region('Grounds').getByText(REV1)).toBeTruthy();
    await closesWithNothingAsked(onClose);
  });

  it('Discard changes drops the words, then switches to revision 1; Back to drafts asks nothing', async () => {
    const onClose = vi.fn();
    mount(onClose);
    await typeInP2();
    await chooseRevision1();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await wait(60);
    expect(choiceOpen()).toBe(false);
    await waitFor(() => expect(storedGrounds()?.currentRev).toBe(1));
    expect(textOfRev(2)).toEqual([REV2]);
    expect(inForce()).toEqual([REV1]);
    expect(boxes()).toHaveLength(0);
    expect(JSON.stringify(stored())).not.toContain(MINE);
    await closesWithNothingAsked(onClose);
  });

  it('Keep editing changes nothing: revision 2 stays in force and the box keeps the words', async () => {
    mount();
    await typeInP2();
    await chooseRevision1();
    await press(screen.getByRole('button', { name: 'Keep editing' }));
    await wait(60);
    expect(choiceOpen()).toBe(false);
    expect(storedGrounds()?.currentRev).toBe(2);
    expect(textOfRev(2)).toEqual([REV2]);
    expect(boxes()[0]?.value).toBe(MINE);
    expect(hasPendingParagraphEdit('grounds', 'p2')).toBe(true);
    expect((region('Grounds').getByRole('combobox', { name: 'Revision' }) as HTMLSelectElement).value).toBe('2');
  });

  it('with nothing typed the revision changes at once, as before', async () => {
    mount();
    await wait();
    await press(screen.getByRole('tab', { name: 'Draft' }));
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    await chooseRevision1();
    expect(choiceOpen()).toBe(false);
    await waitFor(() => expect(storedGrounds()?.currentRev).toBe(1));
  });
});

describe('Review 13: taking a paragraph of a conflict copy while a box of the section holds words asks first', () => {
  const takeFromCopy = async (): Promise<void> => {
    fireEvent.click(await screen.findByRole('radio', { name: /A conflict copy of this draft/ }));
    await wait();
    await press(screen.getByRole('button', { name: 'Take this paragraph into the draft' }));
  };
  const takenNote = (): boolean => screen.queryByText(/The paragraph was added to the draft as a new revision/) !== null;

  it('Keep editing takes nothing and says nothing was taken', async () => {
    mount(undefined, true);
    await typeInP2();
    await takeFromCopy();
    expect(choiceOpen()).toBe(true);
    await press(screen.getByRole('button', { name: 'Keep editing' }));
    await wait(60);
    expect(storedGrounds()?.revisions).toHaveLength(2);
    expect(storedGrounds()?.currentRev).toBe(2);
    expect(boxes()[0]?.value).toBe(MINE);
    expect(takenNote()).toBe(false);
  });

  it('Save changes stores the words, then takes the paragraph as a new revision; Back to drafts asks nothing', async () => {
    const onClose = vi.fn();
    mount(onClose, true);
    await typeInP2();
    await takeFromCopy();
    expect(choiceOpen()).toBe(true);
    expect(takenNote()).toBe(false);
    await press(screen.getByRole('button', { name: 'Save changes' }));
    await wait(60);
    await waitFor(() => expect(storedGrounds()?.revisions).toHaveLength(3));
    expect(textOfRev(2)).toEqual([MINE]);
    // The new revision is built on the saved words, not on the ones before them.
    expect(inForce()).toContain(MINE);
    expect(inForce()).toContain(FROM_COPY);
    expect(takenNote()).toBe(true);
    await closesWithNothingAsked(onClose);
  });

  it('Discard changes drops the words, then takes the paragraph', async () => {
    mount(undefined, true);
    await typeInP2();
    await takeFromCopy();
    await press(screen.getByRole('button', { name: 'Discard changes' }));
    await wait(60);
    await waitFor(() => expect(storedGrounds()?.revisions).toHaveLength(3));
    expect(inForce()).toContain(REV2);
    expect(inForce()).toContain(FROM_COPY);
    expect(JSON.stringify(stored())).not.toContain(MINE);
    expect(hasPendingParagraphEdit('grounds', 'p2')).toBe(false);
    expect(takenNote()).toBe(true);
  });
});
