// Notes before download on injections and notices: an optional part is not called missing, the Hindi side
// words a notice and an injunction print are read, and ruled blanks with two underscores are noted. Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string, extra: object = {}) => ({
  id, role, order, name, aliases: [], description: 'Invented description', address: '1 Invented Lane, Invented Town', ...extra,
})
const paper = (document: DocumentId, lang: 'en' | 'hi', sections: Record<string, SectionDraft>,
  extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: lang,
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather', { age: '33', parentage: 'son of Invented Father' }),
    party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  sections: sections as MatterBodyV1['sections'],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '1 June 2030' },
  docAnswers: { filed_under: 'Section 5 of the Made-up Act' }, ...extra,
})
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const notes = (m: MatterBodyV1) =>
  notesBeforeDownload({ matter: m, document: m.docTypeId ?? 'petition', template: template(), left: [] })

describe('notesBeforeDownload on appeals, notices and applications', () => {
  it('does not call an optional urgency section left out of an injunction a missing part', () => {
    const m = paper('injunction_application', 'en', {
      brief_facts: sec('brief_facts', 'These are the brief facts.'),
      prima_facie_case: sec('prima_facie_case', 'A prima facie case is made out.'),
      balance_of_convenience: sec('balance_of_convenience', 'The balance lies with the plaintiff.'),
      irreparable_injury: sec('irreparable_injury', 'Irreparable injury will follow.'),
      injunction_prayer: sec('injunction_prayer', 'Injunction may be granted.'),
      application_affidavit: sec('application_affidavit', 'I say on oath that the facts are true.'),
    }, { docAnswers: { filed_under: 'Order XXXIX Rules 1 and 2', court: 'Invented Court', suit_number: 'Invented Suit 1' } })
    expect(notes(m).filter((one) => one.kind === 'part_missing')).toEqual([])
  })

  it('reads the Hindi side words a notice and an injunction print', () => {
    const notice = paper('notice_tpa_106', 'hi', {
      notice_subject: sec('notice_subject', 'दुकान खाली करने के लिए नोटिस।'),
      notice_body: sec('notice_body', 'ज़ोरवन क्विलफेदर की ओर से मिरेल तंडाकर को नोटिस। प्रेषकों ने नोटिस जारी किया।'),
    })
    expect(notes(notice).some((one) => one.kind === 'party_count' && one.detail === 'one_sender')).toBe(true)
    const injunction = paper('injunction_application', 'hi', {
      brief_facts: sec('brief_facts', 'वादियों ने वाद दाया।'),
      prima_facie_case: sec('prima_facie_case', 'प्रथम दृष्टया मामला है।'),
      balance_of_convenience: sec('balance_of_convenience', 'सुविधा का संतुलन है।'),
      irreparable_injury: sec('irreparable_injury', 'अपूरणीय क्षति होगी।'),
      urgency_and_ex_parte_relief: sec('urgency_and_ex_parte_relief', 'अत्यावश्यकता है।'),
      injunction_prayer: sec('injunction_prayer', 'निषेधाज्ञा दी जाए।'),
      application_affidavit: sec('application_affidavit', 'मैं शपथपत्र से कहता हूँ कि तथ्य सत्य हैं।'),
    }, { docAnswers: { filed_under: 'आदेश 39 नियम 1 और 2', court: 'काल्पनिक न्यायालय', suit_number: 'काल्पनिक वाद १' } })
    expect(notes(injunction).some((one) => one.kind === 'party_count' && one.detail === 'one_plaintiff')).toBe(true)
  })

  it.each([
    'आदेश दिनांक___को पारित हुआ।',
    'The order dated __ was passed.',
  ])('notes the blank left in %s', (text) => {
    const m = paper('notice_tpa_106', 'en', {
      notice_subject: sec('notice_subject', 'Notice to vacate the shop.'),
      notice_body: sec('notice_body', `Zorvan Quillfeather gives this notice to Mirel Tandakar. ${text}`),
    })
    expect(notes(m).some((one) => one.kind === 'blank_left')).toBe(true)
  })
})
