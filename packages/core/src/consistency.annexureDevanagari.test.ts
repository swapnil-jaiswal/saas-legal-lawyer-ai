// Annexure numbers written in Devanagari digits name the same annexures as the template's Latin ones, and a date in
// the year 0050 is a real calendar date like any other. Invented names only.
import { describe, expect, it } from 'vitest'
import { findContradictions } from './consistency'
import { DEFAULT_TEMPLATE } from './template'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-15T12:00:00Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const matter = (text: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  chronology: [{ id: 'c1', date: '2021-04-12', dateText: '12 April 2021', event: 'Order passed',
    factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
  annexures: [{ id: 'x1', label: 'Annexure No. 1', description: 'Copy of order', date: null, attached: true, scanned: false }],
  sections: { facts: sec('facts', [para('f1', text)]) },
  ...over,
} as MatterBodyV1)
const kinds = (m: MatterBodyV1): string[] => {
  let n = 0
  return findContradictions(m, DEFAULT_TEMPLATE, () => `id-${String(++n)}`).map((one) => one.kind)
}

describe('findContradictions: annexure numbers in Devanagari digits', () => {
  it('flags an annexure number written in Devanagari digits that the list does not carry', () => {
    expect(kinds(matter('The notice is Annexure No. ९.'))).toEqual(['annexure_unknown'])
  })

  it('accepts the annexure number the list carries written in Devanagari digits', () => {
    expect(kinds(matter('The order is Annexure No. १.'))).toEqual([])
  })
})

describe('findContradictions: a date in a year below 100', () => {
  const old = matter('The order was passed on 13 October 0050.', {
    chronology: [{ id: 'c1', date: '0050-10-13', dateText: '13 October 0050', event: 'Order passed',
      factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
  })
  it('holds a paragraph that states the same day in the year 0050', () => {
    expect(kinds(old)).toEqual([])
  })
  it('flags another day in the year 0050 that the chronology does not list', () => {
    const wrong = matter('The order was passed on 14 October 0050.', {
      chronology: [{ id: 'c1', date: '0050-10-13', dateText: '13 October 0050', event: 'Order passed',
        factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
    })
    expect(kinds(wrong)).toEqual(['date_not_in_chronology'])
  })
})
