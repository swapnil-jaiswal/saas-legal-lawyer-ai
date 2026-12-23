// An unread prefix word before a split name's last words refuses the paper, and a short prefix of punctuation or a
// numbered paragraph before the last words still hides the name with its token and the prefix beside it. Invented
// names only.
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

describe('a numbered paragraph or a sentence stop before the last words of a split name', () => {
  const cases: { label: string; names: string[]; pages: string[]; expected: string[] }[] = [
    {
      label: 'three pages before a numbered paragraph', names: ['Asrin Dev Rao'],
      pages: ['The clerk met Asrin', 'Dev', '2. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '2. [[PARTY_1]] said no.'],
    },
    {
      label: 'three pages before a numbered paragraph and a title', names: ['Asrin Dev Rao'],
      pages: ['The clerk met Asrin', 'Dev', '2. Dr. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '2. Dr. [[PARTY_1]] said no.'],
    },
    {
      label: 'four pages before a numbered paragraph and a title', names: ['Asrin Dev Polkar Rao'],
      pages: ['The clerk met Asrin', 'Dev', 'Polkar', '2. Dr. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]]', '2. Dr. [[PARTY_1]] said no.'],
    },
    {
      label: 'Hindi pages before a numbered paragraph and a title', names: ['मिरेल देव राव'],
      pages: ['सूचना मिरेल', 'देव', '2. डॉ. राव ने कहा।'],
      expected: ['सूचना [[PARTY_1]]', '[[PARTY_1]]', '2. डॉ. [[PARTY_1]] ने कहा।'],
    },
    {
      label: 'three pages before a title', names: ['Asrin Dev Rao'],
      pages: ['The clerk met Asrin', 'Dev', '. Dr. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '. Dr. [[PARTY_1]] said no.'],
    },
    {
      label: 'four pages before a title', names: ['Asrin Dev Polkar Rao'],
      pages: ['The clerk met Asrin', 'Dev', 'Polkar', '. Dr. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '[[PARTY_1]]', '. Dr. [[PARTY_1]] said no.'],
    },
    {
      label: 'Hindi danda before a title', names: ['मिरेल देव राव'],
      pages: ['सूचना मिरेल', 'देव', '। डॉ. राव ने कहा।'],
      expected: ['सूचना [[PARTY_1]]', '[[PARTY_1]]', '। डॉ. [[PARTY_1]] ने कहा।'],
    },
    {
      label: 'three pages before plain words', names: ['Asrin Dev Rao'],
      pages: ['The clerk met Asrin', 'Dev', '. Rao said no.'],
      expected: ['The clerk met [[PARTY_1]]', '[[PARTY_1]]', '. [[PARTY_1]] said no.'],
    },
  ];
  for (const { label, names, pages, expected } of cases) {
    it(`hides the name with its token and keeps the stop beside it: ${label}`, () => {
      const out = maskDocument(docOf(pages) as never, mapOf(names), []);
      expect(out.pages.map((page) => page.text)).toEqual(expected);
      expect(out.unmaskedHits).toEqual([]);
      expect(refused(out, names)).toBe(false);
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
