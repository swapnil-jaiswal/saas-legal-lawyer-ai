// The paper headings of notices, counter affidavit, applications and appeals, and the interview topics each paper
// no longer asks. Made-up words and data only.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { interviewAsksTopic } from './interviewTopics'
import { toPromptMatter } from './sections'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { printedTexts } from './printedTexts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { translate } from './i18n'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const make = (docTypeId: DocumentId, sections: Record<string, SectionDraft>, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '', paperLayout: 2,
  stay: { sought: false, interimRelief: '' }, docTypeId,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' },
  sections: sections as MatterBodyV1['sections'], ...over,
}) as MatterBodyV1
const build = (m: MatterBodyV1, document: DocumentId): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: paragraphLabels(m, document, tpl().numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const blocks = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((s) => s.blocks)
const text = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const headings = (doc: CaseDocument): string[] => blocks(doc).filter((b) => b.kind === 'heading').map(text)

describe('notice paper', () => {
  it.each(['notice_tpa_106', 'notice_ni_138'])('%s prints LEGAL NOTICE, one Subject line, no section headings, body numbered 1..n', (id) => {
    const m = make(id, {
      notice_subject: sec('notice_subject', ['Vacate the made-up shop by the first of March.']),
      notice_body: sec('notice_body', ['The shop was let on rent.', 'No rent was paid.', 'This notice ends the tenancy.']),
    }, { docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    const doc = build(m, id)
    expect(headings(doc)[0]).toBe('LEGAL NOTICE')
    expect(headings(doc)).not.toContain('Subject of the notice')
    expect(headings(doc)).not.toContain('Body of the notice')
    const lines = blocks(doc).map(text)
    expect(lines).toContain('Subject: Vacate the made-up shop by the first of March.')
    const body = doc.sections.find((s) => s.sectionId === 'notice_body')!
    expect(body.blocks.flatMap((b) => b.kind === 'paragraph' ? [b.label] : [])).toEqual(['1', '2', '3'])
  })

  it('keeps the screen line out of the paper and translates it on the screen', () => {
    const question = definitionFor('notice_tpa_106')?.questions.find((q) => q.key === 'notice_mode')
    expect(question?.guidance).toBe('Check which tenancy law applies to this property before you send the notice.')
    expect(translate('hi', 'doctype.guidance.notice_tpa_106.notice_mode')).not.toBe('doctype.guidance.notice_tpa_106.notice_mode')
    const m = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Vacate the made-up shop.']),
      notice_body: sec('notice_body', ['The shop was let on rent.']),
    })
    expect(build(m, 'notice_tpa_106').sections.flatMap((s) => s.blocks).map(text).join('\n'))
      .not.toContain('Check which tenancy law applies')
  })

  it.each(['territorial_jurisdiction', 'earlier_proceedings', 'necessary_parties', 'urgency', 'delay'] as const)('a notice asks no %s', (topic) => {
    expect(interviewAsksTopic('notice_tpa_106', topic)).toBe(false);
    expect(interviewAsksTopic('notice_ni_138', topic)).toBe(false);
  });

  it('keeps a stored delay answer in use for a notice though the topic is hidden', () => {
    const m = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Invented subject.']),
      notice_body: sec('notice_body', ['Invented body.']),
    }, { interview: [{ key: 'delay', answer: 'Stored invented delay answer.', notApplicable: false, answeredAt: AT }] });
    expect(toPromptMatter(m).interview).toContainEqual({ key: 'delay', answer: 'Stored invented delay answer.' });
  });

  it('prints the Hindi title and subject word on a Hindi notice', () => {
    const m = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['First subject para.', 'Second subject para.']),
      notice_body: sec('notice_body', ['Body one.']),
    }, { draftLanguage: 'hi', docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    const doc = build(m, 'notice_tpa_106')
    expect(headings(doc)).toEqual(['विधिक नोटिस'])
    const lines = blocks(doc).map(text)
    expect(lines).toContain('विषय: First subject para. Second subject para.')
    expect(lines.join('\n')).not.toContain('LEGAL NOTICE')
    expect(lines.join('\n')).not.toContain('Subject:')
  })

  it('drops a typed Subject: or विषय: from the printed subject and keeps the stored text', () => {
    const typed = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Subject: Vacate the made-up shop.']),
      notice_body: sec('notice_body', ['The shop was let on rent.']),
    }, { docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    const lines = blocks(build(typed, 'notice_tpa_106')).map(text)
    expect(lines).toContain('Subject: Vacate the made-up shop.')
    expect(lines.join('\n')).not.toContain('Subject: Subject:')
    expect(typed.sections.notice_subject?.revisions[0]?.paragraphs[0]?.text).toBe('Subject: Vacate the made-up shop.')
    const hindi = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['विषय: दुकान खाली करें।']),
      notice_body: sec('notice_body', ['दुकान किराए पर दी गई थी।']),
    }, { draftLanguage: 'hi', docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    const hindiLines = blocks(build(hindi, 'notice_tpa_106')).map(text)
    expect(hindiLines).toContain('विषय: दुकान खाली करें।')
    expect(hindiLines.join('\n')).not.toContain('विषय: विषय:')
    const printed = printedTexts(typed, 'notice_tpa_106', tpl())
      .filter((entry) => entry.sectionId === 'notice_subject' && entry.place.startsWith('Subject of the notice'))
    expect(printed[0]?.text).toBe('Subject: Vacate the made-up shop.')
  })

  it('drops a typed Subject:- and prints no subject line when only the label is typed', () => {
    const typed = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Subject:- Dishonour of the made-up cheque.']),
      notice_body: sec('notice_body', ['The shop was let on rent.']),
    }, { docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    const lines = blocks(build(typed, 'notice_tpa_106')).map(text)
    expect(lines).toContain('Subject: Dishonour of the made-up cheque.')
    expect(lines.join('\n')).not.toContain('Subject: -')
    const hindi = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['विषय:- दुकान खाली करें।']),
      notice_body: sec('notice_body', ['दुकान किराए पर दी गई थी।']),
    }, { draftLanguage: 'hi', docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
    expect(blocks(build(hindi, 'notice_tpa_106')).map(text)).toContain('विषय: दुकान खाली करें।')
    for (const [lang, only] of [['en', 'Subject:'], ['hi', 'विषय:']] as const) {
      const m = make('notice_tpa_106', {
        notice_subject: sec('notice_subject', [only]),
        notice_body: sec('notice_body', ['Body one.']),
      }, { draftLanguage: lang, docAnswers: { filed_under: 'Section 106 of the Invented Act' } })
      const subjectLines = blocks(build(m, 'notice_tpa_106')).map(text).filter((line) => /^(?:Subject:|विषय:)/.test(line))
      expect(subjectLines, `${lang} build`).toEqual([])
      const printed = printedTexts(m, 'notice_tpa_106', tpl()).filter((entry) => entry.sectionId === 'notice_subject')
      expect(printed, `${lang} printed`).toEqual([])
    }
  })

  it('reads each notice subject paragraph under its own id in printedTexts', () => {
    const one = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Vacate as stated in paragraph {{para:notice_body-1}} of this notice.']),
      notice_body: sec('notice_body', ['Body one.']),
    })
    const single = printedTexts(one, 'notice_tpa_106', tpl())
      .filter((entry) => entry.sectionId === 'notice_subject' && entry.place.startsWith('Subject of the notice'))
    expect(single.map((entry) => entry.itemId)).toEqual(['notice_subject-1'])
    expect(single[0]?.text).toBe('Subject: Vacate as stated in paragraph {{para:notice_body-1}} of this notice.')
    const two = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['First subject para.', 'Second subject para.']),
      notice_body: sec('notice_body', ['Body one.']),
    })
    const split = printedTexts(two, 'notice_tpa_106', tpl())
      .filter((entry) => entry.sectionId === 'notice_subject' && entry.place.startsWith('Subject of the notice'))
    expect(split.map((entry) => entry.itemId)).toEqual(['notice_subject-1', 'notice_subject-2'])
    expect(split[1]?.text).toBe('Subject: Second subject para.')
  })
})

