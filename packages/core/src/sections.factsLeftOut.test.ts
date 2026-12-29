// The count of facts a request leaves out is read from the same selection that builds the request.
import { describe, expect, it } from 'vitest'
import { factsLeftOut, toPromptMatter } from './sections'
import type { MatterBodyV1 } from './matter'

const fact = (id: string, status: 'proposed' | 'confirmed') => ({
  id, text: `Invented fact ${id}.`, source: 'advocate' as const, status, quote: null, createdAt: '2026-01-01T00:00:00.000Z',
})

const matterOf = (facts: MatterBodyV1['facts']): MatterBodyV1 => ({
  facts, parties: [], chronology: [], annexures: [], interview: [], impugnedOrder: null,
  reliefSought: '', stay: { sought: false, interimRelief: '' }, questions: [],
} as unknown as MatterBodyV1)

describe('facts left out of a request', () => {
  it('counts every fact the prompt view does not carry', () => {
    const matter = matterOf([fact('a', 'confirmed'), fact('b', 'proposed'), fact('c', 'proposed')])
    expect(factsLeftOut(matter)).toBe(2)
    expect(matter.facts.length - toPromptMatter(matter).facts.length).toBe(factsLeftOut(matter))
  })

  it('is zero when every fact is confirmed', () => {
    const matter = matterOf([fact('a', 'confirmed')])
    expect(factsLeftOut(matter)).toBe(0)
  })

  it('counts no blank row: a fact with no text holds nothing to leave out or send', () => {
    const blank = { ...fact('z', 'proposed'), text: '' }
    const space = { ...fact('y', 'confirmed'), text: '   ' }
    const matter = matterOf([blank, space])
    expect(factsLeftOut(matter)).toBe(0)
    expect(toPromptMatter(matter).facts).toEqual([])
  })
})
