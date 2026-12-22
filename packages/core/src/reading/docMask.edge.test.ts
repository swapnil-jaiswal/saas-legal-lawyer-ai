// S1-4 MASK: attacks on the masker and the splitter. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties, unmask } from '../masking'
import { maskDocument, pickPartForQuestion, planParts } from './docMask'
import type { MaskedPage, ReadDocument } from './contract'

const readDoc = (...texts: string[]): ReadDocument => ({ name: 'reply.pdf', source: 'pdf',
  pages: texts.map((text, index) => ({ ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text })) })

const page = (n: number, text: string): MaskedPage => ({ ref: { kind: 'page', n }, text })

describe('maskDocument: the extended map', () => {
  it('numbers a document word past every token of the map, even a sparse one', () => {
    const map = { entries: [{ original: 'Tarun Belwalkar', token: '[[PARTY_1]]' }, { original: 'Kesar Devi', token: '[[PARTY_7]]' }] }
    const out = maskDocument(readDoc('Office at Qutubpur Kalan.'), map, ['Qutubpur Kalan', 'Naya Bazar'])
    const tokens = out.map.entries.filter((e) => e.original === 'Qutubpur Kalan' || e.original === 'Naya Bazar').map((e) => e.token)
    expect(tokens).toEqual(['[[PARTY_8]]', '[[PARTY_9]]'])
    expect(new Set(out.map.entries.map((e) => e.token)).size).toBe(out.map.entries.length)
  })

  it('carries the relatives and hidden words of the register map into the numbering', () => {
    const map = buildMaskMapFromParties([
      { id: 'a', name: 'Tarun Belwalkar', aliases: [], order: 1 },
      { id: 'b', name: 'Kesar Devi w/o Rovan Selk', aliases: [], order: 2 },
      { id: 'c', name: 'Zentapur Vidyalaya', aliases: [], order: 3, hidden: true },
    ])
    const highest = Math.max(...map.entries.map((e) => Number(/PARTY_(\d+)/.exec(e.token)?.[1] ?? 0)))
    const out = maskDocument(readDoc('The school at Qutubpur Kalan.'), map, ['Qutubpur Kalan'])
    const added = out.map.entries.find((e) => e.original === 'Qutubpur Kalan')
    expect(added?.token).toBe(`[[PARTY_${String(highest + 1)}]]`)
  })

  it('does not add a document word the register already holds, in any spelling or case', () => {
    const map = buildMaskMap(['Tarun Belwalkar'])
    const out = maskDocument(readDoc('Tarun Belwalkar came.'), map, ['tarun   BELWALKAR', 'Tarun Belwalkar', 'Tarun'])
    expect(out.map.entries).toHaveLength(2)
    expect(out.map.entries[1]?.original).toBe('Tarun')
  })

  it('adds one entry for two spellings of one document word', () => {
    const out = maskDocument(readDoc('At Qutubpur Kalan.'), buildMaskMap([]), ['Qutubpur Kalan', 'qutubpur   kalan', ' Qutubpur Kalan '])
    expect(out.map.entries).toHaveLength(1)
    expect(out.pages[0]?.text).toBe('At [[PARTY_1]].')
  })

  it('leaves the map it was given and its entries exactly as they were', () => {
    const map = buildMaskMapFromParties([{ id: 'a', name: 'Tarun Belwalkar', aliases: ['Tarun'], order: 1 }])
    const before = JSON.stringify(map)
    const entriesBefore = [...map.entries]
    maskDocument(readDoc('Tarun Belwalkar and Tarun.'), map, ['Qutubpur Kalan'])
    expect(JSON.stringify(map)).toBe(before)
    expect(map.entries).toEqual(entriesBefore)
    // The map holds the party name, the alias and the alias's own token, and no document word was added to it.
    expect(map.entries).toHaveLength(3)
  })

  it('unmasks every document word back to what the advocate typed', () => {
    const out = maskDocument(readDoc('Office at Qutubpur Kalan, not Qutubpur Kalani.'),
      buildMaskMap(['Tarun Belwalkar']), ['Qutubpur Kalan'])
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe('Office at Qutubpur Kalan, not Qutubpur Kalani.')
  })
})

