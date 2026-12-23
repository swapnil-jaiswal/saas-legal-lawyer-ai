// The day of signing is skipped, not any date of the facts; a number word silences a month-first date only in a
// number phrase. Made-up names and places only.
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
const matter = (text: string, chronology: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [{
    id: 'c1', date: chronology, dateText: '', event: 'Order passed',
    factIds: [], annexureId: null, quote: null, status: 'confirmed',
  }],
  annexures: [], interview: [], sections: { facts: sec('facts', [para('f1', text)]) },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})

const kinds = (text: string, chronology = '2021-04-12'): string[] =>
  findContradictions(matter(text, chronology), DEFAULT_TEMPLATE, () => 'id').map((c) => c.kind)

describe('findContradictions: the signing-day skip is only the day of signing', () => {
  it('reads a made date in a sentence with another verb after "verified"', () => {
    expect(kinds('The tehsildar verified the possession and passed the order on the 15th day of May 2021.'))
      .toEqual(['date_not_in_chronology'])
  })

  it('reads a made date of a named person who swore', () => {
    expect(kinds('The affidavit sworn by Asha Verma on the 3rd day of March 2021 was filed.'))
      .toEqual(['date_not_in_chronology'])
    expect(kinds('The paper verified by Asha Verma on the 3rd day of March 2021 was filed.'))
      .toEqual(['date_not_in_chronology'])
  })

  it('still skips the day of signing itself', () => {
    expect(kinds('Verified at Zqnagar on the 3rd day of June, 2026.')).toEqual([])
    expect(kinds('Verified at Zqnagar on this the 3rd day of June, 2026.')).toEqual([])
    expect(kinds('Solemnly affirmed on the 3rd day of June, 2026.')).toEqual([])
    expect(kinds('Sworn at Zqnagar on the 3rd day of June, 2026.')).toEqual([])
  })
})

describe('findContradictions: ref, memo and crime before a month-first date', () => {
  it('reads a month-first date after a bare "crime", "memo" or "ref"', () => {
    expect(kinds('Crime 04/16/2021 was registered.')).toEqual(['date_not_in_chronology'])
    expect(kinds('memo 04/16/2021 was placed on record.')).toEqual(['date_not_in_chronology'])
    expect(kinds('Vide Ref. 04/16/2021 the order was passed.')).toEqual(['date_not_in_chronology'])
  })

  it('reads the same day as 15 April 2021 when the chronology holds it', () => {
    expect(kinds('Crime 04/15/2021 was registered.', '2021-04-15')).toEqual([])
    expect(kinds('memo 04/15/2021 was placed on record.', '2021-04-15')).toEqual([])
  })

  it('still reads no date when "no." or "number" follows those words', () => {
    for (const text of [
      'Vide Ref. No. 04/16/2021 the order was passed.',
      'Vide Memo No. 04/16/2021 the order was passed.',
      'Vide Memo number 04/16/2021 the order was passed.',
      'Crime No. 04/16/2021 was registered.',
      'Case Crime No. 04/16/2021 was registered.',
      'Crime number 04/16/2021 was registered.',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })
})
