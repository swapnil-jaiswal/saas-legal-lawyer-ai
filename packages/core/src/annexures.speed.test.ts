// H5: a very large draft (300 paragraphs, 60 annexures, 40 parties, 80 dates, 50 authorities). The annexure scan
// runs over every text the workspace sends and every printed text on every change to the matter, so it is the cost
// of one keystroke and of the annexure check before download. One matcher per template reads every label together;
// its fixed words before the number are matched once, and only the differing number words stand in a choice.
// Invented names only; every citation is put together from parts.
import { describe, expect, it } from 'vitest';
import { annexureReferences, checkAnnexures } from './annexures';
import { formatNumber } from './numbering';
import { makeMatter, SHAPE, type Shape } from './annexures.speedFixture';

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

describe('the annexure scan of a very large draft', () => {
  it('costs one keystroke less than 100 ms: the scan over 300 paragraphs and 60 annexures', () => {
    const { matter, labelOf } = makeMatter(20310501, SHAPE);
    // One pass its own: the workspace reads this list on every change to the matter, so it is what a key typed costs.
    const elapsed = bestOf(3, () => annexureReferences(matter, labelOf));
    expect(annexureReferences(matter, labelOf).length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  }, 30000);

  it('costs the annexure check less than 3 s on a draft that names its annexures densely', () => {
    const dense: Shape = { ...SHAPE, mentions: 80 };
    const { matter, template } = makeMatter(20310502, dense);
    const elapsed = bestOf(2, () => checkAnnexures(matter, template, formatNumber));
    expect(checkAnnexures(matter, template, formatNumber).items.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(3000);
  }, 60000);
});
