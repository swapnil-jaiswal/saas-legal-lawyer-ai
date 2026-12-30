// A stored paragraph whose party mark is still in double brackets is shown as a hidden name, never resolved from the
// register as it stands now and never as raw code. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const party = (id: string, order: number, name: string): Party =>
  ({ id, role: 'petitioner', order, name, aliases: [], description: '' });
const section = (text: string): SectionDraft => ({ sectionId: 'facts', status: 'approved', currentRev: 1,
  staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: 'p-facts', text, factIds: [], basis: 'records' }] }] });
const draft = (text: string): MatterBodyV1 =>
  ({ ...emptyMatter(), parties: [party('a', 1, 'Zorvan Quillfeather'), party('b', 2, 'Mirel Tandakar')],
    sections: { facts: section(text) } });

const settle = async (ms = 100) => {
  await act(async () => { await new Promise((done) => setTimeout(done, ms)); });
};

describe('a party mark still in double brackets', () => {
  it('shows as a hidden name, never the party the register now numbers there and never raw code', async () => {
    const fake = fakeStore([record({ id: 'd1', title: 'Invented' },
      draft('[[PARTY_2]] paid the fee.') as unknown as Record<string, unknown>)]);
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => 'id-new'} onRelayCall={() => undefined} onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await settle();
    const shown = document.body.textContent ?? '';
    expect(shown).toContain('Hidden name 2 paid the fee.');
    expect(shown).not.toContain('[[PARTY_2]]');
    expect(shown).not.toContain('Mirel Tandakar paid the fee.');
  });

  it('shows a bare party_2 on screen as a hidden name, never a guessed party', async () => {
    const fake = fakeStore([record({ id: 'd1', title: 'Invented' },
      draft('party_2 paid the fee.') as unknown as Record<string, unknown>)]);
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => 'id-new'} onRelayCall={() => undefined} onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await settle();
    const shown = document.body.textContent ?? '';
    expect(shown).toContain('Hidden name 2 paid the fee.');
    expect(shown).not.toContain('Mirel Tandakar paid the fee.');
  });
});
