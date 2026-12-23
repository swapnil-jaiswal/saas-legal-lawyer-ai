// The rejoinder affidavit's typed verification, read by the same reader as the counter affidavit's. A counter affidavit
// named in the rejoinder is another document, so its paragraph numbers are never checked against the rejoinder's own.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const DOC = 'writ_rejoinder_affidavit'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
})
// Two preliminary paragraphs (1 and 2) and two para-wise paragraphs (3 and 4), then the verification.
const matter = (verification: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'petitioner', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    rejoinder_preliminary: sec('rejoinder_preliminary', ['Invented preliminary one.', 'Invented preliminary two.']),
    rejoinder_para_wise: sec('rejoinder_para_wise', ['Invented reply one.', 'Invented reply two.']),
    verification: sec('verification', [verification]),
  },
  docTypeId: DOC,
})
const warnings = (verification: string): string[] => counterAffidavitVerificationWarnings(matter(verification), DOC, tpl())
const NAMED = ['Reply to the preliminary submissions: 1-2', 'Para-wise reply to the counter affidavit: 3-4']

describe('rejoinder affidavit verification paragraph numbers', () => {
  it('warns when the verification names a paragraph of the para-wise reply that is not there', () => {
    expect(warnings('I verify paragraph 1 of the para-wise reply and the contents of the reply.')).toEqual(NAMED)
  })

  it('warns when a paragraph of the preliminary reply is named outside its numbers', () => {
    expect(warnings('I verify paragraph 4 of the preliminary submissions.')).toEqual(NAMED)
  })

  it('is quiet when every number named is printed in its part, and when it names no paragraph', () => {
    expect(warnings('I verify paragraph 4 of the para-wise reply.')).toEqual([])
    expect(warnings('I verify the rejoinder as a whole.')).toEqual([])
  })

  it('never checks paragraph 5 of the counter affidavit against the rejoinder, in English or Hindi', () => {
    expect(warnings('I verify the contents of paragraph 5 of the counter affidavit.')).toEqual([])
    expect(warnings('I verify the contents of counter paragraph 5.')).toEqual([])
    expect(warnings('मैं जवाबी शपथपत्र के पैरा 9 का सत्यापन करता हूँ।')).toEqual([])
    expect(warnings('मैं पैरा 9 प्रति शपथपत्र का सत्यापन करता हूँ।')).toEqual([])
  })

  it('still warns on a paragraph of its own in Hindi, and says it in the English titles', () => {
    expect(warnings('मैं पैरा 9 का सत्यापन करता हूँ।')).toEqual(NAMED)
  })

  it('warns, never blocks, and never changes the typed verification', () => {
    const m = matter('I verify paragraph 1 of the para-wise reply.')
    const before = JSON.stringify(m)
    const g = exportGate({
      matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: DOC,
    } as ExportGateInput)
    expect(g.items.find((item) => item.id === 'verification_numbers')).toMatchObject({ status: 'warn', detail: NAMED })
    expect(g.blockedBy).not.toContain('verification_numbers')
    expect(JSON.stringify(m)).toBe(before)
  })
})
