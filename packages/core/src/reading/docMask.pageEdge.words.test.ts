// A short registered name at a page edge beside the rest of a longer one: the words the token replaced are read from
// the original page. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, unmask } from '../masking';
import { maskDocument } from './docMask';

const mapOf = (names: string[]): ReturnType<typeof buildMaskMapFromParties> => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never);

const docOf = (...texts: string[]) => ({
  pages: texts.map((text, index) => ({ ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text })),
});

const expectClean = (out: ReturnType<typeof maskDocument>, map: ReturnType<typeof mapOf>): void => {
  expect(out.unmaskedHits).toEqual([]);
  for (const page of out.pages) expect(findUnmasked(page.text, map)).toEqual([]);
};

const maskOfInitialLeft = (): ReturnType<typeof maskDocument> => {
  const map = mapOf(['R. Velmora', 'R.']);
  const out = maskDocument(docOf('Notice went to R.', 'Velmora signed the deed.') as never, map, []);
  expectClean(out, map);
  return out;
};

const maskOfInitialRight = (): ReturnType<typeof maskDocument> => {
  const map = mapOf(['Velmora R.', 'R.']);
  const out = maskDocument(docOf('Notice went to Velmora', 'R. signed the deed.') as never, map, []);
  expectClean(out, map);
  return out;
};

describe('a short name and the rest of a longer name at a page edge', () => {
  it('keeps the words of another party whose surname matches the alias', () => {
    const map = buildMaskMapFromParties([
      { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Polkar', aliases: ['Polkar'], description: '' },
      { id: 'p2', role: 'petitioner', order: 2, name: 'Asrin Polkar', aliases: [], description: '' },
    ] as never);
    const out = maskDocument(docOf('The order was signed by Asrin', 'Mirel Polkar was heard.') as never, map, []);
    expectClean(out, map);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The order was signed by Asrin',
      '[[PARTY_1]] was heard.',
    ]);
    expect(unmask(out.pages[1]?.text ?? '', map)).toBe('Mirel Polkar was heard.');
  });

  it('leaves a token that the paper typed itself exactly as typed', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const left = maskDocument(docOf('The notice went to [[PARTY_1]]', 'Polkar filed the suit.') as never, map, []);
    expect(left.unmaskedHits).toEqual([]);
    expect(left.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]]',
      'Polkar filed the suit.',
    ]);
    const mapAlias = mapOf(['Polkar', 'Asrin Dev Polkar']);
    const right = maskDocument(docOf('The notice went to Asrin Dev', '[[PARTY_1]] was heard.') as never, mapAlias, []);
    expect(right.unmaskedHits).toEqual([]);
    expect(right.pages.map((page) => page.text)).toEqual([
      'The notice went to Asrin Dev',
      '[[PARTY_1]] was heard.',
    ]);
  });

  it('reads a longer alias of one party at the edge', () => {
    const map = buildMaskMapFromParties([{ id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Polkar',
      aliases: ['Polkar'], description: '' }] as never);
    const out = maskDocument(docOf('The notice went to Mirel', 'Polkar was heard.') as never, map, []);
    expectClean(out, map);
    expect(out.pages.map((page) => page.text)).toEqual([
      'The notice went to [[PARTY_1]]',
      '[[PARTY_1]] was heard.',
    ]);
  });

  it('joins when two longer names share the first words and only one fits the other page', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar', 'Asrin Dev Quist']);
    const out = maskDocument(docOf('Notice went to Asrin Dev', 'Quist was heard.') as never, map, []);
    expectClean(out, map);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_3]]',
      '[[PARTY_3]] was heard.',
    ]);
  });

  it('leaves the pages alone when more than one longer name fits', () => {
    const map = mapOf(['Asrin', 'Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('Notice went to Asrin', 'Dev Polkar was heard.') as never, map, []);
    expect(out.unmaskedHits).toEqual([]);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]',
      'Dev Polkar was heard.',
    ]);
  });

  it('skips a Devanagari page number and a continuation line between the halves', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    for (const footer of ['पृष्ठ 12', 'Contd...']) {
      const out = maskDocument(docOf(`Notice went to Asrin Dev\n${footer}`, 'Polkar was heard.') as never, map, []);
      expectClean(out, map);
      expect(out.pages.map((page) => page.text)).toEqual([
        `Notice went to [[PARTY_2]]\n${footer}`,
        '[[PARTY_2]] was heard.',
      ]);
      const atStart = maskDocument(docOf('Notice went to Asrin Dev', `${footer}\nPolkar was heard.`) as never, map, []);
      expectClean(atStart, map);
      expect(atStart.pages.map((page) => page.text)).toEqual([
        'Notice went to [[PARTY_2]]',
        `${footer}\n[[PARTY_2]] was heard.`,
      ]);
    }
  });

  it('does not join across a header line that holds a capital name or a token', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const nameLine = maskDocument(docOf('Notice went to Asrin Dev', 'SHRI ASRIN DEV\nPolkar was heard.') as never, map, []);
    expect(nameLine.unmaskedHits).toEqual([]);
    expect(nameLine.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]',
      'SHRI [[PARTY_1]]\nPolkar was heard.',
    ]);
    const tokenLine = maskDocument(docOf('Notice went to Asrin Dev\nCONTD [[PARTY_1]]', 'Polkar was heard.') as never, map, []);
    expect(tokenLine.unmaskedHits).toEqual([]);
    expect(tokenLine.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_1]]\nCONTD [[PARTY_1]]',
      'Polkar was heard.',
    ]);
  });

  it('joins the halves in Devanagari across the page edge', () => {
    const map = mapOf(['मिरेल टंडाकर', 'मिरेल टंडाकर पोलकर']);
    const out = maskDocument(docOf('नोटिस मिरेल टंडाकर', 'पोलकर को सुना गया।') as never, map, []);
    expectClean(out, map);
    expect(out.pages.map((page) => page.text)).toEqual([
      'नोटिस [[PARTY_2]]',
      '[[PARTY_2]] को सुना गया।',
    ]);
  });

  it('joins the halves with a blank page between them', () => {
    const map = mapOf(['Asrin Dev', 'Asrin Dev Polkar']);
    const out = maskDocument(docOf('Notice went to Asrin Dev', '', 'Polkar was heard.') as never, map, []);
    expectClean(out, map);
    expect(out.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_2]]',
      '',
      '[[PARTY_2]] was heard.',
    ]);
  });

  it('does not join when only an initial stands on the page, in either direction', () => {
    const left = maskOfInitialLeft();
    expect(left.pages.map((page) => page.text)).toEqual([
      'Notice went to [[PARTY_2]]',
      'Velmora signed the deed.',
    ]);
    const right = maskOfInitialRight();
    expect(right.pages.map((page) => page.text)).toEqual([
      'Notice went to Velmora',
      '[[PARTY_2]] signed the deed.',
    ]);
  });
});
