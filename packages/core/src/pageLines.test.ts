// Page lines: page numbers, continuation lines and short running titles in one rule.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, findUnmasked, mask } from './masking'
import { isPageLine, replacePageLines } from './pageLines'
import { maskDocument } from './reading/docMask'
import type { ReadDocument, ReadPage } from './reading/contract'

const PAGE_LINES = [
  '12', '[12]', '- 12 -', 'Page 3 of 9', 'Page No. 12', 'p. 12', 'p 12',
  '१२', 'पृष्ठ 12', 'पृष्ठ १२', 'पृष्ठ संख्या 12', 'पेज 12',
  'Contd... 12', 'Contd. 12', 'contd',
  'WRIT PETITION NO 5',
] as const
const PARTY = 'Mirel Tandakar'
const map = buildMaskMap([PARTY])
const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'paper.pdf', source: 'pdf', pages })
const textOfAll = (masked: ReturnType<typeof maskDocument>): string => masked.pages.map((one) => one.text).join('\n')

describe('isPageLine', () => {
  it.each(PAGE_LINES)('recognises %s', (line) => {
    expect(isPageLine(line)).toBe(true)
  })

  it.each([
    'Mirel signed the deed.',
    'Tandakar is a village nearby.',
    '12 witnesses were heard.',
    'Page 3 of the judgment is missing.',
    'Contd proceedings later.',
    'grounds',
  ])('leaves ordinary prose alone: %s', (line) => {
    expect(isPageLine(line)).toBe(false)
  })

  it('replaces each page line in a text and keeps its line breaks', () => {
    expect(replacePageLines('heard Mirel\nपृष्ठ 12\nTandakar in court')).toBe('heard Mirel\n \nTandakar in court')
  })
})

describe('the final check across a page line', () => {
  it.each(PAGE_LINES)('recognises the name across %s', (line) => {
    const text = `heard Mirel\n${line}\nTandakar in court`
    expect(findUnmasked(mask(text, map), map)).toContain(PARTY)
  })
})

describe('maskDocument across page edges', () => {
  it.each(PAGE_LINES)('reads a name across a trailing %s', (line) => {
    const masked = maskDocument(docOf(
      page(1, `Notice was issued to Mirel\n${line}`),
      page(2, 'Tandakar of Chandpur in the year 2018.'),
    ), map, [])
    const all = textOfAll(masked)
    expect(all).not.toContain('Mirel')
    expect(all).not.toContain('Tandakar')
    expect(masked.unmaskedHits).toEqual([])
  })

  it.each(PAGE_LINES)('reads a name across a leading %s', (line) => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Mirel'),
      page(2, `${line}\nTandakar of Chandpur in the year 2018.`),
    ), map, [])
    const all = textOfAll(masked)
    expect(all).not.toContain('Mirel')
    expect(all).not.toContain('Tandakar')
    expect(masked.unmaskedHits).toEqual([])
  })

  it.each(PAGE_LINES)('reports a name split by %s inside a page', (line) => {
    const masked = maskDocument(docOf(page(1, `heard Mirel\n${line}\nTandakar in court`)), map, [])
    expect(masked.unmaskedHits).toContain(PARTY)
  })
})

describe('a Hindi line is no running title', () => {
  const HINDI = 'राम कुमार'
  const hindiMap = buildMaskMap([HINDI])
  it.each(['धारा 482 CRPC के अंतर्गत', 'श्री [[PARTY_2]] बनाम राज्य'])('does not read "%s" as a page line', (line) => {
    expect(isPageLine(line)).toBe(false)
  })
  it.each([
    ['यह याचिका राम', 'धारा 482 CRPC के अंतर्गत', 'कुमार कॉलोनी निवासी द्वारा प्रस्तुत है'],
    ['यह याचिका राम', 'श्री [[PARTY_2]] बनाम राज्य', 'कुमार कॉलोनी निवासी द्वारा प्रस्तुत है'],
  ])('keeps the final check quiet for a name split by an ordinary Hindi line: %s / %s / %s', (a, b, c) => {
    const text = `${a}\n${b}\n${c}`
    expect(findUnmasked(mask(text, hindiMap), hindiMap)).toEqual([])
  })
  it('still finds a Hindi name split by a Hindi page line', () => {
    const text = 'यह याचिका राम\nपृष्ठ संख्या 12\nकुमार कॉलोनी निवासी द्वारा प्रस्तुत है'
    expect(findUnmasked(mask(text, hindiMap), hindiMap)).toContain(HINDI)
  })
})

describe('page lines are read in linear time', () => {
  const SPACES = ' '.repeat(50_000)
  it.each([`Contd${SPACES}x`, `12${SPACES}x`, `-${SPACES}x`, `(${SPACES}12${SPACES}x`, `Page 3${SPACES}of${SPACES}x`])(
    'answers quickly for a long run of spaces (%#)', (line) => {
      const started = performance.now()
      expect(isPageLine(line)).toBe(false)
      expect(performance.now() - started).toBeLessThan(500)
    })
})
