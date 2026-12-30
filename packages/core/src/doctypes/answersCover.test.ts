// Every question of every paper type and where its answer goes: the section request, the fixed text printed on the
// paper, or neither. Invented data only. The table below is the cover: no question is left without a destination,
// and the count per paper type pins each question list so none is removed.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './index'
import { docAnswerLines } from '../docAnswers'
import { printedTexts } from '../printedTexts'
import { documentTitleHeadingFor } from '../buildDocument'
import { demandParagraph } from '../noticeDemand'
import { formatSuitCourtAnswer } from '../civilCourts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { toPromptMatter } from '../sections'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocTypeDefinition } from '../doctype'
import type { MatterBodyV1, SectionDraft } from '../matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

// The number of questions each paper type asks. A question removed from a definition fails this table.
const QUESTION_COUNTS: Readonly<Record<string, number>> = {
  petition: 7, stay: 1, misc_application: 1, condonation_application: 2, early_hearing_application: 2,
  amendment_application: 2, substitution_application: 4, interim_relief_application: 4, injunction_application: 7,
  notice_tpa_106: 4, notice_ni_138: 6, replication: 1, rejoinder: 1, evidence_affidavit: 3, first_appeal: 4,
  second_appeal: 5, fafo: 4, special_appeal: 4, counter_affidavit: 2, other_party_application: 6,
  interim_order_application: 7, criminal_application: 20, writ_rejoinder_affidavit: 3,
}

// Questions whose answer is printed as fixed text on a new draft (paperLayout 2: an old draft keeps only the Filed
// under line on a notice and no cause-title question on the evidence affidavit; see the layout test below). Every
// other question goes to the section request.
const FIXED: Readonly<Record<string, readonly string[]>> = {
  petition: ['earlier_proceedings', 'maintainability_alternative_remedy'],
  stay: ['filed_under'],
  misc_application: ['filed_under'],
  condonation_application: ['filed_under'],
  early_hearing_application: ['filed_under'],
  amendment_application: ['filed_under'],
  substitution_application: ['filed_under', 'setting_aside_abatement'],
  interim_relief_application: ['filed_under', 'main_case'],
  injunction_application: ['court', 'suit_number', 'filed_under'],
  notice_tpa_106: ['filed_under', 'sender_label', 'notice_mode', 'notice_address'],
  notice_ni_138: ['filed_under', 'sender_label', 'notice_mode', 'cheque_amount'],
  replication: [],
  rejoinder: [],
  evidence_affidavit: ['court', 'suit_number'],
  first_appeal: ['filed_under'],
  second_appeal: ['filed_under'],
  fafo: ['filed_under'],
  special_appeal: ['filed_under'],
  counter_affidavit: [],
  other_party_application: ['filed_under', 'main_case'],
  interim_order_application: ['filed_under', 'main_case'],
  criminal_application: ['filed_under', 'before_arrest', 'which_application', 'fir_number_date', 'police_station',
    'offence_sections', 'maximum_punishment', 'arrest_date', 'custody_period', 'trial_stage', 'witnesses_cited',
    'witnesses_examined', 'other_cases', 'earlier_bail', 'pending_bail', 'co_accused_bail', 'warrant_issued',
    'proclaimed'],
  writ_rejoinder_affidavit: [],
}

// Conditions the code applies to a fixed destination: a question listed in FIXED prints there only in this state.
// Wording doubts left open (not settled here, no wording invented): which line the notice signature carries when
// both the saved counselFor line and a typed sender_label are present, and which address governs when the typed
// notice_address and the party register's address differ.
const FIXED_CONDITIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  notice_tpa_106: {
    sender_label: 'prints only when Case details counselFor is empty and an advocate is named',
    notice_address: 'prints only when the addressee party has no address in the party register',
  },
  notice_ni_138: {
    sender_label: 'prints only when Case details counselFor is empty and an advocate is named',
  },
  petition: {
    earlier_proceedings: 'prints the written answer only when Case details earlierPetition is filed and the answer is stored in the interview entry',
    maintainability_alternative_remedy: 'prints only from the interview entry',
  },
}

