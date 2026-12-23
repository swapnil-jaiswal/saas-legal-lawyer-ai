// Long texts with no citation marker: the quotation index still reads every sentence and quotation of the paragraph,
// so its step count must grow with the length. Counted in steps only, the same counter as quotations.table.test.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { citeOccurrences, indexDraftQuotations, quotationIndexVisits } from './checks';
import type { DraftQuotation } from './checks';

// Invented sentences. The first unit holds two closed quotation marks and no citation; the second holds neither.
const QUOTED_UNIT = 'The Court held "Notice is required before dismissal." The landlords\' view was “A dismissal without notice is void.” The Court agreed. ';
const PLAIN_UNIT = 'The Court agreed that notice was needed. The appeal was heard in full. ';
const QUOTES_PER_UNIT = 2;
const SIZES = [1_000, 2_000, 4_000];
// Doubling the text may take at most a little over twice the steps (a linear index takes about 2, a rescan about 4).
const DOUBLE_GROWTH_LIMIT = 2.5;

const stepsOf = (text: string): { steps: number; spans: readonly DraftQuotation[] } => {
  quotationIndexVisits.reset();
  quotationIndexVisits.enabled = true;
  const index = indexDraftQuotations(text);
  const steps = quotationIndexVisits.steps;
  quotationIndexVisits.reset();
  return { steps, spans: index.spans };
};

const expectNoCitationLinear = (unit: string, quotesPerUnit: number): void => {
  const runs = SIZES.map((units) => {
    const text = unit.repeat(units);
    const counted = stepsOf(text);
    // Nothing is flagged: no citation is read, and every quotation is closed, well formed and found once.
    expect(citeOccurrences([{ id: 'p1', text, factIds: [], basis: null }])).toEqual([]);
    expect(counted.spans.length).toBe(units * quotesPerUnit);
    expect(counted.spans.every((span) => span.unclosed !== true && span.orphan !== true && span.words >= 2)).toBe(true);
    return { units, steps: counted.steps };
  });
  expect(runs[0]?.steps, 'loop steps are counted').toBeGreaterThan(0);
  for (let at = 1; at < runs.length; at += 1) {
    const previous = runs[at - 1] as { units: number; steps: number };
    const current = runs[at] as { units: number; steps: number };
    const ratio = current.steps / previous.steps;
    const measured = `${current.units} sentences took ${current.steps} steps (${ratio.toFixed(2)} times the`
      + ` ${previous.steps} steps of ${previous.units})`;
    expect(ratio, measured).toBeLessThanOrEqual(DOUBLE_GROWTH_LIMIT);
  }
};

describe('quotation speed guard on long text with no citation (PR 95)', () => {
  afterEach(() => {
    quotationIndexVisits.reset();
  });

  it('steps grow in line with the length for sentences and quotation marks with no citation', () => {
    expectNoCitationLinear(QUOTED_UNIT, QUOTES_PER_UNIT);
  });

  it('steps grow in line with the length for text with neither quotation marks nor citation', () => {
    expectNoCitationLinear(PLAIN_UNIT, 0);
  });
});
