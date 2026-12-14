// FX1: docMask hardening. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties, mask } from '../masking'
import type { ReadDocument, ReadPage } from './contract'
import { maskDocument, maskQuestion, surnameWords } from './docMask'

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'judgment.pdf', source: 'pdf', pages })
const NAME = 'Harbans Tolwalkar'
const map = buildMaskMap([NAME])

describe('B: a surname with a joined ending or plural in pages', () => {
  const HINDI = buildMaskMap(['हरबंस टोलवालकर'])
  it.each([
    ['Tolwalkarji', 'Tolwalkarji', map],
    ['टोलवालकरजी', 'टोलवालकरजी', HINDI],
    ['the Tolwalkars', 'Tolwalkars', map],
    ['Tolwalkar-ji', 'Tolwalkar-ji', map],
    ['Tolwalkar\u00adji', 'Tolwalkar\u00adji', map],
  ])('offers the whole word in %s, and hiding it masks it', (text, offered, register) => {
    const masked = maskDocument(docOf(page(1, `${text} signed.`)), register, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual([offered])
    const hidden = maskDocument(docOf(page(1, `${text} signed.`)), register, [offered])
    expect(hidden.pages[0]?.text).not.toContain('Tolwalkar')
    expect(hidden.pages[0]?.text).not.toContain('टोलवालकर')
    expect(hidden.unmaskedHits).toEqual([])
  })

  it('hides a full name whose surname carries a joined ending across a page seam', () => {
    const masked = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Tolwalkarji of Chandpur in the year 2018.'),
    ), map, [])
    expect(masked.pages[0]?.text).toBe('Notice was issued to [[PARTY_1]]')
    expect(masked.pages[1]?.text).toBe('[[PARTY_1]]ji of Chandpur in the year 2018.')
    expect(masked.unmaskedHits).toEqual([])
    const plural = maskDocument(docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Tolwalkars of Chandpur in the year 2018.'),
    ), map, [])
    expect(plural.pages[0]?.text).toBe('Notice was issued to [[PARTY_1]]')
    expect(plural.pages[1]?.text).toBe('[[PARTY_1]]s of Chandpur in the year 2018.')
    expect(plural.unmaskedHits).toEqual([])
  })
})

describe('D: short names and joined question words', () => {
  it('offers a two letter name of the register on a page and lets it be hidden', () => {
    const short = buildMaskMap(['Om Behl'])
    const masked = maskDocument(docOf(page(1, 'Om filed. Behl replied.')), short, [])
    expect(surnameWords(masked.pages, masked.map)).toEqual(['Om', 'Behl'])
    const hidden = maskDocument(docOf(page(1, 'Om filed. Behl replied.')), short, ['Om', 'Behl'])
    expect(hidden.pages[0]?.text).toBe('[[PARTY_2]] filed. [[PARTY_3]] replied.')
    expect(hidden.unmaskedHits).toEqual([])
  })

  it.each(['\u200b', '\u200c', '\u200d', '\u2060', '\u00ad', '-'])(
    'finds a surname with %s inside it in a question', (glue) => {
      const out = maskQuestion(`What did Tol${glue}walkar say?`, map)
      expect(out.text).toBe('What did [[PARTY_1]] say?')
      expect(out.doubtful).toEqual([])
      expect(out.replaced).toBe(true)
    })
})

describe('A: docMask numbering after alias tokens', () => {
  it('numbers a document word past the alias token too', () => {
    const parties = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }])
    expect(parties.entries.filter((e) => e.original === 'Qoshelle').map((e) => e.token))
      .toEqual(['[[PARTY_1]]', '[[PARTY_2]]'])
    const out = maskDocument(docOf(page(1, 'At Qutubpur Kalan.')), parties, ['Qutubpur Kalan'])
    expect(out.map.entries.find((e) => e.original === 'Qutubpur Kalan')?.token).toBe('[[PARTY_3]]')
  })

  it('masks a document page with the alias token for a father surname', () => {
    const parties = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }])
    const out = maskDocument(docOf(page(1, 'S/o Balmir Qoshelle appeared.')), parties, [])
    expect(out.pages[0]?.text).toBe('S/o Balmir [[PARTY_2]] appeared.')
    expect(mask(out.pages[0]?.text ?? '', out.map)).toBe(out.pages[0]?.text)
  })

  it('masks a hidden number of the document in every spacing and reports nothing', () => {
    const out = maskDocument(docOf(page(1, 'Call 24110-12345 now.')), buildMaskMap([]), ['24110 12345'])
    expect(out.pages[0]?.text).toBe('Call [[PARTY_1]] now.')
    expect(out.unmaskedHits).toEqual([])
  })
})
