// The details_missing key is shared by every document type and by every blank case detail. The blocked prompt
// speaks of the missing case details in general, names no other document type, and uses the screen's own Hindi
// words. Invented names and data only.
import { describe, expect, it } from 'vitest'
import { affidavitOpeningBlankPlaces, exportGate } from './exportGate'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${sectionId}-p1`, text)] }],
})
const gate = (m: MatterBodyV1, documentId: string) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId,
} as ExportGateInput)
const details = (m: MatterBodyV1, documentId: string) =>
  gate(m, documentId).items.find((item) => item.id === 'details_missing')?.detail ?? []

const bailApplication = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'criminal_application',
  parties: [
    { id: 'party-tq1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
      description: '', age: '41', address: '9 Invented Road One, Invented Town' },
    { id: 'party-tq2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [],
      description: '', age: '41', address: '9 Invented Road Two, Invented Town' },
  ],
  caseDetails: { court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
    caseNumber: 'Writ Petition No. 7 of 2031', counselFor: 'Invented answer for Counsel for',
    place: 'Invented Qorvath', advocateName: 'Adv. L. Wrenfield',
    advocateEnrolment: 'Invented answer for Advocate enrolment', date: '2031-04-05', deponent: 'Mirel Tandakar' },
  docAnswers: { filed_under: 'Invented provision' },
  dateValues: { filing_date: '2031-04-05' },
  sections: { application_affidavit: sec('application_affidavit', 'Invented affidavit text.') },
})

const firstAppeal = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'first_appeal',
  parties: [
    { id: 'party-ap1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
      description: '', age: '41', parentage: 'son of Shri Arvind Quillfeather', address: '9 Invented Road One' },
    { id: 'party-ap2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [],
      description: '', age: '41', parentage: 'wife of Shri Dev Tandakar', address: '9 Invented Road Two' },
  ],
  caseDetails: { court: 'Invented High Court of Qorvath', bench: '',
    caseNumber: 'Writ Petition No. 7 of 2031', counselFor: 'Invented answer for Counsel for',
    place: 'Invented Qorvath', advocateName: 'Adv. L. Wrenfield',
    advocateEnrolment: 'Invented answer for Advocate enrolment', date: '2031-04-05', deponent: 'Mirel Tandakar' },
  docAnswers: { filed_under: 'Invented provision' },
})

const notice = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'notice_ni_138',
  parties: [
    { id: 'party-nt1', role: 'petitioner', order: 1, name: '', aliases: [],
      description: '', parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' },
    { id: 'party-nt2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [],
      description: '', parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' },
  ],
  caseDetails: { court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
    caseNumber: 'Writ Petition No. 7 of 2031', counselFor: 'Invented answer for Counsel for',
    place: 'Invented Qorvath', advocateName: 'Adv. L. Wrenfield',
    advocateEnrolment: 'Invented answer for Advocate enrolment', date: '2031-04-05' },
  dateValues: { notice_date: '2026-11-10' },
  docAnswers: { filed_under: 'Invented provision' },
  sections: {
    notice_subject: sec('notice_subject', 'Payment of the cheque amount.'),
    notice_body: sec('notice_body', 'The cheque was issued for an invented debt.'),
  },
})

describe('the shared details message speaks of the missing case details in general', () => {
  it('names the opening parentage blank on a bail application without naming a counter affidavit', () => {
    const m = bailApplication()
    expect(affidavitOpeningBlankPlaces(m, 'criminal_application', tpl()))
      .toEqual(['Affidavit opening, line 1, deponent parentage'])
    expect(messageFor('details_missing')).not.toMatch(/counter affidavit/i)
    expect(messageIn('hi', 'details_missing')).not.toContain('शपथपत्र')
    expect(messageFor('details_missing')).toMatch(/under Brief/i)
    expect(messageIn('hi', 'details_missing')).toContain('सार')
  })

  it('speaks of a blank bench on a first appeal without naming a counter affidavit or a notice', () => {
    const m = firstAppeal()
    expect(details(m, 'first_appeal')).toContain('bench')
    expect(messageFor('details_missing')).not.toMatch(/counter affidavit/i)
    expect(messageFor('details_missing')).not.toMatch(/\bnotice\b/i)
    expect(messageIn('hi', 'details_missing')).not.toContain('नोटिस')
  })

  it('covers a missing sender party on a notice and uses the screen word for addressee', () => {
    const m = notice()
    expect(details(m, 'notice_ni_138')).toContain('sender')
    expect(messageFor('details_missing')).not.toMatch(/sender and addressee addresses/i)
    expect(messageIn('hi', 'details_missing')).not.toContain('ग्राही')
  })
})
