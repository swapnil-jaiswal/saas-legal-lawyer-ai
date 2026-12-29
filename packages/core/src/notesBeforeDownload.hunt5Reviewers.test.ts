// Every sentence the reviewers quoted, with the result the release (f98aabb2) gave: a take-back must restore
// the old answer exactly. Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string) => ({
  id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town',
})
const paper = (document: DocumentId, sections: Record<string, SectionDraft>,
  extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: 'en',
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  sections: sections as MatterBodyV1['sections'],
  caseDetails: { court: 'Zq Court', bench: 'Zq Bench', caseNumber: 'Zq 1', advocateName: 'Zq Advocate',
    advocateEnrolment: 'ENR-1', counselFor: 'Zq Side', deponent: 'Zorvan Quillfeather', place: 'Zq Town', date: '1 June 2030' },
  ...extra,
})
const notes = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: m.docTypeId ?? 'petition', template: null, left: [] })
const refs = (m: MatterBodyV1) => notes(m).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail).sort()
const hasBlank = (m: MatterBodyV1) => notes(m).some((one) => one.kind === 'blank_left')

describe('notesBeforeDownload: reviewer sentences keep the release result for references', () => {
  it.each([
    ['The said application was allowed by the trial court', ['application']],
    ['The said application is still pending before the Sessions Court', []],
    ['The said application was withdrawn', []],
    ['The said application was refused', []],
    ['The said application was returned', []],
    ['The application filed before this Court is pending', []],
    ['The application moved by the applicant is pending', []],
    ['If dismissed, the application shall be restored', []],
  ])('application sentence %s on an application paper', (text, expected) => {
    // An application paper speaks of itself: "the said application" is this paper, so it needs no note (gf28).
    const m = paper('misc_application', {
      application: sec('application', text),
      application_affidavit: sec('application_affidavit', 'I say on oath that the facts are true.'),
    })
    expect(refs(m)).toEqual(expected)
  })

  it.each([
    ['उक्त आवेदन अभी लंबित है', []],
    ['उक्त आवेदन नामंजूर कर दिया', []],
  ])('Hindi application sentence %s on an application paper', (text, expected) => {
    const m = paper('misc_application', {
      application: sec('application', text),
      application_affidavit: sec('application_affidavit', 'I say on oath that the facts are true.'),
    }, { draftLanguage: 'hi' })
    expect(refs(m)).toEqual(expected)
  })

  it('The impugned judgment is bad when the facts date only an adjournment order', () => {
    const m = paper('petition', {
      facts: sec('facts', 'The adjournment order dated 12 April 2021 was passed.'),
      grounds: sec('grounds', 'The impugned judgment is bad.'),
    })
    expect(refs(m)).toEqual(['judgment'])
  })

  it('The impugned order when the facts give order No. 4412/B', () => {
    const m = paper('petition', {
      facts: sec('facts', 'Order No. 4412/B was passed.'),
      grounds: sec('grounds', 'The impugned order is without reason.'),
    })
    expect(refs(m)).toEqual([])
  })

  it.each([
    ['अवर न्यायालय ने आदेश दे कर भूल की', ['order']],
    ['आदेश दे दिया गया परन्तु कारण नहीं बताए गए', ['order']],
    ['विद्वान न्यायालय ने आदेश दे दिया है जिसके विरुद्ध यह अपील प्रस्तुत है।', ['order']],
    ['न्यायालय आदेश पारित करे', ['order']],
    // gf40: a bare निर्णय is an ordinary word; only a pointing word ("उक्त निर्णय", "उपर्युक्त निर्णय") makes it a reference.
    ['बिना निर्णय लेना अनुचित है', []],
    ['निर्णय की प्रति प्राप्त करने हेतु', []],
  ])('Hindi sentence %s', (text, expected) => {
    const m = paper('petition', { facts: sec('facts', text) }, { draftLanguage: 'hi' })
    expect(refs(m)).toEqual(expected)
  })

  it.each([
    ['such other order', []],
    ['उचित आदेश पारित करने की कृपा करें', []],
    ['शासनादेश', []],
    // The release read the bare आदेश inside a longer word; the word-edge change that silenced it is taken back.
    ['आदेशानुसार', ['order']],
    ['Order XXXIX', []],
    ['in order to', []],
    ['__init__', []],
  ])('ordinary sentence %s', (text, expected) => {
    const m = paper('petition', { facts: sec('facts', text) }, { draftLanguage: /[\u0900-\u097F]/u.test(text) ? 'hi' : 'en' })
    expect(refs(m)).toEqual(expected)
  })
})

describe('notesBeforeDownload: reviewer sentences keep the release result for blanks', () => {
  it.each([
    ['[insert details of the property]', true],
    ['[insert the facts of the incident here]', true],
    ['[name of the bank]', true],
    ['[name of witness]', true],
    ['[address of the tenant]', true],
    ['[insert the amount claimed]', true],
    ['[date of hearing]', true],
    ['[name of the court]', true],
    ['[amount in words]', false],
    ['[insert case number]', true],
    ['[Date of filing]', true],
    ['[Place of hearing]', true],
    ['[Name of the Court]', true],
    ['The respondent [State] has not filed its reply.', false],
    ['The [state] officials were informed.', false],
    ['यह [राज्य] सरकार का मामला है।', false],
    ['[पिता] ने कहा कि तथ्य सत्य हैं।', false],
  ])('sentence %s gives blank_left %s', (text, expected) => {
    const framed = text.startsWith('[') ? `The order was passed in ${text}.` : text
    const m = paper('petition', { facts: sec('facts', framed) }, { draftLanguage: /[\u0900-\u097F]/u.test(framed) ? 'hi' : 'en' })
    expect(hasBlank(m)).toBe(expected)
  })
})
