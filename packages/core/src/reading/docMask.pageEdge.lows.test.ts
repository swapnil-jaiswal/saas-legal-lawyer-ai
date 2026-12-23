// Page edges with a full stop between the name's words, a one-word middle page and CRLF line ends. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, unmask } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (pages: string[]) => ({
  pages: pages.map((text, index) => ({
    ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text,
  })),
});

const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![\\p{L}\\p{M}])`, 'iu').test(text);

describe('a full stop between the words of a name at a page edge', () => {
  it('hides both halves and leaves the full stop after the token', () => {
    const map = mapOf(['Zorvan Quillfeather']);
    const out = maskDocument(docOf(['Notice went to Zorvan.', 'Quillfeather was heard.']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]].',
      '[[PARTY_1]] was heard.',
    ]);
    for (const page of out.pages) {
      expect(hasWord(page.text, 'Zorvan')).toBe(false);
      expect(hasWord(page.text, 'Quillfeather')).toBe(false);
      expect(findUnmasked(page.text, map)).toEqual([]);
    }
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('Notice went to Zorvan Quillfeather.');
  });

  it('keeps the full stop when a footer line follows the page body', () => {
    const map = mapOf(['Zorvan Quillfeather']);
    const out = maskDocument(docOf(['Notice went to Zorvan.\n12', 'Quillfeather was heard.']) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages[0]?.text).toBe('Notice went to [[PARTY_1]].\n12');
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('Notice went to Zorvan Quillfeather.\n12');
  });
});

describe('a name that runs over three pages with a one-word middle page', () => {
  it('hides the three parts of the name with the party token', () => {
    const map = mapOf(['Zorvan Quillfeather Bhandari']);
    const out = maskDocument(docOf([
      'Notice went to Zorvan',
      'Quillfeather',
      'Bhandari was heard.',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]',
      '[[PARTY_1]]',
      '[[PARTY_1]] was heard.',
    ]);
    for (const page of out.pages) {
      for (const word of ['Zorvan', 'Quillfeather', 'Bhandari']) expect(hasWord(page.text, word)).toBe(false);
      expect(findUnmasked(page.text, map)).toEqual([]);
    }
  });

  it('reads the one-word middle page across its page furniture', () => {
    const map = mapOf(['Zorvan Quillfeather Bhandari']);
    const out = maskDocument(docOf([
      'Notice went to Zorvan\n12',
      'Quillfeather\n12',
      'Bhandari was heard.',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]\n12',
      '[[PARTY_1]]\n12',
      '[[PARTY_1]] was heard.',
    ]);
  });

  it('keeps the punctuation that follows the one-word middle page', () => {
    const map = mapOf(['Zorvan Quillfeather Bhandari']);
    const out = maskDocument(docOf([
      'Notice went to Zorvan',
      'Quillfeather,',
      'Bhandari was heard.',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]',
      '[[PARTY_1]],',
      '[[PARTY_1]] was heard.',
    ]);
  });
});

describe('CRLF line ends at a page edge', () => {
  it('keeps both characters of the line end around a split name', () => {
    const map = mapOf(['Zorvan Quillfeather']);
    const out = maskDocument(docOf([
      'Notice went to Zorvan\r\n12\r\n',
      'Quillfeather was heard.\r\n',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]\r\n12\r\n',
      '[[PARTY_1]] was heard.\r\n',
    ]);
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('Notice went to Zorvan Quillfeather\r\n12\r\n');
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Zorvan Quillfeather was heard.\r\n');
  });

  it('joins a short name and the rest of a longer one across CRLF ends', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf([
      'The notice went to Asrin Dev\r\n12\r\n',
      'Polkar filed the suit.\r\n',
    ]) as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_2]]\r\n12\r\n',
      '[[PARTY_2]] filed the suit.\r\n',
    ]);
  });
});
