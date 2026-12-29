// A month spelling from the shared list ends a number list, so a date is never read as a paragraph number. Invented data only.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
})
const matter = (verification: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'respondent', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', ['Invented preliminary one.', 'Invented preliminary two.']),
    para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
    verification: sec('verification', [verification]),
  },
  docTypeId: 'counter_affidavit',
})

describe('counter affidavit verification: the month names of monthNames.ts', () => {
  it('does not take the day before अक्टोबर as a paragraph number', () => {
    const stale = counterAffidavitVerificationWarnings(
      matter('I have read paragraphs 1 to 9 अक्टोबर 2026.'), 'counter_affidavit', tpl())
    expect(stale).toEqual([])
  })
})
