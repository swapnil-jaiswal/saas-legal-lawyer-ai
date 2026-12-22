// S1-4 MASK: must turn green. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
import { maskDocument, pickPartForQuestion, planParts } from './docMask'
import type { MaskedPage, ReadDocument } from './contract'

const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Tarun Belwalkar denies the lease. Office at Qutubpur Kalan.' },
  { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
  { ref: { kind: 'page', n: 3 }, status: 'read', text: 'The rent was paid by Tarun Belwalkar.' },
] }

describe('maskDocument', () => {
  it('masks register names and the words hidden for this document, and leaves out pages not read', () => {
    const out = maskDocument(doc, buildMaskMap(['Tarun Belwalkar']), ['Qutubpur Kalan'])
    expect(out.pages.map((p) => p.ref.n)).toEqual([1, 3])
    const all = out.pages.map((p) => p.text).join('\n')
    expect(all).not.toContain('Tarun')
    expect(all).not.toContain('Belwalkar')
    expect(all).not.toContain('Qutubpur')
    expect(out.pages[1]?.text).toMatch(/^The rent was paid by \[\[PARTY_\d+\]\]\.$/)
  })
  it('returns a map that unmasks the document words too, and does not change the map it was given', () => {
    const map = buildMaskMap(['Tarun Belwalkar'])
    const before = JSON.stringify(map)
    const out = maskDocument(doc, map, ['Qutubpur Kalan'])
    expect(JSON.stringify(map)).toBe(before)
    expect(out.map.entries.some((e) => e.original === 'Qutubpur Kalan')).toBe(true)
  })
  it('ignores empty and white space document words', () => {
    const out = maskDocument(doc, buildMaskMap([]), ['', '   '])
    expect(out.pages[0]?.text).toBe(doc.pages[0]?.text)
  })
})

const page = (n: number, chars: number): MaskedPage => ({ ref: { kind: 'page', n }, text: 'a'.repeat(chars) })

describe('planParts', () => {
  it('keeps everything in one part when it fits', () => {
    const r = planParts([page(1, 10), page(2, 10)], 20)
    expect(r).toEqual({ ok: true, parts: [[page(1, 10), page(2, 10)]] })
  })
  it('splits at page boundaries, in order, never splitting a page', () => {
    const r = planParts([page(1, 10), page(2, 10), page(3, 5)], 15)
    expect(r).toEqual({ ok: true, parts: [[page(1, 10)], [page(2, 10), page(3, 5)]] })
  })
  it('refuses a single page longer than a part', () => {
    expect(planParts([page(1, 30)], 20)).toEqual({ ok: false, reason: 'page_too_long', fitsPages: 0, longPage: 1 })
  })
  it('refuses more than 8 parts and says how many pages would fit', () => {
    const pages = Array.from({ length: 10 }, (_, i) => page(i + 1, 10))
    expect(planParts(pages, 10)).toEqual({ ok: false, reason: 'too_many_parts', fitsPages: 8 })
  })
  it('gives no parts for no pages as a refusal of nothing to send', () => {
    expect(planParts([], 10)).toEqual({ ok: true, parts: [] })
  })
})

describe('pickPartForQuestion', () => {
  const parts = [[{ ref: { kind: 'page' as const, n: 1 }, text: 'The lease deed and rent.' }],
    [{ ref: { kind: 'page' as const, n: 2 }, text: 'The eviction notice was served. Notice dated later.' }]]
  it('picks the part sharing most question words, case folded', () => {
    expect(pickPartForQuestion(parts, 'When was the NOTICE served?')).toBe(1)
  })
  it('picks 0 on a tie, on no shared word and on an empty question', () => {
    expect(pickPartForQuestion(parts, 'the')).toBe(0)
    expect(pickPartForQuestion(parts, 'zebra')).toBe(0)
    expect(pickPartForQuestion(parts, '')).toBe(0)
  })
})
