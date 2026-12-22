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
