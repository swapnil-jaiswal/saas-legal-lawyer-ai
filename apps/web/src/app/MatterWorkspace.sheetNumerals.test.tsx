// The hearing sheet of a Hindi draft with Devanagari numerals shows the same numbers as the paper. Invented only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

afterEach(cleanup);

const matter: MatterBodyV1 = { ...emptyMatter(), draftLanguage: 'hi', draftNumerals: 'devanagari',
  sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'f1', text: 'The shop stands in an invented lane.', factIds: [], basis: 'records' }] }] },
  prayer: { sectionId: 'prayer', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'Quash it, see {{para:f1}}.', factIds: [], basis: null }] }] } } };

describe('hearing sheet numerals', () => {
  it('shows the paragraph number of a Devanagari draft as the paper prints it', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented writ' }, matter)]);
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 }));
    let n = 0;
    render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={fetchImpl as unknown as typeof fetch} now={() => NOW} newId={() => `id-${++n}`}
      onRelayCall={() => undefined} onClose={() => undefined} draftTools={['hearing_sheet']} />);
    fireEvent.click(await screen.findByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hearing sheet' }));
    expect(screen.getByTestId('draft-tool')).toHaveTextContent('१');
    expect(screen.getByTestId('draft-tool')).not.toHaveTextContent('see 1');
  }, 20_000);
});
