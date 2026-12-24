// Undo of a paragraph applies to the newest body, so a save in another section made in the same turn is kept.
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

let rows: Map<string, DraftRecord>;
const mount = () => {
  const fake = fakeStore([record({ id: 'd1' }, matter())]);
  rows = fake.rows;
  return render(
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={templates}
      relayBaseUrl="https://relay.example.com" getIdToken={getIdToken} accountKey="sub-0001"
      fetchImpl={relay} now={now} newId={newId} onRelayCall={noRelayCall} onClose={noRelayCall} />,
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

describe('Undo of a paragraph after another section was saved', () => {
  it('keeps the other section\'s saved words when Undo follows that save in the same turn', async () => {
    mount();
    await openDraft('Reading view');

    // Save in Grounds: its Undo is offered on the paper.
    await press(sheetRegion('Grounds').getByRole('button', { name: /^Edit paragraph/ }));
    fireEvent.change(boxIn('Grounds'), { target: { value: 'My own ground.' } });
    await press(sheetRegion('Grounds').getByRole('button', { name: 'Save' }));
    expect(sheetRegion('Grounds').getByText('My own ground.')).toBeTruthy();

    // Save in Facts, and press Grounds' Undo before the screen renders the Facts save.
    await press(sheetRegion('Facts').getByRole('button', { name: /^Edit paragraph/ }));
    fireEvent.change(boxIn('Facts'), { target: { value: 'My own facts.' } });
    const factsSave = sheetRegion('Facts').getByRole('button', { name: 'Save' });
    await act(async () => {
      factsSave.click();
      // Still the same turn: the screen has not rendered the Facts save yet.
      sheetRegion('Grounds').getByRole('button', { name: /^Undo/ }).click();
      await new Promise((r) => setTimeout(r, 20));
    });
    await wait(1100);

    // Grounds is back to its stored wording, and the Facts save is not lost.
    expect(stored().sections.grounds ? revisionInForce(stored().sections.grounds)?.paragraphs[0]?.text : null)
      .toBe(GROUNDS_P1);
    expect(stored().sections.facts ? revisionInForce(stored().sections.facts)?.paragraphs[0]?.text : null)
      .toBe('My own facts.');
  });
});
