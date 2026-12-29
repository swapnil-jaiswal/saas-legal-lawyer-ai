// The draft-wide basis choice in the real workspace: it starts empty, saves the top-level choice without writing a
// paragraph basis, and changing it after approval marks the approved section stale for re-approval.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { revisionInForce } from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const section = (sectionId: SectionDraft['sectionId'], status: SectionDraft['status']): SectionDraft => ({
  sectionId, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'The order was passed without notice.', factIds: ['f1'], basis: null }] }],
});
const matter = (status: SectionDraft['status'] = 'drafted'): MatterBodyV1 => ({
  ...emptyMatter(), parties,
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: { facts: section('facts', status) },
});
const relay = (async () => new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }),
  { status: 404 })) as unknown as typeof fetch;
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;

let rows: Map<string, DraftRecord>;
const mount = (status: SectionDraft['status'] = 'drafted') => {
  const fake = fakeStore([record({ id: 'd1' }, matter(status))]);
  rows = fake.rows;
  return render(
    <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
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
const openCards = async (): Promise<void> => {
  await wait();
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(screen.getByRole('button', { name: 'Edit sections' }));
};
const draftSelect = () => screen.getByRole('combobox', { name: 'Basis for the whole draft' }) as HTMLSelectElement;

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); });

describe('The draft-wide basis choice in the Draft stage', () => {
  it('starts empty and saves the choice without writing a paragraph basis', async () => {
    mount();
    await openCards();
    expect(draftSelect().value).toBe('');
    await act(async () => {
      fireEvent.change(draftSelect(), { target: { value: 'records' } });
      await new Promise((r) => setTimeout(r, 20));
    });
    await wait(1100);
    expect(stored().oneBasis).toBe('records');
    const facts = stored().sections.facts;
    expect(revisionInForce(facts)?.paragraphs[0]?.basis).toBeNull();
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    expect(card.getByRole('combobox', { name: 'Basis of verification' })).toHaveValue('records');
    expect(screen.getByText('Verification will read: are true as per records')).toBeInTheDocument();
  });

  it('marks an approved section stale for re-approval when the draft-wide choice changes', async () => {
    mount('approved');
    await openCards();
    await act(async () => {
      fireEvent.change(draftSelect(), { target: { value: 'legal_advice' } });
      await new Promise((r) => setTimeout(r, 20));
    });
    await wait(1100);
    const facts = stored().sections.facts;
    expect(facts?.status).toBe('stale');
    expect(facts?.staleBecause).toBe('a basis changed');
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    expect(card.getByText('Stale')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });
});
