// A short registered name at one page edge beside the rest of a longer registered name at the next. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (first: string, second: string) => ({
  pages: [
    { ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: first },
    { ref: { kind: 'page' as const, n: 2 }, status: 'read' as const, text: second },
  ],
});

const sentText = (out: ReturnType<typeof maskDocument>): string => out.pages.map((page) => page.text).join('\n');

describe('a hidden short name at a page edge beside the rest of a longer name', () => {
  it('replaces the short token and the remaining words by the longer name token', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('The notice went to Asrin Dev', 'Polkar filed the suit.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_2]]',
      '[[PARTY_2]] filed the suit.',
    ]);
    for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
  });

  it('replaces the first words of the longer name and the short token the other way round', () => {
    const map = mapOf(['Asrin Dev Polkar', 'Polkar']);
    const out = maskDocument(docOf('The notice went to Asrin Dev', 'Polkar filed the suit.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]]',
      '[[PARTY_1]] filed the suit.',
    ]);
  });

  it('uses the longer alias token when the longer name is an alias of the short name party', () => {
    const map = buildMaskMapFromParties([{ id: 'p1', role: 'petitioner', order: 1, name: 'Asrin Dev',
      aliases: ['Asrin Dev Polkar'], description: '' }] as never);
    const out = maskDocument(docOf('The notice went to Asrin Dev', 'Polkar filed the suit.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(sentText(out)).not.toMatch(/Polkar/i);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]]',
      '[[PARTY_1]] filed the suit.',
    ]);
  });

  it('reads a line that is only a token as body at the page end', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('The matter is listed.\nAsrin Dev', 'Polkar filed the suit.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The matter is listed.\n[[PARTY_2]]',
      '[[PARTY_2]] filed the suit.',
    ]);
  });

  it('keeps trailing spaces after the token and still replaces it', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('The notice went to Asrin Dev   ', 'Polkar filed the suit.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_2]]   ',
      '[[PARTY_2]] filed the suit.',
    ]);
  });
});

describe('a page edge that does not complete a longer registered name', () => {
  it('keeps the short token and the next words when a full stop follows the token', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('The notice went to Asrin Dev.', 'Polkar Road was sealed.') as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]].',
      'Polkar Road was sealed.',
    ]);
  });

  it('does not match a longer word that merely begins with the remaining word', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('The notice went to Asrin Dev', 'Polkars lived there.') as never, map, []);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]]',
      'Polkars lived there.',
    ]);
  });

  it('does not treat an initial alone as the short name or the remaining words', () => {
    const map = mapOf(['R. Velmora', 'R.']);
    const out = maskDocument(docOf('Notice went to R.', 'Velmora signed the deed.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_2]]',
      'Velmora signed the deed.',
    ]);
  });
});
