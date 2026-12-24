// A missing party side is named as the paper itself names that side: Appellant in an appeal, Applicant and
// Opposite party in a bail application, Petitioner in a writ petition.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const gate = (m: MatterBodyV1, documentId: string) => exportGate({ matter: m, documentId, template: tpl(),
  annexures: { complete: true, items: [] } as never, unconfirmed: [], citationGate: { canDownload: true, items: [] } as never,
  importPending: false, defects: [] }).items.find((item) => item.id === 'details_missing')?.detail ?? []
const details = { court: 'Invented Court', bench: 'Bench One', caseNumber: 'Invented 1', advocateName: 'Advocate Example',
  advocateEnrolment: 'ENR-0-0', counselFor: 'Petitioner', deponent: 'Advocate Example', place: 'Invented Town', date: '2030-01-10' }

describe('the missing side a document type names', () => {
  it('names Appellant in an appeal and keeps Respondent', () => {
    const m = { ...emptyMatter(), docTypeId: 'first_appeal', caseDetails: details,
      parties: [{ id: 'r', role: 'respondent' as const, order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }],
      docAnswers: { filed_under: 'Section 96' },
      annexures: [{ id: 'a1', label: 'Annexure 1', description: 'Impugned decree', date: null, attached: true, scanned: false }],
      fieldValues: { court_fee: 'Rs 5,000' } }
    const detail = gate(m, 'first_appeal')
    expect(detail).toContain('appellant')
    expect(detail).not.toContain('petitioner')
    expect(detail).not.toContain('respondent')
  })

  it('names Applicant and Opposite party in a bail application', () => {
    const m = { ...emptyMatter(), docTypeId: 'criminal_application', caseDetails: details,
      docAnswers: { filed_under: 'Section 483 of the BNSS', which_application: 'First', fir_number_date: 'FIR 1',
        police_station: 'Invented PS', offence_sections: 'Section 1', other_cases: 'None', earlier_bail: 'None',
        pending_bail: 'None' } }
    const detail = gate(m, 'criminal_application')
    expect(detail).toContain('applicant')
    expect(detail).toContain('opposite party')
    expect(detail).not.toContain('petitioner')
    expect(detail).not.toContain('respondent')
  })

  it('keeps Petitioner and Respondent for a writ petition', () => {
    const detail = gate({ ...emptyMatter(), caseDetails: details }, 'petition')
    expect(detail).toContain('petitioner')
    expect(detail).toContain('respondent')
  })
})
