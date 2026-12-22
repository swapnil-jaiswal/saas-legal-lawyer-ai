// A page that holds many thousands of hidden names is read without deepening the call stack. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, unmask } from '../masking'
import { maskDocument } from './docMask'

const PARTIES = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Polkar', aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Asrin Dev', aliases: [], description: '' },
]
const docOf = (...pages: string[]): unknown =>
  ({ pages: pages.map((text, i) => ({ ref: { kind: 'page', n: i + 1 }, status: 'read', text })) })

describe('maskDocument on a page with many hidden names', () => {
  it('hides 6,000 names on one page, reads the next page and restores both exactly', () => {
    const map = buildMaskMapFromParties(PARTIES as never)
    const first = Array.from({ length: 6000 }, (_, i) => (i % 2 === 0 ? 'Mirel Polkar met' : 'Asrin Dev met')).join(' ')
      + ' met.'
    const second = 'The court rose.'
    const out = maskDocument(docOf(first, second) as never, map, [])
    expect(out.pages[0]?.text).not.toContain('Mirel')
    expect(out.pages[0]?.text.match(/\[\[PARTY_\d+\]\]/gu)?.length).toBeGreaterThanOrEqual(6000)
    expect(out.unmaskedHits).toEqual([])
    expect(unmask(out.pages[0]?.text ?? '', out.map as never)).toBe(first)
    expect(unmask(out.pages[1]?.text ?? '', out.map as never)).toBe(second)
  })
})
