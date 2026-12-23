// A date in numbers the day-first reading cannot hold is read month first, as the notes reader reads it.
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
    id: 'c1', date: '2021-04-15', dateText: '15 April 2021', event: 'Order passed',
    factIds: [], annexureId: null, quote: null, status: 'confirmed',
  }],
  annexures: [], interview: [], sections: { facts: sec('facts', [para('f1', text)]) },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})

const kinds = (text: string): string[] =>
  findContradictions(matter(text), DEFAULT_TEMPLATE, () => 'id').map((c) => c.kind)

describe('findContradictions: a numeric date only the month-first reading holds', () => {
  it('reads 04/15/2021 as 15 April 2021, the day the chronology holds', () => {
    expect(kinds('The order dated 04/15/2021 was passed.')).toEqual([])
  })

  it('flags 04/16/2021 as a date the chronology does not hold', () => {
    expect(kinds('The order dated 04/16/2021 was passed.')).toEqual(['date_not_in_chronology'])
  })

  it('does not read a case number as a month-first date', () => {
    for (const text of [
      'Vide letter no. 12/25/2021 the order was passed.',
      'Vide letter No. 12/25/2021 the order was passed.',
      'Vide letter number 12/25/2021 the order was passed.',
      'Vide letter 12/25/2021 the order was passed.',
      'आदेश क्रमांक 12/25/2021 के अंतर्गत पारित हुआ।',
      'आदेश संख्या 12/25/2021 के अंतर्गत पारित हुआ।',
      'The order in file 12/25/2021/3 was passed.',
      'The order in file 5/12/25/2021 was passed.',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })

  it('still reads a day-first date after a number word', () => {
    expect(kinds('Vide letter no. 12/03/2021 the order was passed.')).toEqual(['date_not_in_chronology'])
  })
})