describe('counter affidavit paper', () => {
  const sections = () => ({
    preliminary_submissions: sec('preliminary_submissions', ['Invented preliminary one.', 'Invented preliminary two.']),
    para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
    verification: sec('verification', ['Invented verification.']),
  })

  it('prints the respondent number above the oath and keeps the numbering run', () => {
    const doc = build(make('counter_affidavit', sections()), 'counter_affidavit')
    const order = doc.sections.map((s) => s.part).filter((p) => p !== null)
    const titleAt = blocks(doc).findIndex((b) => b.kind === 'heading' && text(b) === 'COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. 1')
    const oathAt = blocks(doc).findIndex((b) => b.kind === 'paragraph' && text(b).startsWith('I, Mirel Tandakar'))
    expect(titleAt).toBeGreaterThanOrEqual(0)
    expect(titleAt).toBeLessThan(oathAt)
    const labels = doc.sections.flatMap((s) => s.blocks)
      .flatMap((b) => b.kind === 'paragraph' && b.label !== null ? [b.label] : [])
    // A new draft prints the verification as one clause without a paragraph number (d7a129ef); the narrative
    // sections keep the run 1..4 (paperLayout 2 in make()), each with the definition's own suffix.
    expect(labels).toEqual(['1.', '2.', '3.', '4.'])
    expect(order).toContain('affidavit_opening')
  })

  it('leaves the app blank when the respondent number is not known, and asks no urgency', () => {
    const blank = make('counter_affidavit', sections(), { parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'r2', role: 'respondent', order: 3, name: 'Kavren Solwick', aliases: [], description: '' },
    ], caseDetails: { deponent: 'Invented Deponent', place: 'Invented Town', date: '2030-01-10' } })
    const doc = build(blank, 'counter_affidavit')
    expect(headings(doc).some((h) => /^COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO\. _+$/.test(h))).toBe(true)
    expect(interviewAsksTopic('counter_affidavit', 'urgency')).toBe(false)
  })

  it('numbers the heading as the cause title numbers the named respondents (unchosen role dropped)', () => {
    const m = make('counter_affidavit', sections(), { parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r0', role: 'respondent', order: 2, name: 'Unchosen Roleparty', aliases: [], description: '',
        roleChosen: false },
      { id: 'r1', role: 'respondent', order: 3, name: 'Mirel Tandakar', aliases: [], description: '' },
    ], caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' } })
    const lines = blocks(build(m, 'counter_affidavit')).map(text)
    expect(lines).toContain('1. Mirel Tandakar')
    expect(headings(build(m, 'counter_affidavit'))).toContain('COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. 1')
  })

  it('continues the respondent numbers through a named proforma respondent', () => {
    const m = make('counter_affidavit', sections(), { parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'pr1', role: 'proforma_respondent', order: 3, name: 'Kavren Solwick', aliases: [], description: '' },
    ], caseDetails: { deponent: 'Kavren Solwick', place: 'Invented Town', date: '2030-01-10' } })
    const lines = blocks(build(m, 'counter_affidavit')).map(text)
    expect(lines).toContain('1. Mirel Tandakar')
    expect(lines).toContain('2. Kavren Solwick')
    expect(headings(build(m, 'counter_affidavit'))).toContain('COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. 2')
  })
})

