// Page lines: page numbers, continuation lines and short running titles in one rule.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, findUnmasked, mask } from './masking'
import { isPageLine, isPageNumberLine, isRunningTitle, replacePageLines } from './pageLines'
import { maskDocument } from './reading/docMask'
import type { ReadDocument, ReadPage } from './reading/contract'

const PAGE_LINES = [
  '12', '[12]', '- 12 -', 'Page 3 of 9', 'Page No. 12', 'p. 12', 'p 12',
  '१२', 'पृष्ठ 12', 'पृष्ठ १२', 'पृष्ठ संख्या 12', 'पेज 12',
  'Contd... 12', 'Contd. 12', 'contd',
  'पृष्ठ सं. 12', 'पृष्ठ-12', 'पृष्ठ: 12', 'पृ. 12', 'पेज नं. 12', 'क्रमशः', 'Page 12.', 'Page: 12', 'Contd on page 12',
  'p.t.o.', 'P.T.O.',
  'WRIT PETITION NO 5',
] as const
const PARTY = 'Mirel Tandakar'
const map = buildMaskMap([PARTY])
const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'paper.pdf', source: 'pdf', pages })
const textOfAll = (masked: ReturnType<typeof maskDocument>): string => masked.pages.map((one) => one.text).join('\n')
// A name split at a page edge is either hidden whole (neither half left) or reported, so the reading is refused.
const hiddenOrRefused = (masked: ReturnType<typeof maskDocument>, halves: readonly RegExp[] = [/mirel/iu, /tandakar/iu],
  party: string = PARTY): boolean => {
  const all = textOfAll(masked)
  return masked.unmaskedHits.includes(party) || halves.every((half) => !half.test(all))
}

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
    expect(replacePageLines('heard Mirel\nपृष्ठ 12\nTandakar in court', true)).toBe('heard Mirel\n \nTandakar in court')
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
    expect(hiddenOrRefused(masked)).toBe(true)
  })

  it.each(PAGE_LINES)('reads a name across a leading %s', (line) => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Mirel'),
      page(2, `${line}\nTandakar of Chandpur in the year 2018.`),
    ), map, [])
    expect(hiddenOrRefused(masked)).toBe(true)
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

describe('a name split at a page end stays hidden or refused', () => {
  it('with a capital half and a Hindi page line', () => {
    const masked = maskDocument(docOf(page(1, 'Notice was issued to\nMIREL\nपृष्ठ 12'), page(2, 'TANDAKAR of Chandpur in 2018.')), map, [])
    expect(hiddenOrRefused(masked)).toBe(true)
  })
  it('with a continuation line and a capital half at the top of the next page', () => {
    const masked = maskDocument(docOf(page(1, 'Notice was issued to Mirel'), page(2, 'Contd... 2\nTANDAKAR\nof Chandpur in 2018.')), map, [])
    expect(hiddenOrRefused(masked)).toBe(true)
  })
  // Known gap, as on main: the first half sits next to a registered party's token and is not read as part of a name.
  it.fails('in Hindi with a second registered party', () => {
    const hindiParty = 'मीरेल टंडाकर'
    const hindiMap = buildMaskMap(['सोरविल कोशेल', hindiParty])
    const masked = maskDocument(docOf(page(1, 'नोटिस सोरविल कोशेल और मीरेल\nपृष्ठ १२'), page(2, 'टंडाकर ने उत्तर दिया।')), hindiMap, [])
    expect(hiddenOrRefused(masked, [/मीरेल/u, /टंडाकर/u], hindiParty)).toBe(true)
  })
  it('in one text across a page word and a capital title', () => {
    const text = 'heard MIREL\nपृष्ठ 12\nTANDAKAR\nin court'
    expect(findUnmasked(mask(text, map), map)).toContain(PARTY)
  })
})

describe('the page-line rule on its own', () => {
  it('keeps ordinary capital headings as running titles only', () => {
    expect(isPageNumberLine('PRAYER')).toBe(false)
    expect(isRunningTitle('PRAYER')).toBe(true)
    expect(isPageNumberLine('पृष्ठ 12')).toBe(true)
  })
  it('reads no line over 80 characters', () => {
    expect(isPageLine(`${'A'.repeat(81)}`)).toBe(false)
  })
  it('replaces page number lines alone or with titles', () => {
    expect(replacePageLines('a\n12\nPRAYER\nb', false)).toBe('a\n \nPRAYER\nb')
    expect(replacePageLines('a\n12\nPRAYER\nb', true)).toBe('a\n \n \nb')
  })
})