describe('maskDocument: word boundaries and the guard', () => {
  it('never masks a document word inside a longer word', () => {
    const out = maskDocument(readDoc('Qutubpur, Qutubpuri, Kalana and Kalan.'), buildMaskMap([]), ['Qutubpur', 'Kalan'])
    expect(out.pages[0]?.text).toBe('[[PARTY_1]], Qutubpuri, Kalana and [[PARTY_2]].')
    expect(out.unmaskedHits).toEqual([])
  })

  it('does not mask a document word inside a token it stands beside', () => {
    const out = maskDocument(readDoc('The rent was paid by Tarun Belwalkar at Qutubpur.'), buildMaskMap(['Tarun Belwalkar']), ['Qutubpur'])
    expect(out.pages[0]?.text).toBe('The rent was paid by [[PARTY_1]] at [[PARTY_2]].')
  })

  it('reports a register name the masker could not reach, so nothing is sent', () => {
    // A page number line cut into the name: the masker keeps the words apart, the guard reads them together.
    const out = maskDocument(readDoc('Paid to Tarun\n- page 2 -\nBelwalkar in cash.'), buildMaskMap(['Tarun Belwalkar']), [])
    expect(out.unmaskedHits).toContain('Tarun Belwalkar')
  })

  it('reports a document word the masker could not join across a page number line, so nothing is sent', () => {
    const out = maskDocument(readDoc('Office at Qutubpur\n- 3 -\nKalan.'), buildMaskMap([]), ['Qutubpur Kalan'])
    expect(out.unmaskedHits).toEqual(['Qutubpur Kalan'])
  })

  it('reports a document word cut at a line end by a hyphen, so nothing is sent', () => {
    const out = maskDocument(readDoc('Office at Qutub-\npur Kalan.'), buildMaskMap([]), ['Qutubpur Kalan'])
    expect(out.unmaskedHits).toEqual(['Qutubpur Kalan'])
  })

  it('masks a document word that holds a register name whole, and reports nothing', () => {
    const out = maskDocument(readDoc('At Qutubpur Kalan came Qutubpur.'), buildMaskMap(['Qutubpur']), ['Qutubpur Kalan'])
    expect(out.pages[0]?.text).toBe('At [[PARTY_2]] came [[PARTY_1]].')
    expect(out.unmaskedHits).toEqual([])
  })

  it('sends nothing when there is nothing read', () => {
    const out = maskDocument({ name: 'scan.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'scanned', text: '' },
      { ref: { kind: 'page', n: 2 }, status: 'unreadable', text: 'Tarun Belwalkar' },
    ] }, buildMaskMap(['Tarun Belwalkar']), ['Qutubpur Kalan'])
    expect(out.pages).toEqual([])
    expect(out.unmaskedHits).toEqual([])
    // The map still carries the document word, so the caller can unmask a result that names it.
    expect(out.map.entries.map((e) => e.original)).toEqual(['Tarun Belwalkar', 'Qutubpur Kalan'])
  })

  it('drops a document word that is not text instead of throwing', () => {
    const words = ['', '   ', null as unknown as string, 7 as unknown as string, 'Qutubpur Kalan']
    const out = maskDocument(readDoc('At Qutubpur Kalan.'), buildMaskMap([]), words)
    expect(out.map.entries).toHaveLength(1)
    expect(out.pages[0]?.text).toBe('At [[PARTY_1]].')
  })

  it('does not throw on a page whose text was lost in damaged data', () => {
    const damaged = { name: 'odd.pdf', source: 'pdf' as const, pages: [
      { ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: undefined as unknown as string },
    ] }
    const out = maskDocument(damaged, buildMaskMap(['Tarun Belwalkar']), ['Qutubpur Kalan'])
    expect(out.pages).toEqual([{ ref: { kind: 'page', n: 1 }, text: '' }])
    expect(out.unmaskedHits).toEqual([])
  })
})

describe('planParts: edges', () => {
  it('never makes an empty part for an empty page', () => {
    const r = planParts([page(1, ''), page(2, 'abc')], 3)
    expect(r).toEqual({ ok: true, parts: [[page(1, ''), page(2, 'abc')]] })
  })

  it('fits a page of exactly the limit and refuses one character more', () => {
    expect(planParts([page(1, 'abcd')], 4)).toEqual({ ok: true, parts: [[page(1, 'abcd')]] })
    expect(planParts([page(1, 'abcde')], 4)).toEqual({ ok: false, reason: 'page_too_long', fitsPages: 0, longPage: 1 })
  })

  it('says how many leading pages fit before a page that is too long', () => {
    expect(planParts([page(1, 'ab'), page(2, 'cd'), page(3, 'x'.repeat(30))], 10))
      .toEqual({ ok: false, reason: 'page_too_long', fitsPages: 2, longPage: 3 })
  })

  it('refuses a page too long even when the parts are spent, and names it rather than the part count', () => {
    const pages = [...Array.from({ length: 8 }, (_, i) => page(i + 1, 'aaaa')), page(9, 'y'.repeat(9))]
    expect(planParts(pages, 4)).toEqual({ ok: false, reason: 'page_too_long', fitsPages: 8, longPage: 9 })
  })

  it('counts the leading pages that fit in eight parts when the pages are of different sizes', () => {
    // Four single page parts, then two short pages a part: eight parts hold 4 + 8 = 12 pages of 14.
    const pages = [page(1, 'aaaa'), page(2, 'aaaa'), page(3, 'aaaa'), page(4, 'aaaa'),
      page(5, 'bb'), page(6, 'bb'), page(7, 'bb'), page(8, 'bb'), page(9, 'bb'), page(10, 'bb'),
      page(11, 'bb'), page(12, 'bb'), page(13, 'bb'), page(14, 'bb')]
    expect(planParts(pages, 4)).toEqual({ ok: false, reason: 'too_many_parts', fitsPages: 12 })
  })

  it('refuses everything when the limit is no usable number', () => {
    expect(planParts([page(1, 'a')], Number.NaN)).toEqual({ ok: false, reason: 'page_too_long', fitsPages: 0, longPage: 1 })
  })
})

describe('pickPartForQuestion: edges', () => {
  const parts = [[page(1, 'The notice notice notice was served.')], [page(2, 'Lease deed and rent receipt.')]]

  it('does not let one repeated word outweigh two answered words', () => {
    expect(pickPartForQuestion(parts, 'notice lease deed')).toBe(1)
  })

  it('ignores tokens and words shorter than three letters', () => {
    expect(pickPartForQuestion(parts, 'PARTY in of')).toBe(0)
    expect(pickPartForQuestion([], 'notice')).toBe(0)
  })

  it('folds case and finds a word beside punctuation', () => {
    expect(pickPartForQuestion(parts, 'Where is the LEASE, deed?')).toBe(1)
  })

  it('picks 0 on a tie between two parts', () => {
    const even = [[page(1, 'notice here')], [page(2, 'notice there')]]
    expect(pickPartForQuestion(even, 'notice')).toBe(0)
  })
})
