// What the party sheet and the guide say about the Description and Address boxes, held against what the paper prints.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { translate } from './i18n'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const matter: MatterBodyV1 = { kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' }, facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
    description: 'Invented clerk', address: '4 Invented Lane' }] }

describe('the words about a party\'s description and address', () => {
  const memo = JSON.stringify(buildPart('memo_of_parties', { matter,
    template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } },
  () => 'x').blocks)

  it('the memo of parties prints both', () => {
    expect(memo).toContain('Invented clerk')
    expect(memo).toContain('4 Invented Lane')
  })
  it('the sheet says so, in both languages', () => {
    expect(translate('en', 'parties.register.particulars_hint')).toContain('memo of parties')
    expect(translate('hi', 'parties.register.particulars_hint')).toContain('पक्षकारों का ज्ञापन')
  })
  it('the guide says so', () => {
    const guide = readFileSync(new URL('../../../docs/guide/04-parties-and-hidden-names.md', import.meta.url), 'utf8')
    expect(guide).not.toMatch(/nowhere else|a short note for you/)
    expect(guide).toContain('memo of parties')
  })
})
