// Typing in the Brief lets the readings that are only a hint rest on the settled draft, while the annexure references
// read the present draft at once, and the moment a stage that reads them is opened they read the draft as it stands,
// so no download or send is decided on an old result. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as Details from '@arzi/core/factDetails';
import type * as Consistency from '@arzi/core/consistency';
import type * as Annex from '@arzi/core/annexures';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const { seen, wrap } = vi.hoisted(() => {
  const seen = { gaps: [] as string[], contradictions: [] as string[], annexureRefs: [] as string[] };
  const wrap = <A extends unknown[], R>(list: string[], pick: (args: A) => string, fn: (...args: A) => R) =>
    (...args: A): R => { list.push(pick(args)); return fn(...args); };
  return { seen, wrap };
});
vi.mock('@arzi/core/factDetails', async (original) => {
  const real = await original<typeof Details>();
  return { ...real, detailGaps: wrap(seen.gaps, (args) => (args[0] as { notes: string }).notes, real.detailGaps) };
});
vi.mock('@arzi/core/consistency', async (original) => {
  const real = await original<typeof Consistency>();
  return { ...real, findContradictions: wrap(seen.contradictions, (args) => (args[0] as MatterBodyV1).bareFacts,
    real.findContradictions) };
});
vi.mock('@arzi/core/annexures', async (original) => {
  const real = await original<typeof Annex>();
  return { ...real, annexureReferences: wrap(seen.annexureRefs, (args) => (args[0] as MatterBodyV1).bareFacts,
    real.annexureReferences) };
});

const now = (): string => NOW;
let made = 0;
const nextId = (): string => `id-${made += 1}`;
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

const body = (): MatterBodyV1 => {
  const paragraphs = [
    { id: 'p1', text: 'On 3 March 2025 the order was passed.', factIds: ['f1'], basis: null },
    { id: 'p2', text: 'The notice was served on 4 March 2025.', factIds: ['f1'], basis: null },
  ];
  return {
    ...emptyMatter(), bareFacts: 'A first line.',
    facts: [{ id: 'f1', text: 'The order was passed on 3 March 2025 at Example Town.', source: 'advocate',
      status: 'confirmed', quote: null, createdAt: NOW }],
    chronology: [{ id: 'c1', date: '2025-03-03', dateText: '3 March 2025', event: 'Order passed',
      factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' }],
    annexures: [{ id: 'a1', label: 'Annexure A-1', description: 'Order', date: null, attached: false, scanned: false }],
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] } },
  };
};

afterEach(cleanup);

describe('MatterWorkspace: the checks rest while typing, and read the present draft when a stage opens', () => {
  it('runs none of the three checks letter by letter, then reads the newest words on Check and download', async () => {
    const fake = fakeStore([record({ id: 'd1' }, body() as unknown as Record<string, unknown>)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = await screen.findByLabelText('Bare facts');
    await waitFor(() => expect(seen.annexureRefs.length).toBeGreaterThan(0));
    seen.gaps.length = 0; seen.contradictions.length = 0; seen.annexureRefs.length = 0;
    fireEvent.change(box, { target: { value: 'A first line and a letter' } });
    expect(seen.gaps).toEqual([]);
    expect(seen.contradictions).toEqual([]);
    // The annexure references are not held: the list shows and saves the present words at once.
    expect(seen.annexureRefs.at(-1)).toBe('A first line and a letter');
    // After a pause the checks run on the settled words.
    await waitFor(() => expect(seen.contradictions.at(-1)).toBe('A first line and a letter'));
    // A letter and the Check stage at once: the checks read the words as they stand at the stage.
    seen.gaps.length = 0; seen.contradictions.length = 0; seen.annexureRefs.length = 0;
    fireEvent.change(box, { target: { value: 'A first line and another letter' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    expect(seen.contradictions.at(-1)).toBe('A first line and another letter');
    expect(seen.annexureRefs.at(-1)).toBe('A first line and another letter');
    expect(seen.gaps.at(-1)).toBe('A first line and another letter');
  }, 20000);
});