describe('applications, appeals and writ petitions', () => {
  it('titles each general application by its own title', () => {
    for (const id of ['misc_application', 'condonation_application', 'early_hearing_application',
      'amendment_application', 'substitution_application', 'interim_relief_application']) {
      const definition = definitionFor(id)!
      expect(definition.titleHeading, id).toBe(true)
      const m = make(id, {
        application: sec('application', [`Invented ${id} text.`]),
        application_affidavit: sec('application_affidavit', ['Invented affidavit text.']),
      }, { docAnswers: { filed_under: 'Section 1 of the Invented Act' } })
      expect(headings(build(m, id)), id).toContain(definition.title)
    }
  })

  it('prints MEMO OF APPEAL for every appeal', () => {
    for (const id of ['first_appeal', 'second_appeal', 'fafo', 'special_appeal']) {
      const m = make(id, {
        facts: sec('facts', ['Invented fact.']), grounds_of_appeal: sec('grounds_of_appeal', ['Invented ground.']),
        prayer: sec('prayer', ['Invented prayer.']),
      }, { docAnswers: { filed_under: 'Section 1 of the Invented Act' } })
      expect(headings(build(m, id)), id).toContain('MEMO OF APPEAL')
    }
  })

  it('keeps the writ petition text byte for byte as recorded at the base', () => {
    expect(definitionFor('petition')?.titleHeading).toBeUndefined()
    const m = make('petition', {
      synopsis: sec('synopsis', ['Invented synopsis.']), facts: sec('facts', ['Invented fact.']),
      grounds: sec('grounds', ['Invented ground.']), prayer: sec('prayer', ['Invented prayer.']),
      affidavit: sec('affidavit', ['Invented affidavit.']), verification: sec('verification', ['Invented verification.']),
    }, { paperLayout: undefined })
    const doc = build(m, 'petition')
    expect(headings(doc)).not.toContain('Writ petition')
    expect(createHash('sha256').update(JSON.stringify(doc)).digest('hex'))
      .toBe('2f5f8a39cef3664db95aa827d71b7f7f3daa3efb74ffd01c9abddd159e5c9c35')
    expect(printedTexts(m, 'petition', tpl()).length).toBeGreaterThan(0)
    const fresh = build(make('petition', {
      synopsis: sec('synopsis', ['Invented synopsis.']), facts: sec('facts', ['Invented fact.']),
      grounds: sec('grounds', ['Invented ground.']), prayer: sec('prayer', ['Invented prayer.']),
      affidavit: sec('affidavit', ['Invented affidavit.']), verification: sec('verification', ['Invented verification.']),
    }), 'petition')
    expect(createHash('sha256').update(JSON.stringify(fresh)).digest('hex'))
      .toBe('790b8f03f0731bde7d7c11ddfae4ec20b7ff9b3573ff85e159e4956318728caa')
  })

  it('keeps a begun draft words and answers in the paper and on the record', () => {
    const m = make('notice_tpa_106', {
      notice_subject: sec('notice_subject', ['Stored invented subject words.']),
      notice_body: sec('notice_body', ['Stored invented body words.']),
    }, { interview: [{ key: 'urgency', answer: 'Stored invented urgency answer.', notApplicable: false, answeredAt: AT }] })
    const texts = build(m, 'notice_tpa_106').sections.flatMap((s) => s.blocks).map(text).join('\n')
    expect(texts).toContain('Stored invented subject words.')
    expect(texts).toContain('Stored invented body words.')
    expect(m.interview[0]?.answer).toBe('Stored invented urgency answer.')
  })
})
