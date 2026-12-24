// "the 12th day of April, 2021" is a date an advocate writes; it is read like "12 April 2021".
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

describe('findContradictions: a date written as the day of a month', () => {
  it('flags "the 15th day of April 2021" against a chronology holding 12 April 2021', () => {
    expect(kinds('The order dated 15th day of April 2021 was passed.')).toEqual(['date_not_in_chronology'])
  })

  it('accepts the same day written with the day of the month and a comma before the year', () => {
    expect(kinds('The order dated this 12th day of April, 2021 was passed.')).toEqual([])
  })

  it('leaves the day of signing in a verification alone', () => {
    expect(kinds('Verified at Zqnagar on this 12th day of June, 2026.')).toEqual([])
    expect(kinds('Verified at Zqnagar on This 12 day of June 2026.')).toEqual([])
    expect(kinds('Verified at Zqnagar on this the 12th day of June, 2026.')).toEqual([])
    expect(kinds('Solemnly affirmed on the 12th day of June, 2026.')).toEqual([])
    expect(kinds('Sworn at Zqnagar. The order dated 15th day of April 2021 was passed.')).toEqual(['date_not_in_chronology'])
  })

  it('reads no month-first date in the number of a letter or a case', () => {
    // 'ref' and 'memo' name a number only with 'no.' or 'number' after them (brief: bare ones lead a real date).
    for (const word of ['No.', 'Nos.', 'No.:', 'No. A-', 'Ref. No.', 'Memo No.', 'Memo number', 'Case Crime No.', 'पत्रांक', 'पत्र सं.', 'पत्र सं०', 'क्रमांक']) {
      expect(kinds(`Vide ${word} 12/25/2021 the order was passed.`), word).toEqual([])
    }
  })

  it('does not read "5 of May 2021" as a calendar date', () => {
    expect(kinds('In para 5 of May 2021 affidavit.')).toEqual([])
    expect(kinds('In para 15 of May 2021 affidavit.')).toEqual([])
  })
})
