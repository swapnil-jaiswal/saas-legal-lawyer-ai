// An old draft (no paperLayout 2) keeps the words the build before 1.56.0 (50aecd18) warned with; the same draft
// marked paperLayout 2 keeps today's words. One paired test for each warning. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { demandParagraph } from './noticeDemand'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { ExportGateInput, ExportGateItemId } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2031-01-01T00:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const draft = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
})
const gateOf = (documentId: DocumentId, matter: MatterBodyV1) => {
  const input: ExportGateInput = {
    matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], documentId,
  }
  return exportGate(input)
}
const item = (documentId: DocumentId, matter: MatterBodyV1, id: ExportGateItemId) =>
  gateOf(documentId, matter).items.find((one) => one.id === id)

// The same body as an old draft (no mark) and as a new draft (paperLayout 2).
const pair = (matter: MatterBodyV1): [MatterBodyV1, MatterBodyV1] => {
  const old = { ...matter }
  delete (old as { paperLayout?: unknown }).paperLayout
  return [old, { ...matter, paperLayout: 2 }]
}

const BODY = 'You are hereby called upon to pay Rs. 60,000 within 15 days of the receipt of this notice.'
const niNotice = (docAnswers: Record<string, string | boolean>, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'notice_ni_138',
  docAnswers: { cheque_amount: '50,000', filed_under: 'Section 138 of an invented Act', ...docAnswers },
  parties: [
    { id: 's1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'a1', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two', aliases: [], description: '' },
  ],
  dateValues: { cheque_date: '2031-01-01', return_memo_date: '2031-01-02', notice_date: '2031-01-03' },
  interview: [{ key: 'filed_under', answer: 'Section 138 of an invented Act', notApplicable: false, answeredAt: AT }],
  sections: {
    notice_subject: draft('notice_subject', [para('ns-1', 'Payment of the cheque amount.')]),
    notice_body: draft('notice_body', [para('nb-1', BODY)]),
  } as MatterBodyV1['sections'],
  ...over,
})

describe('an old draft keeps the warning words of the build before 1.56.0', () => {
  it('cheque demand amount: old reads the two typed amounts, new reads the demand figure', () => {
    const [old, next] = pair(niNotice({ demand_amount: '60,000' }))
    expect(item('notice_ni_138', old, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['Cheque amount: 50,000', 'Amount demanded: 60,000'] })
    expect(item('notice_ni_138', next, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['50,000', '60,000'] })
  })

  it('cheque demand amount: old says both amounts must be the same when the demand answer is empty', () => {
    const [old, next] = pair(niNotice({}))
    expect(item('notice_ni_138', old, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['Check that both amounts are the same'] })
    expect(item('notice_ni_138', next, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['50,000', '60,000'] })
  })

  it('cheque demand amount: an old draft still warns on the app blank demand paragraph as the start commit did', () => {
    const body = { sections: {
      notice_subject: draft('notice_subject', [para('ns-1', 'Payment of the cheque amount.')]),
      notice_body: draft('notice_body', [para('nb-1', demandParagraph({}))]),
    } as MatterBodyV1['sections'] }
    const [old, next] = pair(niNotice({ demand_amount: '50,000' }, body))
    expect(item('notice_ni_138', old, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['demand_amount_blank'] })
    expect(item('notice_ni_138', next, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['demand_amount_blank'] })
  })

  it('cheque demand amount: an old draft with equal typed answers still warns when the body figure differs', () => {
    const [old] = pair(niNotice({ demand_amount: '50,000' }))
    expect(item('notice_ni_138', old, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['50,000', '60,000'] })
  })

  it('cheque demand amount: an old draft with no typed cheque answer still asks to check the demand amount', () => {
    const [old] = pair(niNotice({ cheque_amount: '' }))
    expect(item('notice_ni_138', old, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['Check the amount in the demand yourself'] })
  })

  it('sections_missing: old names the key of a pleading section emptied later, new names its title', () => {
    const affidavit = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
      ...emptyMatter(),
      docTypeId: 'evidence_affidavit',
      caseDetails: { court: 'Invented Court', place: 'Invented Place', date: 'Invented date line' },
      parties: [
        { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      sections: {
        deponent_particulars: draft('deponent_particulars', [para('dp-1', 'Invented particulars.')]),
        affidavit_closing: draft('affidavit_closing', [para('ac-1', 'Invented closing.')]),
      } as MatterBodyV1['sections'],
      ...over,
    })
    const [old, next] = pair(affidavit())
    // The statement of facts is required and empty in both drafts.
    expect(item('evidence_affidavit', old, 'sections_missing')?.detail).toEqual(['statement_of_facts'])
    expect(item('evidence_affidavit', next, 'sections_missing')?.detail).toEqual(['Statement of the deponent'])
  })

  it('required_date_missing: old names the return memo date as 50aecd18 did, new names the bank', () => {
    const dates = { cheque_date: '2031-01-01', notice_date: '2031-01-03' }
    const [old, next] = pair(niNotice({}, { dateValues: dates }))
    expect(item('notice_ni_138', old, 'required_date_missing')?.detail).toContain('Date of the return memo')
    expect(item('notice_ni_138', old, 'required_date_missing')?.detail).not.toContain("Date of the bank's return memo")
    expect(item('notice_ni_138', next, 'required_date_missing')?.detail).toContain("Date of the bank's return memo")
  })

  it('dates_not_printed: old names the return memo date as 50aecd18 did, new names the bank', () => {
    const [old, next] = pair(niNotice({}))
    expect(item('notice_ni_138', old, 'dates_not_printed')?.detail).toContain('Date of the return memo')
    expect(item('notice_ni_138', next, 'dates_not_printed')?.detail).toContain("Date of the bank's return memo")
  })

  it('verification_missing: old names the evidence affidavit in sentence case, new in the title capitals', () => {
    const affidavit = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
      ...emptyMatter(),
      docTypeId: 'evidence_affidavit',
      sections: {
        statement_of_facts: draft('statement_of_facts', [para('sf-1', 'Invented facts of the deponent.')]),
      } as MatterBodyV1['sections'],
      ...over,
    })
    const [old, next] = pair(affidavit())
    expect(item('evidence_affidavit', old, 'verification_missing')?.detail).toEqual(['Evidence affidavit: Verification is empty'])
    expect(item('evidence_affidavit', next, 'verification_missing')?.detail).toEqual(['EVIDENCE AFFIDAVIT: Verification is empty'])
  })
})
