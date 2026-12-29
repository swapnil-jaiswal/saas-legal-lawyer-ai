// A section that still says a date changed in the list of dates, or names an annexure taken out.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'

const section = (text: string, status = 'approved') => ({
  sectionId: 'facts', status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2026-12-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text, factIds: [], basis: 'records' }] }],
})
const matter = (oldText: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), sections: { facts: section(oldText) },
  chronology: [{ id: 'c1', date: '2021-04-02', dateText: '2 April 2021', event: 'The order was passed.',
    factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
  ...over,
} as unknown as MatterBodyV1)
const notes = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'petition', template: null, left: [] })

describe('a section that still says an old date or a removed annexure', () => {
  it('notes a section that says the old date in English, when the row now says another', () => {
    const found = notes(matter('The order was passed on 1 April 2021.'))
    expect(found.some((note) => note.sectionId === 'facts' && note.kind === 'section_date_changed')).toBe(true)
  })
  it('reads the old date written in Hindi with Devanagari digits', () => {
    const found = notes(matter('आदेश दिनांक १ अप्रैल २०२१ को पारित हुआ।'))
    expect(found.some((note) => note.kind === 'section_date_changed')).toBe(true)
  })
  it('says nothing once the text says the new date, or the row is back to the old one', () => {
    expect(notes(matter('The order was passed on 2 April 2021.')).some((n) => n.kind === 'section_date_changed')).toBe(false)
    const back = matter('The order was passed on 1 April 2021.')
    back.chronology[0]!.date = '2021-04-01'
    back.chronology[0]!.dateText = '1 April 2021'
    expect(notes(back).some((n) => n.kind === 'section_date_changed')).toBe(false)
  })
  it('says nothing when a fact or answer still holds the old date', () => {
    const withFact = matter('The order was passed on 1 April 2021.', {
      facts: [{ id: 'f1', text: 'The earlier order is dated 1 April 2021.', source: 'advocate', status: 'confirmed',
        quote: null, createdAt: '2026-12-01T00:00:00Z' }],
    } as Partial<MatterBodyV1>)
    expect(notes(withFact).some((n) => n.kind === 'section_date_changed')).toBe(false)
  })
  it('notes a section that names an annexure taken out, and stops when it is back', () => {
    const removed = matter('The order is at Annexure P-2.', {
      annexures: [{ id: 'a1', label: 'Annexure P-1', description: 'Invented paper', date: null,
        attached: true, scanned: false }],
      annexureNumberUsed: 2,
    } as Partial<MatterBodyV1>)
    expect(notes(removed).some((n) => n.sectionId === 'facts' && n.kind === 'section_annexure_removed')).toBe(true)
    const back = { ...removed, annexures: [...removed.annexures, { id: 'a2', label: 'Annexure P-2',
      description: 'Invented paper', date: null, attached: true, scanned: false }] } as MatterBodyV1
    expect(notes(back).some((n) => n.kind === 'section_annexure_removed')).toBe(false)
  })
  it('gives no note on an ordinary sound draft with a changed row whose text says the new date', () => {
    for (let i = 0; i < 30; i += 1) {
      const day = String(3 + (i % 20)).padStart(2, '0')
      const m = matter(`The order was passed on ${Number(day)} April 2021.`, {
        chronology: [{ id: 'c1', date: `2021-04-${day}`, dateText: `${Number(day)} April 2021`,
          event: 'The order was passed.', factIds: [], annexureId: null, quote: null, status: 'confirmed' }],
      } as Partial<MatterBodyV1>)
      expect(notes(m).some((n) => n.kind === 'section_date_changed' || n.kind === 'section_annexure_removed')).toBe(false)
    }
  })
})
