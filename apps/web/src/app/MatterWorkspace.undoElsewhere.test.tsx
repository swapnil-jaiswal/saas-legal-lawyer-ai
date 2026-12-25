// Undo of a paragraph is offered only while the words its save left still stand: it never replaces newer words.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { revisionInForce } from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const FACTS_P1 = 'The petitioner joined service in 2001.';
const GROUNDS_P1 = 'The order was passed without notice.';
const section = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text, factIds: [], basis: 'records' }] }],
});
const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: { facts: section('facts', FACTS_P1), grounds: section('grounds', GROUNDS_P1) },
});

const relay = (async () => new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }),
  { status: 404 })) as unknown as typeof fetch;
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const templates = [DEFAULT_TEMPLATE];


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
const sheet = () => within(screen.getByRole('article', { name: 'Reading view' }));
const sheetRegion = (name: string) => within(sheet().getByRole('region', { name }));
const boxIn = (name: string) => sheetRegion(name).getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;

beforeEach(() => {
  resetPendingParagraphEdits();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

// Another tab writes the same draft.
let theirsStore: ReturnType<typeof fakeStore>;
const view = (versions?: string) => (
  <MatterWorkspace draftId="d1" store={theirsStore.store} {...(versions === undefined ? {} : { storedVersions: versions })}
    deviceId={DEVICE} templates={templates} relayBaseUrl="https://relay.example.com" getIdToken={getIdToken}
    accountKey="sub-0001" fetchImpl={relay} now={now} newId={newId} onRelayCall={noRelayCall} onClose={noRelayCall} />);
const other = async (rerender: (element: ReturnType<typeof view>) => void, text: string) => {
  const row = theirsStore.rows.get('d1') as DraftRecord;
  const body = JSON.parse(JSON.stringify(row.body)) as MatterBodyV1;
  body.sections.facts!.revisions[0]!.paragraphs[0]!.text = text;
  const versions = { ...row.meta.versions, 'dev-other': ((row.meta.versions as Record<string, number>)['dev-other'] ?? 0) + 1 };
  theirsStore.rows.set('d1', { ...row, meta: { ...row.meta, versions }, body } as DraftRecord);
  rerender(view(JSON.stringify(versions)));
  await wait(100);
};
const text = () => revisionInForce((theirsStore.rows.get('d1')!.body as MatterBodyV1).sections.facts)!.paragraphs[0]!.text;
const start = async () => {
  theirsStore = fakeStore([record({ id: 'd1' }, matter())]);
  const r = render(view(JSON.stringify({ [DEVICE]: 1 })));
  await openDraft('Reading view');
  return r;
};

describe('Undo of a paragraph after another tab changed it', () => {
  it('does not put the old words over the words the other tab stored', async () => {
    const { rerender } = await start();
    await press(sheetRegion('Facts').getByRole('button', { name: /^Edit paragraph/ }));
    fireEvent.change(boxIn('Facts'), { target: { value: 'My own facts.' } });
    await press(sheetRegion('Facts').getByRole('button', { name: 'Save' }));
    await wait(1100);
    expect(sheetRegion('Facts').getByRole('button', { name: /^Undo/ })).toBeTruthy();

    await other(rerender, 'My own facts. And a line added in the other tab.');
    expect(sheet().getByText(/a line added in the other tab/)).toBeTruthy();
    expect(sheetRegion('Facts').queryByRole('button', { name: /^Undo/ })).toBeNull();
    expect(text()).toBe('My own facts. And a line added in the other tab.');
  });
});

describe('Undo of a split after the new paragraph was edited', () => {
  const save = async (value: string, edit: number): Promise<void> => {
    await press(sheetRegion('Facts').getAllByRole('button', { name: /^Edit paragraph/ })[edit] as HTMLElement);
    fireEvent.change(boxIn('Facts'), { target: { value } });
    await press(sheetRegion('Facts').getByRole('button', { name: 'Save' }));
  };
  const texts = (): string[] => revisionInForce((theirsStore.rows.get('d1')!.body as MatterBodyV1).sections.facts)!
    .paragraphs.map((p) => p.text);

  it.each(['service in 2001.', 'Service in 2001.', 'Service, in 2001'])('is not offered when it would print the moved words twice: %s', async (moved) => {
    await start();
    await save(`The petitioner joined\n\n${moved}`, 0);
    await save('Service began in 2001.', 1);
    const undo = sheetRegion('Facts').queryByRole('button', { name: 'Undo paragraph A' });
    if (undo !== null) await press(undo);
    await wait(1100);
    expect(texts()).toEqual(['The petitioner joined', 'Service began in 2001.']);
  });

  it('is still offered when the new paragraph holds only words typed after the old ones', async () => {
    await start();
    await save(`${FACTS_P1}\n\nA second paragraph.`, 0);
    await save('A second paragraph, longer.', 1);
    const undos = sheetRegion('Facts').getAllByRole('button', { name: /^Undo/ });
    expect(undos).toHaveLength(2);
  });
});
