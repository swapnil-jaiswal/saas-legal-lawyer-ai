// What the guide says about the dates a document type asks for, held against what the file prints.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const matter: MatterBodyV1 = { kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: 'first_appeal',
  impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], dateValues: { decree_date: '2031-03-07' },
  docAnswers: { decree_under_appeal: 'Invented decree of the Invented Civil Court' } }

describe('the dates and answers a first appeal asks for', () => {
  let n = 0
  const file = JSON.stringify(buildCaseDocument({ matter, document: 'first_appeal',
    template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented appeal', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-01T00:00:00Z', newId: () => `id-${++n}` },
  { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }).sections)

  it('prints the entered appeal date line under the memo of parties', () => {
    expect(file).toContain('Date of the decree: 7 March 2031')
    expect(file).not.toContain('Invented Civil Court')
    expect(file).not.toContain('Which decree is under appeal')
  })
  it('is described as printing the appeal dates in the guide', () => {
    const guide = readFileSync(new URL('../../../docs/guide/18-document-types.md', import.meta.url), 'utf8')
    expect(guide).not.toContain('The app stores the date and prints it')
    expect(guide).toContain('An appeal prints the dates you enter under the memo of parties')
    expect(guide).toContain('does not print the decree or order under appeal')
  })
})
