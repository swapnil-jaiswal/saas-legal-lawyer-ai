// The scans built from a label template are kept per template function: a second read of the same template reuses
// them (the template is not asked again), the answers stay the same, and another template builds its own.
import { describe, expect, it, vi } from 'vitest'
import { annexureReferences, highestNumber } from './annexures'
import type { Annexure, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const sec = (sectionId: SectionId, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] }] })
const matter = (text: string, annexures: Annexure[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures, interview: [], sections: { facts: sec('facts', text) }, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const annex = (id: string, label: string): Annexure =>
  ({ id, label, description: `Invented document ${id}`, date: null, attached: true, scanned: false })

describe('annexure scans are kept per template', () => {
  it('annexureReferences builds its scan on the first read only and answers the same on the second', () => {
    const labelOf = vi.fn((n: number) => `Zq Exhibit Q${n}`)
    const m = matter('The deed is Zq Exhibit Q2 and the notice is Zq Exhibit Q5.')
    const first = annexureReferences(m, labelOf)
    const asked = labelOf.mock.calls.length
    expect(asked).toBeGreaterThan(0)
    const second = annexureReferences(matter('The deed is Zq Exhibit Q2 and the notice is Zq Exhibit Q5.'), labelOf)
    // The scan asks the template for every label up to its limit; a second read asks for none of them again (only
    // the one or two labels a read itself names may be asked for).
    expect(asked).toBeGreaterThan(100)
    expect(labelOf.mock.calls.length - asked).toBeLessThanOrEqual(4)
    expect(second).toEqual(first)
    expect(first.map((row) => row.label)).toEqual(['Zq Exhibit Q2', 'Zq Exhibit Q5'])
  })

  it('numbersByLabel (through highestNumber) is built once per template', () => {
    const labelOf = vi.fn((n: number) => `Zq Exhibit Q${n}`)
    const list = [annex('a1', 'Zq Exhibit Q3'), annex('a2', 'Zq Exhibit Q7')]
    expect(highestNumber(list, labelOf)).toBe(7)
    const asked = labelOf.mock.calls.length
    expect(asked).toBeGreaterThan(0)
    expect(highestNumber(list, labelOf)).toBe(7)
    expect(labelOf.mock.calls.length).toBe(asked)
  })

  it('another template builds its own scan and reads its own labels', () => {
    const one = vi.fn((n: number) => `Zq Exhibit Q${n}`)
    const two = vi.fn((n: number) => `Annexure P-${n}`)
    const text = 'The deed is Annexure P-4 and Zq Exhibit Q1.'
    expect(annexureReferences(matter(text), one).map((row) => row.label)).toEqual(['Zq Exhibit Q1'])
    expect(annexureReferences(matter(text), two).map((row) => row.label)).toEqual(['Annexure P-4'])
    expect(two.mock.calls.length).toBeGreaterThan(0)
  })
})
