// Usual spellings of an Indian date are read, so a wrong one is not passed over in silence.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { DEFAULT_TEMPLATE } from './template'
import { findContradictions } from './consistency'

const AT = '2030-01-15T12:00:00Z'
const matter = (text: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'pc', role: 'respondent', order: 3, name: 'District Magistrate', aliases: [], description: '' },
  ],
  facts: [], chronology: [{
    id: 'c1', date: '2021-04-12', dateText: '12 April 2021', event: 'Order passed',
    factIds: [], annexureId: null, quote: null, status: 'confirmed',
  }],
  annexures: [], interview: [],
  sections: { facts: {
    sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: 'f1', text, factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }],
  } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const kinds = (text: string): string[] => findContradictions(matter(text), DEFAULT_TEMPLATE, () => 'id').map((one) => one.kind)

describe('findContradictions: other spellings of a date', () => {
  it('flags a date the chronology does not list', () => {
    for (const text of [
      'आदेश 15 अप्रैल ई० 2021 को हुआ।',
      'आदेश 15 अप्रैल ईसवी 2021 को हुआ।',
      'आदेश 15 अप्रैल ईस्वी सन् 2021 को हुआ।',
      'आदेश १५ अप्रेल २०२१ को हुआ।',
      'The order dated 15-Apr-2021 was passed.',
      'The order of 15th Day of April, 2021 was passed.',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: ['date_not_in_chronology'] })
  })
  it('accepts the listed date in the same spellings', () => {
    for (const text of [
      'आदेश 12 अप्रैल ई० 2021 को हुआ।',
      'आदेश 12 अप्रैल ईसवी 2021 को हुआ।',
      'आदेश 12 अप्रैल ईस्वी सन् 2021 को हुआ।',
      'आदेश १२ अप्रेल २०२१ को हुआ।',
      'The order dated 12-Apr-2021 was passed.',
      'The order of 12th Day of April, 2021 was passed.',
      'Verified on this 15th Day of April, 2021.',
      'File No. 15-Mar-2021 was opened.',
      'Receipt No. 7-Jan-2021 was given.',
      'Invoice 2-Aug-2021/77 was sent.',
      'The case WP-12-MAY-2021 is pending.',
      'Clause 15-A of 2021 applies.',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })
})
