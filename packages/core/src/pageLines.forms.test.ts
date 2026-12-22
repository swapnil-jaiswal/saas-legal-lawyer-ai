// Page line forms between the two halves of a name. Invented names only.
import { describe, expect, it } from 'vitest';
import { performance } from 'node:perf_hooks';
import { buildMaskMapFromParties, findUnmasked, mask } from './masking';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const FORMS = [
  'Page 3 of 9', 'Page No. 12', 'Contd... 12', 'Contd. 12',
  'PAGE 3 OF 9', 'Page no 12', 'Contd 12',
] as const;

describe('a name split by a page line in more forms', () => {
  const map = mapOf(['Mirel Tandakar']);
  for (const line of FORMS) {
    it(`is hidden whole around "${line}"`, () => {
      const text = `heard Mirel\n${line}\nTandakar in court`;
      const hidden = mask(text, map);
      const hasMirel = /(?<![\p{L}\p{M}])Mirel(?![\p{L}\p{M}])/u.test(hidden);
      const hasTandakar = /(?<![\p{L}\p{M}])Tandakar(?![\p{L}\p{M}])/u.test(hidden);
      // Both halves stay hidden, or the guard reports the whole name and the request is refused.
      if (hasMirel || hasTandakar) expect(findUnmasked(hidden, map)).toContain('Mirel Tandakar');
      else expect(findUnmasked(hidden, map)).toEqual([]);
    });
  }
});

describe('a long run of spaces after a dash or a number', () => {
  it('finishes quickly', () => {
    const map = mapOf(['Mirel Tandakar']);
    const text = `\n-${' '.repeat(20000)}x`;
    const start = performance.now();
    mask(text, map);
    findUnmasked(text, map);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