const ANSWER = (key: string): string => `Zq${key}zq`
const answerOf = (q: DocTypeDefinition['questions'][number]): string | boolean => {
  if (q.kind === 'yes_no') return true
  if (q.kind === 'court') return formatSuitCourtAnswer('district_judge', '3')
  if (q.key === 'main_case') return '45 of 2026'
  return ANSWER(q.key)
}
const expectedAnswer = (q: DocTypeDefinition['questions'][number]): string =>
  (q.kind === 'yes_no' ? 'Yes' : q.kind === 'court' ? 'District Judge, Court No. 3'
    : q.key === 'main_case' ? '45 of 2026' : ANSWER(q.key))

const sec = (id: string, text: string): SectionDraft => ({
  sectionId: id as never, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${id}-1`, text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }],
})

const newPaper = (d: DocTypeDefinition): MatterBodyV1 => {
  const docAnswers: Record<string, string | boolean> = {}
  const interview: { key: string; answer: string; notApplicable: boolean; answeredAt: string }[] = []
  for (const q of d.questions) {
    if (q.interviewKey === null) docAnswers[q.key] = answerOf(q)
    else interview.push({ key: q.interviewKey, answer: q.kind === 'yes_no' ? 'Yes' : ANSWER(q.key),
      notApplicable: false, answeredAt: AT })
  }
  const sections: Record<string, SectionDraft> = {}
  for (const s of d.sections) if (s.source === 'model') sections[s.key] = sec(s.key, 'Invented drafted words.')
  const dateValues: Record<string, string> = {}
  for (const field of d.dateFields) dateValues[field.key] = '2030-01-10'
  const printsMainCase = d.questions.some((q) => q.key === 'main_case')
  return {
    ...emptyMatter(), docTypeId: d.id, paperLayout: 2, draftLanguage: 'en', docAnswers, interview,
    sections: sections as MatterBodyV1['sections'], dateValues,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
      caseNumber: printsMainCase ? '' : 'Invented No. 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: '', earlierPetition: 'filed',
      deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  } as unknown as MatterBodyV1
}

const fixedTexts = (m: MatterBodyV1, id: string) => printedTexts(m, id, tpl())
const placeText = (m: MatterBodyV1, id: string, place: string): string =>
  fixedTexts(m, id).filter((p) => p.place === place).map((p) => p.text).join('\n')

describe('the cover of answers: every question asked and where its answer goes', () => {
  it('keeps every question of every paper type, and no paper type is left out of the table', () => {
    expect(ALL_DEFINITIONS.map((d) => d.id).sort()).toEqual(Object.keys(QUESTION_COUNTS).sort())
    expect(ALL_DEFINITIONS.map((d) => d.id).sort()).toEqual(Object.keys(FIXED).sort())
    for (const d of ALL_DEFINITIONS) {
      expect(d.questions.length, d.id).toBe(QUESTION_COUNTS[d.id])
      for (const key of FIXED[d.id] ?? []) {
        expect(d.questions.some((q) => q.key === key), `${d.id}/${key}`).toBe(true)
      }
    }
  })

  it('lists main_case as fixed text on the applications that print it as the case number', () => {
    for (const id of ['other_party_application', 'interim_order_application', 'interim_relief_application']) {
      const d = ALL_DEFINITIONS.find((one) => one.id === id)!
      const base = newPaper(d)
      const m = { ...base, docAnswers: { ...base.docAnswers, main_case: '45 of 2026' },
        caseDetails: { ...base.caseDetails, caseNumber: '' } } as MatterBodyV1
      expect(placeText(m, id, 'Case details, case number'), id).toContain('45 of 2026')
      expect(FIXED[id], id).toContain('main_case')
    }
  })

  it('notice sender_label: the table records it prints only with no saved counselFor and an advocate named', () => {
    const d = ALL_DEFINITIONS.find((one) => one.id === 'notice_tpa_106')!
    const base = newPaper(d)
    const withSaved = { ...base, caseDetails: { ...base.caseDetails, counselFor: 'Advocate for the Petitioner' } } as MatterBodyV1
    expect(placeText(withSaved, 'notice_tpa_106', 'Notice closing, signature')).toBe('Advocate for the Petitioner')
    const noAdvocate = { ...base, caseDetails: { ...base.caseDetails, advocateName: '' } } as MatterBodyV1
    expect(placeText(noAdvocate, 'notice_tpa_106', 'Notice closing, line 1')).toBe('Zorvan Quillfeather')
    for (const m of [withSaved, noAdvocate]) {
      expect(printedTexts(m, 'notice_tpa_106', tpl()).map((p) => p.text).join('\n')).not.toContain(ANSWER('sender_label'))
      expect(docAnswerLines(d, m.docAnswers).some((line) => line.answer === ANSWER('sender_label'))).toBe(true)
    }
    expect(FIXED_CONDITIONS.notice_tpa_106?.sender_label)
      .toBe('prints only when Case details counselFor is empty and an advocate is named')
  })

  it('notice_address: the table records the party register address prints first', () => {
    const d = ALL_DEFINITIONS.find((one) => one.id === 'notice_tpa_106')!
    const base = newPaper(d)
    const m = {
      ...base,
      parties: base.parties.map((party) => (party.role === 'respondent'
        ? { ...party, address: '12 Invented Lane' } : party)),
    } as MatterBodyV1
    expect(placeText(m, 'notice_tpa_106', 'Notice opening, addressee 1 address')).toBe('12 Invented Lane')
    expect(printedTexts(m, 'notice_tpa_106', tpl()).map((p) => p.text).join('\n'))
      .not.toContain(ANSWER('notice_address'))
    expect(docAnswerLines(d, m.docAnswers).some((line) => line.answer === ANSWER('notice_address'))).toBe(true)
    expect(FIXED_CONDITIONS.notice_tpa_106?.notice_address)
      .toBe('prints only when the addressee party has no address in the party register')
  })

  it('carries interviewKey answers in the request as the app builds it, from matter.interview', () => {
    for (const d of ALL_DEFINITIONS) {
      const m = newPaper(d)
      const prompt = toPromptMatter(m)
      // buildDocRequest and buildSectionRequest put docAnswerLines in matter.answers and send matter.interview as is.
      const requestAnswers = [...prompt.answers, ...docAnswerLines(d, m.docAnswers)]
      for (const q of d.questions) {
        if (q.interviewKey === null) {
          expect(requestAnswers, `${d.id}/${q.key}`).toContainEqual({ question: q.label, answer: expectedAnswer(q) })
        } else {
          const answer = q.kind === 'yes_no' ? 'Yes' : expectedAnswer(q)
          expect(prompt.interview, `${d.id}/${q.key}`).toContainEqual({ key: q.interviewKey, answer })
        }
      }
    }
  })

  it('carries every doc-answer question in its section request, in order, Yes or No and court words', () => {
    for (const d of ALL_DEFINITIONS) {
      const m = newPaper(d)
      const asked = d.questions.filter((q) => q.interviewKey === null)
      const lines = docAnswerLines(d, m.docAnswers)
      expect(lines.map((l) => l.question), d.id).toEqual(asked.map((q) => q.label))
      for (const q of asked) {
        const line = lines.find((l) => l.question === q.label)
        expect(line?.answer, `${d.id}/${q.key}`).toBe(expectedAnswer(q))
      }
    }
  })

  it('prints each fixed answer on the new paper, and every other answer goes to the section request alone', () => {
    for (const d of ALL_DEFINITIONS) {
      const m = newPaper(d)
      const texts = fixedTexts(m, d.id)
      const allText = texts.map((p) => p.text).join('\n')
      const fixed = new Set(FIXED[d.id] ?? [])
      for (const q of d.questions) {
        const value = expectedAnswer(q)
        const variantTitle = d.titleVariants?.find((v) => v.question === q.key && v.answer === true)?.title
        const printed = fixed.has(q.key)
        if (!printed) {
          // Not fixed text: it is carried by the section request (proved above), not printed raw on the paper.
          expect(allText, `${d.id}/${q.key} prints no fixed text`).not.toContain(expectedAnswer(q))
          continue
        }
        if (q.key === 'filed_under') {
          expect(placeText(m, d.id, 'Filed under, provision'), `${d.id}/${q.key}`).toContain(ANSWER(q.key))
        } else if (q.key === 'main_case') {
          expect(placeText(m, d.id, 'Case details, case number'), `${d.id}/${q.key}`).toContain('45 of 2026')
        } else if (q.key === 'notice_mode') {
          expect(placeText(m, d.id, 'Notice opening, mode'), `${d.id}/${q.key}`).toContain(ANSWER(q.key))
        } else if (q.key === 'notice_address') {
          expect(placeText(m, d.id, 'Notice opening, addressee 1 address'), `${d.id}/${q.key}`)
            .toContain(ANSWER(q.key))
        } else if (q.key === 'sender_label') {
          expect(placeText(m, d.id, 'Notice closing, signature'), `${d.id}/${q.key}`).toContain(ANSWER(q.key))
        } else if (q.key === 'cheque_amount') {
          expect(demandParagraph({ docAnswers: { cheque_amount: ANSWER(q.key) } }), `${d.id}/${q.key}`)
            .toContain(ANSWER(q.key))
        } else if (variantTitle !== undefined) {
          expect(documentTitleHeadingFor(d, m), `${d.id}/${q.key}`).toBe(variantTitle)
        } else if (d.causeTitleQuestions?.court === q.key) {
          expect(placeText(m, d.id, 'Cause title, court line'), `${d.id}/${q.key}`).toContain(value)
        } else if (d.causeTitleQuestions?.suitNumber === q.key) {
          expect(placeText(m, d.id, 'Cause title, suit number'), `${d.id}/${q.key}`).toContain(value)
        } else if (d.answersTable?.rows.some((r) => r.kind === 'answer' && r.question === q.key)) {
          expect(placeText(m, d.id, 'Table of particulars'), `${d.id}/${q.key}`).toContain(value)
        } else if (q.key === 'earlier_proceedings') {
          expect(placeText(m, d.id, 'Earlier proceedings, written answer'), `${d.id}/${q.key}`).toContain(ANSWER(q.key))
        } else if (q.key === 'maintainability_alternative_remedy') {
          expect(placeText(m, d.id, 'Alternative remedy, written answer'), `${d.id}/${q.key}`)
            .toContain(ANSWER(q.key))
        } else {
          expect(allText, `${d.id}/${q.key}`).toContain(value)
        }
      }
    }
  })

  it('sends No for every yes/no question answered No and falls back to the definition title', () => {
    for (const d of ALL_DEFINITIONS) {
      const base = newPaper(d)
      const docAnswers: Record<string, string | boolean> = { ...base.docAnswers }
      const yesNo = d.questions.filter((q) => q.kind === 'yes_no' && q.interviewKey === null)
      for (const q of yesNo) docAnswers[q.key] = false
      const m = { ...base, docAnswers } as MatterBodyV1
      const lines = docAnswerLines(d, docAnswers)
      for (const q of yesNo) {
        expect(lines.find((l) => l.question === q.label)?.answer, `${d.id}/${q.key}`).toBe('No')
        const variant = d.titleVariants?.find((v) => v.question === q.key && v.answer === true)
        if (variant !== undefined) expect(documentTitleHeadingFor(d, m), `${d.id}/${q.key}`).toBe(d.title)
      }
    }
  })

  it('old drafts keep only the fixed answers their layout prints and carry the rest in the request', () => {
    for (const layout of [undefined, 1]) {
      const evidence = ALL_DEFINITIONS.find((one) => one.id === 'evidence_affidavit')!
      const oldEvidence = { ...newPaper(evidence), paperLayout: layout } as MatterBodyV1
      const evTexts = printedTexts(oldEvidence, 'evidence_affidavit', tpl())
      expect(evTexts.some((p) => p.place === 'Cause title, court line'), String(layout)).toBe(false)
      expect(evTexts.some((p) => p.place === 'Cause title, suit number'), String(layout)).toBe(false)
      expect(evTexts.map((p) => p.text).join('\n')).not.toContain('District Judge, Court No. 3')
      expect(docAnswerLines(evidence, oldEvidence.docAnswers).map((l) => l.question)).toEqual(
        evidence.questions.filter((q) => q.interviewKey === null).map((q) => q.label))

      const notice = ALL_DEFINITIONS.find((one) => one.id === 'notice_tpa_106')!
      const oldNotice = { ...newPaper(notice), paperLayout: layout } as MatterBodyV1
      const nTexts = printedTexts(oldNotice, 'notice_tpa_106', tpl())
      for (const place of ['Notice closing, signature', 'Notice opening, mode', 'Notice opening, addressee 1 address']) {
        expect(nTexts.some((p) => p.place === place), `${String(layout)} ${place}`).toBe(false)
      }
      expect(placeText(oldNotice, 'notice_tpa_106', 'Filed under, provision')).toContain(ANSWER('filed_under'))
      for (const q of notice.questions) {
        expect(docAnswerLines(notice, oldNotice.docAnswers), `notice/${q.key}`)
          .toContainEqual({ question: q.label, answer: expectedAnswer(q) })
      }
    }
  })

  it('petition written answers print only from the interview entry with earlierPetition filed', () => {
    const d = ALL_DEFINITIONS.find((one) => one.id === 'petition')!
    const m = newPaper(d)
    expect(placeText(m, 'petition', 'Earlier proceedings, written answer')).toContain(ANSWER('earlier_proceedings'))
    const unset = { ...m, caseDetails: { ...m.caseDetails, earlierPetition: undefined } } as MatterBodyV1
    expect(printedTexts(unset, 'petition', tpl()).some((p) => p.place === 'Earlier proceedings, written answer')).toBe(false)
    const none = { ...m, caseDetails: { ...m.caseDetails, earlierPetition: 'none_filed' } } as MatterBodyV1
    expect(printedTexts(none, 'petition', tpl()).some((p) => p.place === 'Earlier proceedings, written answer')).toBe(false)
    const docStored = { ...m, interview: [],
      docAnswers: { earlier_proceedings: ANSWER('earlier_proceedings') } } as MatterBodyV1
    expect(printedTexts(docStored, 'petition', tpl()).some((p) => p.place === 'Earlier proceedings, written answer')).toBe(false)
    expect(docAnswerLines(d, docStored.docAnswers)).toContainEqual(
      { question: 'Earlier proceedings', answer: ANSWER('earlier_proceedings') })
    const altStored = { ...m, interview: m.interview.filter((entry) => entry.key !== 'maintainability_alternative_remedy'),
      docAnswers: { maintainability_alternative_remedy: ANSWER('maintainability_alternative_remedy') } } as MatterBodyV1
    expect(printedTexts(altStored, 'petition', tpl()).some((p) => p.place === 'Alternative remedy, written answer')).toBe(false)
    expect(docAnswerLines(d, altStored.docAnswers)).toContainEqual(
      { question: 'Maintainability and alternative remedy', answer: ANSWER('maintainability_alternative_remedy') })
  })
})
