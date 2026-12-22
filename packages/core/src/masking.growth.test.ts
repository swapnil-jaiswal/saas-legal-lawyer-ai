// A map with many entries costs one pass over the text, not one pass for each entry: mask() and findUnmasked()
// are timed at n and at 2n entries in a long running text and the time at 2n is compared with the time at n.
// Invented names and numbers only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking';
import type { MaskEntry, MaskMap } from './masking';

const PARTIES = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' }];

const mapWith = (count: number): MaskMap => {
  const base = buildMaskMapFromParties(PARTIES);
  const entries: MaskEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    entries.push({ original: String(100000000000 + i * 7919), token: `[[PARTY_${String(i + 2)}]]`, hidden: true });
  }
  return { entries: [...base.entries, ...entries] };
};

const LONG_TEXT = (() => {
  const parts: string[] = ['The petition of Zorvan Quillfeather was listed before the Court on 4 May 2021.\n'];
  let written = parts[0]!.length;
  let turn = 0;
  while (written < 40000) {
    // Every fortieth paragraph carries a registered number; the rest is running prose about invented people.
    const piece = turn % 40 === 0 && turn < 400
      ? `The account ${String(100000000000 + (turn % 20) * 7919 * 37)} was read to Smt. Mirel Tandakar and the register entry signed by Shri Kelvar Morvek was proved.\n`
      : `The tenant is Imran\nKhan and he paid rent to Smt. Mirel Tandakar on 4 May 2021 before Judge Rovan Selk in Court No. 3.\n- 2 -\n`;
    parts.push(piece);
    written += piece.length;
    turn += 1;
  }
  return parts.join('').slice(0, 40000);
})();

const bestOf = (runs: number, work: () => void): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    work();
    best = Math.min(best, performance.now() - started);
  }
  return best;
};

describe('mask and check many entries in a long text', () => {
  it('mask() grows with the number of entries, not per entry over the whole text', () => {
    expect(LONG_TEXT.length).toBe(40000);
    const once = mapWith(1500);
    const twice = mapWith(3000);
    expect(once.entries.length).toBe(1501);
    expect(twice.entries.length).toBe(3001);
    const masked = mask(LONG_TEXT, twice);
    expect(masked).not.toBe(LONG_TEXT);
    expect(masked).toContain('[[PARTY_1]]');
    expect(masked).not.toContain('Zorvan Quillfeather');
    expect(unmask(masked, twice)).toBe(LONG_TEXT);

    mask(LONG_TEXT, twice);
    const t1 = bestOf(3, () => { mask(LONG_TEXT, once); });
    const t2 = bestOf(3, () => { mask(LONG_TEXT, twice); });
    expect(t2).toBeLessThan(5000);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
  }, 20000);

  it('findUnmasked() grows with the number of entries, not per entry over the whole text', () => {
    const once = mapWith(1500);
    const twice = mapWith(3000);
    const masked = mask(LONG_TEXT, twice);
    expect(findUnmasked(masked, twice)).toEqual([]);
    expect(findUnmasked(`The tenant is Zorvan Quillfeather.`, twice)).toContain('Zorvan Quillfeather');

    findUnmasked(masked, twice);
    const t1 = bestOf(3, () => { findUnmasked(masked, once); });
    const t2 = bestOf(3, () => { findUnmasked(masked, twice); });
    expect(t2).toBeLessThan(5000);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
  }, 20000);
});
