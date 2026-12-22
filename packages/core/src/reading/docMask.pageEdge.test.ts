// A name split by a page edge after another party's name. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

describe('a page edge after another party name', () => {
  it('hides the split name whole across the page edge', () => {
    const map = mapOf(['सोरविल कोशेल', 'मीरेल टंडाकर']);
    const pages = [
      { ref: { n: 1 }, status: 'read' as const, text: 'नोटिस सोरविल कोशेल और मीरेल\nपृष्ठ १२' },
      { ref: { n: 2 }, status: 'read' as const, text: 'टंडाकर ने उत्तर दिया।' },
    ];
    const out = maskDocument({ pages } as never, map, []);
    const sent = out.pages.map((page) => page.text).join('\n');
    expect(sent).not.toMatch(/(?<![\p{L}\p{M}])मीरेल(?![\p{L}\p{M}])/u);
    expect(sent).not.toMatch(/(?<![\p{L}\p{M}])टंडाकर(?![\p{L}\p{M}])/u);
    expect(out.unmaskedHits).toEqual([]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });
});
