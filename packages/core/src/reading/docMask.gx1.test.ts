// GX1: a page seam beside an alias, a one-word alias cut at a seam and a surname cut across a seam.
// Every name here is invented.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties, unmask } from '../masking'
import type { ReadDocument, ReadPage } from './contract'
import { maskDocument, surnameWords } from './docMask'

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'judgment.pdf', source: 'pdf', pages })
const aliasMap = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }])
const ALT = '[[PARTY_2]]'
const NAME_MAP = buildMaskMap(['Harbans Tolwalkar'])

describe('B: an alias token reads the page beside it at a seam', () => {
  it('uses the second token when the given name ends the page before', () => {
    const out = maskDocument(docOf(page(2, 'S/o Balmir'), page(3, 'Qoshelle came.')), aliasMap, [])
    expect(out.pages[0]?.text).toBe('S/o Balmir')
    expect(out.pages[1]?.text).toBe(`${ALT} came.`)
    expect(out.unmaskedHits).toEqual([])
    expect(unmask(out.pages[1]?.text ?? '', out.map)).toBe('Qoshelle came.')
  })

  it('uses the second token when the given name starts the page after', () => {
    const out = maskDocument(docOf(page(1, 'S/o Balmir signed as Qoshelle,'), page(2, 'Balmir came.')), aliasMap, [])
    expect(out.pages[0]?.text).toBe(`S/o Balmir signed as ${ALT},`)
    expect(out.unmaskedHits).toEqual([])
  })

  it('reads past a blank page and a page number at the seam', () => {
    const blank = maskDocument(docOf(page(1, 'S/o Balmir'), page(2, ''), page(3, 'Qoshelle came.')), aliasMap, [])
    expect(blank.pages[2]?.text).toBe(`${ALT} came.`)
    const numbered = maskDocument(docOf(
      page(1, 'S/o Balmir\nPage 1 of 4'),
      page(2, '- 2 -\nQoshelle came.'),
    ), aliasMap, [])
    expect(numbered.pages[1]?.text).toBe(`- 2 -\n${ALT} came.`)
    expect(numbered.unmaskedHits).toEqual([])
  })

  it('keeps the client token for the given name of the client over a seam', () => {
    const out = maskDocument(docOf(page(1, 'S/o Tavrin'), page(2, 'Qoshelle came.')), aliasMap, [])
    expect(out.pages[1]?.text).toBe('[[PARTY_1]] came.')
  })
})

describe('B: a one-word alias cut by a hyphen at a page seam', () => {
  it('is masked with the alias token on both pages', () => {
    const out = maskDocument(docOf(page(1, 'S/o Balmir Qosh-'), page(2, 'elle signed.')), aliasMap, [])
    expect(out.pages[0]?.text).toBe(`S/o Balmir ${ALT}`)
    expect(out.pages[1]?.text).toBe(`${ALT} signed.`)
    expect(out.unmaskedHits).toEqual([])
    expect(out.pages.map((one) => unmask(one.text, out.map))).toEqual(['S/o Balmir Qoshelle', 'Qoshelle signed.'])
  })

  it('is refused by the guard when a cut has no hyphen and cannot be masked', () => {
    const out = maskDocument(docOf(page(1, 'S/o Balmir Qosh'), page(2, 'elle signed.')), aliasMap, [])
    expect(out.pages[0]?.text).toBe('S/o Balmir Qosh')
    expect(out.pages[1]?.text).toBe('elle signed.')
    expect(out.unmaskedHits).toContain('Qoshelle')
  })

  it('hides a cut in a one-word registered party name too', () => {
    const single = buildMaskMap(['Tolwalkar'])
    const out = maskDocument(docOf(page(1, 'Mr Tolwal-'), page(2, 'kar left.')), single, [])
    expect(out.pages[0]?.text).toBe('Mr [[PARTY_1]]')
    expect(out.pages[1]?.text).toBe('[[PARTY_1]] left.')
    expect(out.unmaskedHits).toEqual([])
  })
})

describe('B: a surname cut by a hyphen across a page seam is offered', () => {
  it('offers the joined surname with its joined ending', () => {
    const out = maskDocument(docOf(page(1, 'Mr Tolwal-'), page(2, 'karji left')), NAME_MAP, [])
    expect(out.unmaskedHits).toEqual([])
    expect(surnameWords(out.pages, out.map)).toEqual(['Tolwalkarji'])
  })

  it('does not offer a surname wholly inside one page as a seam word', () => {
    const out = maskDocument(docOf(page(1, 'Mr Tolwalkar left'), page(2, 'Tolwalkarji came.')), NAME_MAP, [])
    expect(surnameWords(out.pages, out.map)).toEqual(['Tolwalkar', 'Tolwalkarji'])
  })
})
