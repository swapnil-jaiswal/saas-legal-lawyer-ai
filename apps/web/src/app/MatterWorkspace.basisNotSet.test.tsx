// Choosing "not set" on a Facts paragraph in the workspace card stays an explicit choice beside a draft-wide basis:
// the card shows not set, the stored paragraph keeps the choice apart from an untouched one, and Check and download
// stops the Word file.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph, Party, SectionDraft } from '@arzi/core/matter';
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
const section = (sectionId: SectionDraft['sectionId'], paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), parties, oneBasis: 'records',
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts' as const,
    status: 'confirmed' as const, quote: null, createdAt: NOW }],
  sections: {
    facts: section('facts', [{ id: 'f1', text: 'The order was passed without notice.', factIds: ['f1'], basis: null }]),
    verification: section('verification', [{ id: 'v1', text: 'I verify the above is true.', factIds: [], basis: 'personal_knowledge' }]),
  },
});
const relay = (async () => new Response(JSON.stringify({ error: { code: 'not_found', message: 'x', retryable: false } }),
  { status: 404 })) as unknown as typeof fetch;
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;

let rows: Map<string, DraftRecord>;
const mount = () => {
  const fake = fakeStore([record({ id: 'd1', docType: 'petition' }, matter())]);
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

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); });

describe('choosing not set on a paragraph beside a draft-wide basis', () => {
  it('shows not set on the card and stops Check and download', async () => {
    mount();
    await wait();
    await press(screen.getByRole('tab', { name: 'Draft' }));
    await press(screen.getByRole('button', { name: 'Edit sections' }));
    const card = within(screen.getByRole('region', { name: 'Facts' }));
    const select = card.getByRole('combobox', { name: 'Basis of verification' }) as HTMLSelectElement;
    expect(select.value).toBe('records');
    await act(async () => {
      fireEvent.change(select, { target: { value: '' } });
      await new Promise((r) => setTimeout(r, 20));
    });
    await wait(1100);
    expect(revisionInForce(stored().sections.facts)?.paragraphs[0]?.basis).toBeNull();
    expect(select.value).toBe('');
    await press(screen.getByRole('tab', { name: 'Check and download' }));
    const download = screen.getByRole('button', { name: 'Download Word file' }) as HTMLButtonElement;
    expect(download).toBeDisabled();
  });
});
