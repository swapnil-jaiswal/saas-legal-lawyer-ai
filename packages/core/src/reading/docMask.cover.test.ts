// Tests for masking follow-up questions, running titles and names running over pages. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties } from '../masking'
import { maskDocument, pickPartForQuestion } from './docMask'
import type { MaskedPage, ReadDocument } from './contract'

const page = (n: number, text: string) => ({ ref: { kind: 'page' as const, n }, status: 'read' as const, text })
const docOf = (...pages: ReturnType<typeof page>[]): ReadDocument => ({ name: 'paper.pdf', source: 'pdf', pages })
const mapOf = (names: string[]) => buildMaskMapFromParties(names.map((name, index) => ({
  id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
  description: '',
})) as never)
const part = (n: number, text: string): MaskedPage => ({ ref: { kind: 'page', n }, text })

describe('choosing the part a follow-up question is sent with', () => {
  const parts = [
    [part(1, 'Lease deed and rent receipt.')],
    [part(2, 'Notice served in May.')],
    [part(3, 'Notice served again.')],
  ]
  it('ignores words of two letters when scoring a part', () => {
    const asked = [
      [part(1, 'It is on the file.')],
      [part(2, 'The lease deed was signed.')],
    ]
    expect(pickPartForQuestion(asked, 'Is it on the lease?')).toBe(1)
  })
  it('does not read a token as a word of the page', () => {
    const withToken = [
      [part(1, '[[PARTY_1]] filed.')],
      [part(2, 'The lease deed was signed.')],
    ]
    expect(pickPartForQuestion(withToken, 'What did the party say?')).toBe(1)
  })
  it('chooses part 0 when two parts share the same top score', () => {
    expect(pickPartForQuestion(parts, 'When was the notice served?')).toBe(0)
  })
})

describe('a party name in a running title at a page edge', () => {
  it('masks the name in the running title and reports nothing', () => {
    const map = buildMaskMap(['Harbans Tolwalkar'])
    const out = maskDocument(docOf(page(1, 'HARBANS TOLWALKAR\nBody text here.')), map, [])
    expect(out.pages[0]?.text).not.toContain('HARBANS')
    expect(out.pages[0]?.text).not.toContain('TOLWALKAR')
    expect(out.pages[0]?.text).toContain('Body text here.')
    expect(out.unmaskedHits).toEqual([])
  })
})

describe('a name cut over a page edge where a shorter name also fits', () => {
  it('hides the longer name with its own token and reports nothing', () => {
    const map = mapOf(['Rao Dev', 'Asrin Rao Dev'])
    const out = maskDocument(docOf(page(1, 'The clerk met Asrin Rao'), page(2, 'Dev signed.')), map, [])
    expect(out.pages.map((one) => one.text)).toEqual([
      'The clerk met [[PARTY_2]]',
      '[[PARTY_2]] signed.',
    ])
    expect(out.unmaskedHits).toEqual([])
  })
})

describe('a three-page name after a full stop on the first page', () => {
  it('reports the name when the middle page holds its next word alone', () => {
    const map = mapOf(['Polkar X', 'Asrin Polkar Rao Dev'])
    const out = maskDocument(docOf(
      page(1, 'The clerk met Asrin.'),
      page(2, 'Polkar'),
      page(3, 'Rao Dev came.'),
    ), map, [])
    expect(out.unmaskedHits).toContain('Asrin Polkar Rao Dev')
  })
})
