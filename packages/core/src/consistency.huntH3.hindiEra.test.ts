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

describe('findContradictions: a Hindi date with an era word', () => {
  const WRONG = [expect.objectContaining({ kind: 'date_not_in_chronology' })]
  for (const era of ['सन्', 'सन', 'ई.', 'ईस्वी']) {
    it(`reads the date: 15 अप्रैल ${era} 2021 is flagged and 12 अप्रैल ${era} 2021 is accepted`, () => {
      expect(findContradictions(matter(`आदेश १५ अप्रैल ${era} २०२१ को पारित हुआ।`), DEFAULT_TEMPLATE, () => 'id'))
        .toEqual(WRONG)
      expect(findContradictions(matter(`आदेश १२ अप्रैल ${era} २०२१ को पारित हुआ।`), DEFAULT_TEMPLATE, () => 'id'))
        .toEqual([])
    })
  }
})
