// Choosing an earlier version of a section in the whole workspace. The version the advocate is working on is never
// the one the twenty-version cap drops, and choosing a version of an out-of-date section keeps it out of date.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { emptyMatter } from '@arzi/core/matterOps';
import { MAX_REVISIONS } from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

vi.setConfig({ testTimeout: 15000 });

const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: 'the employer' },
];
const MINE = 'My own ground, typed into the first version.';
const ANSWER = 'A new ground from the model.';

const grounds = (count: number, over: Partial<SectionDraft> = {}): SectionDraft => ({
  sectionId: 'grounds', status: 'drafted', currentRev: count, staleBecause: null,
  revisions: Array.from({ length: count }, (_, i) => ({ rev: i + 1, createdAt: NOW, instruction: null, model: null,
    promptVersion: null,
    paragraphs: [{ id: `p${String(i + 1)}`, text: `Ground of version ${String(i + 1)}.`, factIds: ['f1'], basis: 'records' as const }] })),
  ...over,
});
const matterOf = (draft: SectionDraft): MatterBodyV1 => ({ ...emptyMatter(), parties,
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
  sections: { grounds: draft } });

const model = (async (_url: unknown, init?: RequestInit) => {
  if (typeof init?.body !== 'string') return new Response('{}', { status: 404 });
  const req = JSON.parse(init.body) as { requestId: string; task: string };
  return new Response(JSON.stringify({ task: req.task, requestId: req.requestId, truncated: false,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 },
    output: { paragraphs: [{ id: 'm1', text: ANSWER, factIds: ['f1'] }], questions: [] } }), { status: 200 });
}) as unknown as typeof fetch;
let idn = 0;
const newId = (): string => `id-${String(++idn)}`;
const now = (): string => NOW;
const templates = [DEFAULT_TEMPLATE];
const getIdToken = (): string => 'fake-id-token';
const nothing = (): void => undefined;

const wait = async (ms = 20): Promise<void> => {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
};
const press = async (element: Element): Promise<void> => {
  await act(async () => { fireEvent.click(element); await new Promise((r) => setTimeout(r, 20)); });
};
const card = () => within(screen.getByRole('region', { name: 'Grounds' }));

const open = async (draft: SectionDraft): Promise<() => SectionDraft> => {
  const { store, rows } = fakeStore([record({ id: 'd1' }, matterOf(draft))]);
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={templates}
    relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001" fetchImpl={model}
    now={now} newId={newId} onRelayCall={nothing} onClose={nothing} />);
  await wait();
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(screen.getByRole('button', { name: 'Edit sections' }));
  return () => (rows.get('d1')?.body as MatterBodyV1).sections.grounds as SectionDraft;
};
const choose = async (rev: number): Promise<void> => {
  const shown = card().queryByRole('combobox', { name: 'Revision' });
  if (shown === null) await press(card().getByRole('button', { name: 'Earlier versions' }));
  await act(async () => {
    fireEvent.change(card().getByRole('combobox', { name: 'Revision' }), { target: { value: String(rev) } });
    await new Promise((r) => setTimeout(r, 20));
  });
};

afterEach(() => {
  cleanup();
  resetPendingParagraphEdits();
  window.localStorage.clear();
});

describe('the oldest version, chosen again and edited by hand', () => {
  it('is still kept with the typed words after a new draft of the section', async () => {
    const stored = await open(grounds(MAX_REVISIONS));
    await choose(1);
    await press(card().getByRole('button', { name: 'Edit' }));
    fireEvent.change(card().getByRole('textbox', { name: 'Paragraph text' }), { target: { value: MINE } });
    await press(card().getByRole('button', { name: 'Save' }));
    await press(card().getByRole('button', { name: /^Draft this section / }));
    await press(screen.getByRole('button', { name: 'Go ahead' }));
    await press(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await wait(1200);

    const texts = stored().revisions.map((revision) => revision.paragraphs[0]?.text);
    expect(texts).toContain(ANSWER);
    expect(texts).toContain(MINE);
    expect(stored().revisions).toHaveLength(MAX_REVISIONS);
  });
});

describe('a version chosen in a section that is out of date', () => {
  it('leaves it out of date, so a change in the case record still holds the download', async () => {
    const stored = await open(grounds(2, { status: 'stale', staleBecause: CASE_STALE_REASON }));
    await choose(1);
    await wait(1200);
    expect(stored().currentRev).toBe(1);
    expect(stored().status).toBe('stale');
    expect(stored().staleBecause).toBe(CASE_STALE_REASON);
  });
});
