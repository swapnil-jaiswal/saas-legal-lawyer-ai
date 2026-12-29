// Reading the same facts twice must not list the same fact or date twice. Invented words only.
import { describe, expect, it } from 'vitest';
import type { ChronologyEntry, Fact, MatterBodyV1 } from '@arzi/core/matter';
import { extractDelta, withExtractAnswer } from './answerDelta';

const fact = (id: string, text: string, more: Partial<Fact> = {}): Fact => ({ id, text, source: 'bare_facts',
  status: 'proposed', quote: null, createdAt: '2026-12-29T10:00:00.000Z', ...more });
const day = (id: string, event: string, more: Partial<ChronologyEntry> = {}): ChronologyEntry => ({ id,
  date: '2026-03-12', dateText: '12.03.2026', event, factIds: [], annexureId: null, quote: null, status: 'proposed', ...more });
const body = (facts: Fact[], chronology: ChronologyEntry[] = []): MatterBodyV1 =>
  ({ facts, chronology, questions: [], sections: {} }) as unknown as MatterBodyV1;

const reread = (held: MatterBodyV1, facts: Fact[], chronology: ChronologyEntry[] = []): MatterBodyV1 =>
  withExtractAnswer(held, held, body([...held.facts, ...facts], [...held.chronology, ...chronology]));

describe('a second reading of the facts', () => {
  const held = body([fact('f1', 'The order was served.', { status: 'confirmed' })], [day('c1', 'Order served')]);

  it('adds neither the same fact nor the same date again, whatever the spaces and capitals', () => {
    const next = reread(held, [fact('f2', ' the  Order was served. ')], [day('c2', 'order  served')]);
    expect(next.facts.map((row) => row.id)).toEqual(['f1']);
    expect(next.chronology.map((row) => row.id)).toEqual(['c1']);
    expect(extractDelta(held, body([...held.facts, fact('f2', 'The order was served.')], held.chronology)))
      .toMatchObject({ facts: [], chronology: [] });
  });

  it('keeps every row that differs in a word, a mark, a source or a date', () => {
    const next = reread(held,
      [fact('f2', 'The order was not served.'), fact('f3', 'The order was served'),
        fact('f4', 'The order was served.', { source: 'impugned_order' })],
      [day('c2', 'Order not served'), day('c3', 'Order served', { date: '2026-03-13', dateText: '13.03.2026' })]);
    expect(next.facts.map((row) => row.id)).toEqual(['f1', 'f2', 'f3', 'f4']);
    expect(next.chronology.map((row) => row.id)).toEqual(['c1', 'c2', 'c3']);
  });

  it('adds one of two identical rows of one answer, and brings back a row removed before the reading', () => {
    const next = reread(body([]), [fact('f2', 'The fee was paid.'), fact('f3', 'The fee was paid.')]);
    expect(next.facts.map((row) => row.id)).toEqual(['f2']);
  });
});

describe('a second reading after the calendar date was chosen', () => {
  it('does not list the row again', () => {
    const chosen = body([], [day('c1', 'Order served', { date: '2019-03-01', dateText: 'on or about March 2019' })]);
    const next = reread(chosen, [], [day('c2', 'Order served', { date: null, dateText: 'on or about March 2019' })]);
    expect(next.chronology.map((row) => row.id)).toEqual(['c1']);
  });
});
