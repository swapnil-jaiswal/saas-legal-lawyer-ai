// "New paper from this case": Facts and List of dates are ticked at the start, and what is carried over arrives
// already confirmed (confirmed in the earlier paper), not put to the advocate to confirm again. Invented data only.
import { describe, expect, it } from 'vitest';
import type { ChronologyEntry, Fact, MatterBodyV1 } from './matter';
import { emptyMatter } from './matterOps';
import { carryOffers } from './newPaper';
import { carryFacts } from './newPaperFacts';

const fact: Fact = { id: 'f1', text: 'Fact f1.', source: 'bare_facts', status: 'confirmed', quote: 'the shop',
  createdAt: '2031-03-01T10:00:00.000Z' };
const row: ChronologyEntry = { id: 'c1', date: '2031-01-09', dateText: '9 January 2031', event: 'The shop was sealed.',
  factIds: ['f1'], annexureId: null, quote: 'sealed', status: 'confirmed' };
const SOURCE: MatterBodyV1 = { ...emptyMatter(), facts: [fact], chronology: [row] };

describe('carried facts and list of dates', () => {
  it('are ticked at the start while other offers are not', () => {
    const offers = carryOffers(SOURCE);
    expect(offers.find((one) => one.key === 'facts')).toMatchObject({ ticked: true, count: 1 });
    expect(offers.find((one) => one.key === 'chronology')).toMatchObject({ ticked: true, count: 1 });
    expect(offers.find((one) => one.key === 'bare_facts')).toMatchObject({ ticked: false });
  });
  it('arrive confirmed, so the advocate is not asked to confirm them again', () => {
    const { facts, chronology } = carryFacts({ source: SOURCE, picks: { facts: true, chronology: true } });
    expect(facts[0]).toMatchObject({ status: 'confirmed', carriedFrom: 'earlier_paper' });
    expect(chronology[0]).toMatchObject({ status: 'confirmed', carriedFrom: 'earlier_paper' });
  });
});
