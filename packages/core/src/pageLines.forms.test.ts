// Page line forms between the two halves of a name. Invented names only.
import { describe, expect, it } from 'vitest';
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
    it(`reports the whole name, never one half alone, around "${line}"`, () => {
      const text = `heard Mirel\n${line}\nTandakar in court`;
      const hidden = mask(text, map);
      const hasMirel = /(?<![\p{L}\p{M}])Mirel(?![\p{L}\p{M}])/u.test(hidden);
      const hasTandakar = /(?<![\p{L}\p{M}])Tandakar(?![\p{L}\p{M}])/u.test(hidden);
      // Both halves stay in the text as typed and the guard reports the whole name, so the request is refused.
      expect(hasMirel && hasTandakar).toBe(true);
      expect(findUnmasked(hidden, map)).toContain('Mirel Tandakar');
    });
  }
});
