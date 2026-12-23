// A Hindi date carrying the era word ई. or ईस्वी is read like one carrying सन्.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { DEFAULT_TEMPLATE } from './template'
import { findContradictions } from './consistency'

const AT = '2030-01-15T12:00:00Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const matter = (text: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [{
    id: 'c1', date: '2021-04-12', dateText: '12 April 2021', event: 'Order passed',
    factIds: [], annexureId: null, quote: null, status: 'confirmed',
  }],
  annexures: [], interview: [], sections: { facts: sec('facts', [para('f1', text)]) },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})

const kinds = (text: string): string[] =>
  findContradictions(matter(text), DEFAULT_TEMPLATE, () => 'id').map((c) => c.kind)

describe('findContradictions: a Hindi date with an era word', () => {
  it('flags the date 15 अप्रैल ई. 2021 against a chronology holding 12 April 2021', () => {
    expect(kinds('आदेश १५ अप्रैल ई. २०२१ को पारित हुआ।')).toEqual(['date_not_in_chronology'])
  })

  it('accepts the same day written with ईस्वी', () => {
    expect(kinds('आदेश १२ अप्रैल ईस्वी २०२१ को पारित हुआ।')).toEqual([])
  })
})
