// A Hindi sentence that says a licence is valid only till a day before the filing date gets the same note as English.
import { describe, expect, it } from 'vitest'
import type { Basis, ChronologyEntry, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'

const AT = '2099-01-01T00:00:00Z'
const DETAILS = {
  court: 'Zq न्यायालय', bench: 'Zq पीठ', caseNumber: 'Zq No. 7',
  advocateName: 'Zq अधिवक्ता', advocateEnrolment: 'ENR-7-7', counselFor: 'Zq पक्ष',
  deponent: 'Zorvan Quillfeather', place: 'Zq नगर', date: '1 June 2026',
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

const paperWith = (sentence: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  facts: [],
  chronology: [row('c-1', '2021-04-12', '12 April 2021', 'The order was passed.'),
    row('c-2', '2026-03-03', '3 March 2026', 'The matter was heard.')],
  annexures: [], interview: [],
  sections: {
    synopsis: section('synopsis', [para('sy-1', 'The made-up licence should be restored.')]),
    facts: section('facts', [para('f-1', 'The order dated 12 April 2021 was passed.'),
      para('f-2', sentence)]),
    grounds: section('grounds', [para('g-1', 'The said order is arbitrary.')]),
    prayer: section('prayer', [para('pr-1', 'The made-up order may be quashed.')]),
    affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.', 'personal_knowledge')]),
    verification: section('verification', [para('v-1', 'I verify that the facts are true.', 'personal_knowledge')]),
  },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], caseDetails: { ...DETAILS },
  draftLanguage: 'hi',
})

describe('notesBeforeDownload: a Hindi sentence on a thing still running', () => {
  it('notes a licence said to be valid only till a day before the filing date', () => {
    const paper = paperWith('लाइसेंस नंबर 42 12.03.2026 तक वैध है।')
    const note = notesBeforeDownload({ matter: paper, document: 'petition', template: null, left: [] })
      .find((one) => one.kind === 'date_order')
    expect(note?.detail).toBe('valid_ended')
    expect(note?.place).toBe('Facts, paragraph 2')
  })

  it('stays silent on a stay, a past-tense licence and a licence kept valid till a date', () => {
    for (const sentence of [
      'अगली सुनवाई तक रोक प्रभावी रहेगी, आदेश दिनांक 12.03.2026।',
      'स्थगन आदेश दिनांक 12.03.2026 से अगले आदेश तक प्रभावी है।',
      'लाइसेंस 12.03.2026 तक वैध था।',
      'याची ने दिनांक 12.03.2026 तक वैध लाइसेंस के नवीनीकरण का आवेदन किया।',
      'पट्टा 12.03.2026 तक वैध नहीं है।',
      'दिनांक 12.03.2021 से 15.03.2021 तक की रोक अवैध है।',
      'लाइसेंस का निलंबन 12.03.2026 तक अवैध है।',
      'रोक आदेश 12.03.2026 तक प्रभावी है या नहीं, यह ज्ञात नहीं।',
    ]) {
      const paper = paperWith(sentence)
      const notes = notesBeforeDownload({ matter: paper, document: 'petition', template: null, left: [] })
      expect({ sentence, details: notes.filter((one) => one.kind === 'date_order').map((one) => one.detail) })
        .toEqual({ sentence, details: [] })
    }
  })
})
