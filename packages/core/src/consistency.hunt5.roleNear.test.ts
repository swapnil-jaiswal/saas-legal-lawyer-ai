// A role word near a name describes it only when the two stand together: another actor in one sentence is no contradiction.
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

describe('findContradictions: a role word and a different actor in one sentence', () => {
  it('raises nothing on a correct sentence naming both sides', () => {
    for (const text of [
      'The petitioner submitted a representation to the District Magistrate.',
      'The petitioner is the son of Mirel Tandakar.',
      'The petitioner filed a complaint against Mirel Tandakar.',
      'The petitioner, through his counsel, served Mirel Tandakar.',
      'Mirel Tandakar sent a notice to the petitioner.',
      'The petitioner’s father met Mirel Tandakar.',
      'Mirel Tandakar was informed by the petitioner.',
      'District Magistrate heard the petitioner on that day.',
      'याची ने Mirel Tandakar के विरुद्ध शिकायत दी।',
      'Mirel Tandakar ने याची को धमकी दी।',
      'Mirel Tandakar is the petitioner’s landlord.',
      'The petitioner is Mirel Tandakar\'s tenant.',
      'Mirel Tandakar याची के पिता हैं।',
      'Mirel Tandakar याची का भाई है।',
      'Mirel Tandakar याची से मिला।',
      'Mirel Tandakar did not pay, as the petitioner had objected.',
      'By order of the District Magistrate, the petitioner was removed.',
      'After hearing Mirel Tandakar, the petitioner left.',
      'Mirel Tandakar ने कहा कि याची उपस्थित नहीं था।',
      'The respondent 1 Mirel Tandakar replied.',
      'विपक्षी सं0 1 Mirel Tandakar ने उत्तर दिया।',
      'Mirel Tandakar called the petitioner.',
      'After receiving the order of the District Magistrate, the petitioner replied to it.',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })
  it('still flags a name described with the wrong role', () => {
    for (const text of [
      'Mirel Tandakar, the petitioner, replied.',
      'The petitioner, Mirel Tandakar, replied.',
      'The petitioner Shri Mirel Tandakar replied.',
      'Mirel Tandakar (petitioner) replied.',
      'Mirel Tandakar is the petitioner.',
      'The petitioner is Mirel Tandakar.',
      'Mirel Tandakar, who is the petitioner, replied.',
      'Mirel Tandakar (hereinafter referred to as the petitioner) replied.',
      'Mirel Tandakar, son of Varo, resident of Kestel, the petitioner, replied.',
      'Mirel Tandakar, the petitioner filed the present writ petition.',
      'Mirel Tandakar (hereinafter "the petitioner") replied.',
      'Mirel Tandakar, hereinafter referred to as “the petitioner”, replied.',
      'Mirel Tandakar (hereinafter called the petitioner) replied.',
      'Mirel Tandakar ("petitioner") replied.',
      'I, Mirel Tandakar, the petitioner do hereby verify.',
      'Mirel Tandakar, the sole petitioner, replied.',
      'Mirel Tandakar is the present petitioner.',
      'Mirel Tandakar, the petitioner above-named, replied.',
      'The petitioner in this case is Mirel Tandakar.',
      'The petitioner, one Mirel Tandakar, replied.',
      'The petitioner named Mirel Tandakar replied.',
      'Mirel Tandakar, याची ने उत्तर दिया।',
      'Mirel Tandakar, जो याची है, ने उत्तर दिया।',
      'याची का नाम Mirel Tandakar है।',
      'Mirel Tandakar इस रिट याचिका का याची है।',
      'Mirel Tandakar ही याची है।',
      'याची सं0 1 Mirel Tandakar ने उत्तर दिया।',
      'याची नं० 1 Mirel Tandakar ने उत्तर दिया।',
      'विपक्षी नंबर 2 Zorvan Quillfeather ने उत्तर दिया।',
      'विपक्षी संख्या-2 Zorvan Quillfeather ने उत्तर दिया।',
      'The respondent no-2 Zorvan Quillfeather replied.',
      'The respondent-2 Zorvan Quillfeather replied.',
      'Respondent 2 Zorvan Quillfeather replied.',
      'याची Mirel Tandakar ने उत्तर दिया।',
      'Mirel Tandakar इस याचिका में याची है।',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: ['party_role_mismatch'] })
  })
})
