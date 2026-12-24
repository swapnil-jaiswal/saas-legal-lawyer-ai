// A Hindi role number (विपक्षी संख्या 2) is read like "respondent No. 2".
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

describe('findContradictions: a Hindi role number', () => {
  it('flags a name given another party\'s number', () => {
    for (const text of [
      'District Magistrate, विपक्षी संख्या 1, ने आदेश दिया।',
      'District Magistrate, प्रतिवादी क्रमांक १, ने आदेश दिया।',
      'विपक्षी सं. 2 Mirel Tandakar ने उत्तर दिया।',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: ['party_role_mismatch'] })
  })
  it('accepts the number the register gives', () => {
    for (const text of [
      'District Magistrate, विपक्षी संख्या 2, ने आदेश दिया।',
      'Mirel Tandakar, प्रतिवादी क्रमांक १, ने उत्तर दिया।',
      'विपक्षी सं. 1 Mirel Tandakar ने उत्तर दिया।',
    ]) expect({ text, kinds: kinds(text) }).toEqual({ text, kinds: [] })
  })
})
