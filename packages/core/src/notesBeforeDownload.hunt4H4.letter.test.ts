// A Hindi letter reference is not identified by the word for affidavit that holds पत्र inside it. Invented words only.
import { describe, expect, it } from 'vitest'
import type { Basis, ChronologyEntry, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'

const AT = '2099-01-01T00:00:00Z'
const DETAILS = {
  court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 7',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-7-7', counselFor: 'Zq Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: '1 June 2026',
}
const para = (id: string, text: string, basis: Basis | null = null): Paragraph => ({ id, text, factIds: [], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const row = (id: string, date: string | null, dateText: string, event: string): ChronologyEntry =>
  ({ id, date, dateText, event, factIds: [], annexureId: null, quote: null, status: 'confirmed' })
const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string) =>
  ({ id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town' })

const paper = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  facts: [],
  chronology: [row('c-1', '2021-04-12', '12 April 2021', 'The order was passed.'),
    row('c-2', '2026-03-03', '3 March 2026', 'The matter was heard.')],
  annexures: [], interview: [],
  sections: {
    synopsis: section('synopsis', [para('sy-1', 'The made-up licence should be restored.')]),
    facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.')]),
    grounds: section('grounds', [para('g-1', 'The said order is arbitrary.')]),
    prayer: section('prayer', [para('pr-1', 'The made-up order may be quashed.')]),
    affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.', 'personal_knowledge')]),
    verification: section('verification', [para('v-1', 'I verify that the facts are true.', 'personal_knowledge')]),
  },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], caseDetails: { ...DETAILS },
  ...over,
})
const notes = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'petition', template: null, left: [] })

describe('notesBeforeDownload: a Hindi letter reference', () => {
  it('is not identified by an affidavit that has a date', () => {
    const m = paper({
      draftLanguage: 'hi',
      sections: {
        ...paper().sections,
        facts: section('facts', [para('f-1', 'शपथपत्र दिनांक 12.04.2021 के अनुसार।')]),
        grounds: section('grounds', [para('g-1', 'उक्त पत्र की प्रति संलग्न है।')]),
      },
    })
    const note = notes(m).find((one) => one.kind === 'reference_undefined' && one.detail === 'letter')
    expect(note?.place).toBe('Grounds, paragraph 1')
  })
})
