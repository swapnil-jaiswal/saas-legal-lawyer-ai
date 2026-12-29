// A fact deleted by mistake and brought back leaves the section that was drafted from it as it was: approved, and not
// marked as if a fact had changed. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Fact, MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter, markStale } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { undoneFactDelete } from './undoFactDelete';

const fact = (id: string, text: string): Fact => ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW });
const SHOP = fact('a1', 'The shop stands in an invented lane.');
const FEE = fact('a2', 'A made-up fee was paid.');
const MATTER: MatterBodyV1 = { ...emptyMatter(), facts: [SHOP, FEE],
  sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'The shop stands in an invented lane.', factIds: ['a1', 'a2'], basis: 'records' }] }] } } };

afterEach(cleanup);

describe('Undo of a deleted fact and the sections drafted from it', () => {
  it('gives the approved section its status back on the page', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, MATTER as unknown as Record<string, unknown>)]);
    let n = 0;
    render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
      newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} />);
    const stored = (): MatterBodyV1 => rows.get('d1')?.body as unknown as MatterBodyV1;
    const step = (await screen.findAllByRole('button', { name: /Check facts and dates/ }))[0]!;
    if (step.getAttribute('aria-expanded') !== 'true') await userEvent.click(step);
    const facts = await screen.findByRole('list', { name: 'Facts' });
    await userEvent.click(within(facts).getAllByRole('button', { name: 'Delete' })[0]!);
    await waitFor(() => expect(stored().sections.facts?.status).toBe('stale'), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Undo delete' }));
    await waitFor(() => expect(stored().facts).toEqual(MATTER.facts), { timeout: 5000 });
    expect(stored().sections).toEqual(MATTER.sections);
  }, 20_000);

  const after = markStale({ ...MATTER, facts: [FEE] }, ['a1'], 'a fact changed');
  const deleted = { fact: SHOP, before: MATTER.sections, after };

  it('keeps the mark when another fact has changed since', () => {
    const other = { ...FEE, text: 'Another made-up fee was paid.' };
    expect(undoneFactDelete(deleted, { ...after, facts: [other] }, [SHOP, other])).toBeNull();
  });

  it('leaves a section alone that was drafted again since', () => {
    const again = { ...after.sections.facts!, status: 'drafted' as const, staleBecause: null };
    expect(undoneFactDelete(deleted, { ...after, sections: { facts: again } }, [SHOP, FEE])?.facts).toEqual(again);
  });

  it('clears the mark when a reading proposed the deleted words again before Undo', () => {
    const twin = { ...SHOP, id: 'a9', source: 'bare_facts' as const, status: 'proposed' as const, quote: 'q' };
    const read = { ...after, facts: [FEE, twin] };
    expect(undoneFactDelete(deleted, read, [SHOP, FEE])).toEqual(MATTER.sections);
  });

  it('is no undo when a fact is added, changed or deleted', () => {
    expect(undoneFactDelete(null, MATTER, [SHOP])).toBeNull();
    expect(undoneFactDelete(deleted, after, [])).toBeNull();
    expect(undoneFactDelete(deleted, after, [{ ...SHOP, text: 'x' }, FEE])).toBeNull();
  });
});
