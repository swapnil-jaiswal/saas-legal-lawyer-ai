// An unread prefix word before a split name's last words refuses the paper, and a sentence stop between the
// middle words and the last words stops the join. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: readonly string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

const refused = (out: ReturnType<typeof maskDocument>, names: readonly string[]): boolean =>
  out.unmaskedHits.length > 0
  || out.pages.some((page) => findUnmasked(page.text, mapOf(names)).length > 0);

describe('a split name whose last page begins with an unread word before its last words', () => {
  const cases: { label: string; names: string[]; pages: string[] }[] = [
    { label: 'three initials', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', 'A. B. C. Rao said no.'] },
    { label: 'Dr. then three initials', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', 'Dr. A. B. C. Rao said no.'] },
    { label: 'Sh.', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', 'Sh. Rao said no.'] },
    { label: "Hon'ble", names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', "Hon'ble Rao said no."] },
    { label: 'four pages with three initials', names: ['Asrin Dev Polkar Rao'], pages: ['The clerk met Asrin', 'Dev', 'Polkar', 'A. B. C. Rao said no.'] },
  ];
  for (const { label, names, pages } of cases) {
    it(`refuses the paper after ${label}`, () => {
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(refused(out, names)).toBe(true);
    });
  }
});

describe('a sentence stop between the middle words and the last words', () => {
  const cases: { label: string; names: string[]; pages: string[] }[] = [
    { label: 'three pages before a title', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', '. Dr. Rao said no.'] },
    { label: 'four pages before a title', names: ['Asrin Dev Polkar Rao'], pages: ['The clerk met Asrin', 'Dev', 'Polkar', '. Dr. Rao said no.'] },
    { label: 'Hindi danda before a title', names: ['मिरेल देव राव'], pages: ['सूचना मिरेल', 'देव', '। डॉ. राव ने कहा।'] },
    { label: 'three pages before plain words', names: ['Asrin Dev Rao'], pages: ['The clerk met Asrin', 'Dev', '. Rao said no.'] },
  ];
  for (const { label, names, pages } of cases) {
    it(`does not join ${label}`, () => {
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(out.pages.map((page) => page.text)).toEqual(pages);
      expect(out.unmaskedHits).toEqual([]);
    });
  }
});

describe('ordinary pages opening with a title or initials keep going', () => {
  const prefixes = ['Dr.', 'Sh.', 'A. B. C.', "Hon'ble"];
  for (const prefix of prefixes) {
    it(`sends ordinary pages opening with ${prefix}`, () => {
      const names = ['Asrin Dev Rao'];
      const pages = ['The notice was served on the respondent.', 'Annexure P-3', `${prefix} Rao appeared and was heard.`];
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(out.unmaskedHits).toEqual([]);
      expect(out.pages.map((page) => page.text)).toEqual(pages);
    });
  }
});
