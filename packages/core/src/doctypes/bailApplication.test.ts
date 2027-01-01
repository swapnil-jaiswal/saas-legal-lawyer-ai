// The bail application: structure, what it asks, its titles, its table of particulars and what it blocks. Invented words only.
import { describe, expect, it } from 'vitest'
import { applicationIdsFor } from '../filingApplications'
import { buildRegistry } from '../doctypeRegistry'
import { translate } from '../i18n'
import { buildCaseDocument } from '../buildDocument'
import { docAnswerLines, documentTitleFor } from '../docAnswers'
import { printedTexts } from '../printedTexts'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { BLANK_DETAIL } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { DocTypeDefinition } from '../doctype'
import type { CourtTemplateV1 } from '../courtFormat'
import type { ExportGateInput } from '../export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import { ALL_DEFINITIONS } from './index'
import { BAIL_APPLICATION_DEFINITIONS, BAIL_TABLE } from './bailApplication'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'criminal_application'
const definition = (): DocTypeDefinition => {
  const found = BAIL_APPLICATION_DEFINITIONS.find((d) => d.id === ID)
  if (found === undefined) throw new Error(`no definition ${ID}`)
  return found
}
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

// A matter with every section written and every required answer typed, and the provision it is filed under answered.
const filled = (): MatterBodyV1 => {
  const d = definition()
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  const docAnswers = Object.fromEntries(d.questions.filter((q) => q.required === true).map((q) => [q.key, 'Invented answer.']))
  const interview: MatterBodyV1['interview'] = [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }]
  // A paper that prints a cause title is held back before download while either side has no named party.
  const parties: MatterBodyV1['parties'] = [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Applicant', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Invented Opposite party', aliases: [], description: '' },
  ]
  return { ...emptyMatter(), docTypeId: ID, sections, docAnswers, interview, parties }
}

// The table cells the bail application prints for a matter changed by `patch`.
const tableRows = (patch: Partial<MatterBodyV1>): string[][] => {
  let n = 0
  const m: MatterBodyV1 = { ...filled(), ...patch }
  const doc = buildCaseDocument({
    matter: m, document: ID, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'x',
    labels: new Map(), now: NOW, newId: () => `id-${++n}`,
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  }, {
    refs: (text) => ({ text, missingRefs: [], citations: [], damaged: [] }),
    part: () => ({ blocks: [], warnings: [] }),
    indexPlan: () => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }),
  })
  const table = doc.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'table')
  if (table === undefined || table.kind !== 'table') throw new Error('no table')
  return table.rows.map((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
}

const gate = (m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: ID,
} as ExportGateInput)

describe('the bail application definition', () => {
  it('is an unconfirmed High Court application on trial, with its title printed and a before-arrest title variant', () => {
    const d = definition()
    expect([d.id, d.title, d.family, d.forum, d.confirmed, d.parent, d.trial, d.titleHeading, d.dateFields, d.limitationCheck])
      .toEqual([ID, 'Bail application', 'application', 'high_court', false, null, true, true, [], false])
    expect(d.titleVariants).toEqual([{ question: 'before_arrest', answer: true, title: 'Application for anticipatory bail' }])
    expect(d.parties).toEqual([{ role: 'petitioner', label: 'Applicant' }, { role: 'respondent', label: 'Opposite party' }])
    expect(buildRegistry(BAIL_APPLICATION_DEFINITIONS).rejected).toEqual([])
    expect(buildRegistry(ALL_DEFINITIONS).rejected).toEqual([])
  })

  it('has the application, its prayer and a sworn affidavit, numbered on their own, as the other applications do', () => {
    const d = definition()
    expect(d.sections.map((s) => [s.key, s.title, s.source, s.sworn, s.required, s.requiresFacts, s.contextFrom, s.blocksWhenEmpty])).toEqual([
      ['application', 'Application', 'model', false, true, true, [], true],
      ['application_prayer', 'Prayer', 'model', false, true, true, ['application'], true],
      ['application_affidavit', 'Affidavit in support', 'model', true, true, true, ['application', 'application_prayer'], true],
    ])
    expect(d.layout).toEqual([
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'answers_table' },
      { kind: 'model', section: 'application' },
      { kind: 'model', section: 'application_prayer' },
      { kind: 'model', section: 'application_affidavit' },
      { kind: 'part', part: 'verification_block', sectionId: null, closes: 'application_affidavit' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ])
    expect(d.numbering).toEqual({
      application: { group: 'application', style: 'arabic' },
      application_prayer: { group: 'application_prayer', style: 'arabic' },
      application_affidavit: { group: 'application_affidavit', style: 'arabic' },
    })
    expect(d.answersTable).toBe(BAIL_TABLE)
  })

  it('asks the questions in order, with the kinds and the required answers that the export gate checks', () => {
    expect(definition().questions.map((q) => [q.key, q.label, q.kind ?? 'text', q.required ?? false])).toEqual([
      ['filed_under', 'Filed under (section, order or rule, and the Act)', 'text', true],
      ['before_arrest', 'Is this an application for bail before arrest (anticipatory bail)?', 'yes_no', false],
      ['which_application', 'Is this the first, second or a later bail application for this FIR?', 'text', true],
      ['fir_number_date', 'FIR number and date', 'text', true],
      ['police_station', 'Police station, district and State', 'text', true],
      ['offence_sections', 'Sections invoked', 'text', true],
      ['maximum_punishment', 'Maximum punishment prescribed', 'text', false],
      ['arrest_date', 'Date of arrest (write Not arrested if there was no arrest)', 'text', false],
      ['custody_period', 'Total period of custody undergone', 'text', false],
      ['trial_stage', 'Stage of proceedings (investigation, chargesheet, cognizance, framing of charges or trial)', 'text', false],
      ['witnesses_cited', 'Total number of witnesses cited in the chargesheet', 'text', false],
      ['witnesses_examined', 'Number of prosecution witnesses examined', 'text', false],
      ['other_cases', 'Other criminal cases: FIR number and police station, sections, and status', 'text', true],
      ['earlier_bail', 'Earlier bail applications: court, case number and outcome', 'text', true],
      ['pending_bail', 'Is any other bail application pending for this FIR, in any court?', 'text', true],
      ['warrant_issued', 'Was any non-bailable warrant issued? Give the details', 'text', false],
      ['proclaimed', 'Was the applicant declared a proclaimed offender? Give the details', 'text', false],
      ['co_accused_bail', 'Has any co-accused been given bail? Give the court, case number and date', 'text', false],
      ['grounds_for_bail', 'Why should bail be granted?', 'text', false],
      ['affidavit_by', 'Who swears the affidavit, and how is this person related to the applicant?', 'text', true],
      ['special_act', 'Is a special Act invoked? Name the Act, the provision and the bail condition it places', 'text', false],
      ['notice_served', 'Notice to the Public Prosecutor, informant or victim: date and how served', 'text', false],
    ])
    expect(definition().questions.every((q) => q.interviewKey === null)).toBe(true)
    expect(definition().questions.find((q) => q.key === 'filed_under')?.guidance).toBe(
      'Regular bail: section 483 of the BNSS (earlier section 439 of the CrPC). Anticipatory bail: section 482 of the BNSS (earlier section 438).')
    expect(definition().questions.filter((q) => q.guidance !== undefined).map((q) => q.key))
      .toEqual(['filed_under', 'other_cases', 'earlier_bail', 'pending_bail', 'affidavit_by', 'special_act', 'notice_served'])
  })

  it('asks the special Act and notice questions with their hints, and requires the affidavit signer in a new draft only', () => {
    const q = (key: string) => definition().questions.find((one) => one.key === key)
    expect(q('special_act')?.required).toBeUndefined()
    expect(q('notice_served')?.required).toBeUndefined()
    expect(q('affidavit_by')?.required).toBe(true)
    expect(q('affidavit_by')?.requiredInNewDraftsOnly).toBe(true)
    const special = q('special_act')?.guidance ?? ''
    for (const named of ['NDPS Act 1985 s.37', 'UAPA 1967 s.43D(5)', 'PMLA 2002 s.45(1)',
      'SC/ST (Prevention of Atrocities) Act 1989 ss.14A, 15A and 18']) expect(special, named).toContain(named)
    const notice = q('notice_served')?.guidance ?? ''
    for (const named of ['BNSS 2023 s.483(1) and (2)', 'SC/ST Act s.15A(3) and (5)']) expect(notice, named).toContain(named)
    expect(translate('hi', 'doctype.guidance.criminal_application.special_act')).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', 'doctype.guidance.criminal_application.notice_served')).toMatch(/[\u0900-\u097F]/)
  })

  it('names an authorised representative as the deponent when the applicant is in custody', () => {
    const q = definition().questions.find((one) => one.key === 'affidavit_by')
    expect(q?.guidance).toBe('If the applicant is in custody, the affidavit is sworn by an authorised representative.')
    const guide = 'doctype.guidance.criminal_application.affidavit_by'
    expect(translate('en', guide)).toBe(q?.guidance)
    expect(translate('hi', guide)).toMatch(/[\u0900-\u097F]/)
  })

  it('is not offered as the application of another paper, but its own draft names it', () => {
    expect(applicationIdsFor('petition')).not.toContain(ID)
    expect(applicationIdsFor(ID)).toContain(ID)
  })

  it('is offered for a new draft only with the switch for trial papers on', () => {
    const offered = (on: boolean): string[] => ALL_DEFINITIONS.filter((one) => one.trial !== true || on).map((one) => one.id)
    expect(offered(false)).not.toContain(ID)
    expect(offered(true)).toContain(ID)
  })
})

describe('the titles of the bail application', () => {
  it('prints the variant title with a before-arrest yes, and the definition title otherwise', () => {
    const d = definition()
    expect(documentTitleFor(d, { before_arrest: true })).toBe('Application for anticipatory bail')
    expect(documentTitleFor(d, { before_arrest: false })).toBe('Bail application')
    expect(documentTitleFor(d, undefined)).toBe('Bail application')
  })

  it('has a Hindi title and a Hindi variant title in the draft language', () => {
    const d = definition()
    expect(translate('en', `doctype.title.${ID}`)).toBe('Bail application')
    expect(translate('hi', `doctype.title.${ID}`)).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', `doctype.short.${ID}`)).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', `doctype.title_variant.${ID}.before_arrest.yes`)).toMatch(/[\u0900-\u097F]/)
    // A bracketed Hindi word is not printed until a translator confirms it, so a Hindi draft prints the English titles.
    expect(documentTitleFor(d, { before_arrest: true }, 'hi')).toBe('Application for anticipatory bail')
    expect(documentTitleFor(d, { before_arrest: false }, 'hi')).toBe('Bail application')
  })

  it('has Hindi words for every question, and the guidance that the questions carry', () => {
    for (const q of definition().questions) {
      const own = `doctype.question.${ID}.${q.key}`
      const shared = `doctype.question.${q.key}`
      const key = translate('en', own) === own ? shared : own
      expect(translate('en', key), key).toBe(q.label)
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
      if (q.guidance !== undefined) {
        const guide = `doctype.guidance.${ID}.${q.key}`
        expect(translate('en', guide), guide).toBe(q.guidance)
        expect(translate('hi', guide), guide).toMatch(/[\u0900-\u097F]/)
      }
    }
  })
})

describe('the table of particulars of the bail application (the rows, before the slot is joined)', () => {
  it('names a real question in every answer row, once each, and every heading has Hindi words', () => {
    const keys = definition().questions.map((q) => q.key)
    const answered = BAIL_TABLE.rows.flatMap((row) => (row.kind === 'answer' ? [row.question] : []))
    for (const row of BAIL_TABLE.rows) {
      expect(row.label.trim()).not.toBe('')
      expect(row.labelHi).toMatch(/[\u0900-\u097F]/)
    }
    for (const question of answered) expect(keys, question).toContain(question)
    expect(new Set(answered).size).toBe(answered.length)
    expect(BAIL_TABLE.rows.filter((row) => row.kind === 'heading').map((row) => row.label)).toEqual([
      'A. Case details', 'B. Custody', 'C. Status of the trial', 'D. Criminal antecedents', 'E. Bail applications',
      'F. Coercive processes', 'G. Special Act, notice and affidavit',
    ])
  })

  it('prints the answers the table asks for, and no others', () => {
    const answered = BAIL_TABLE.rows.flatMap((row) => (row.kind === 'answer' ? [row.question] : []))
    expect(answered).toEqual(['which_application', 'fir_number_date', 'police_station', 'offence_sections', 'maximum_punishment',
      'arrest_date', 'custody_period', 'trial_stage', 'witnesses_cited', 'witnesses_examined', 'other_cases', 'earlier_bail',
      'pending_bail', 'co_accused_bail', 'warrant_issued', 'proclaimed', 'special_act', 'notice_served', 'affidavit_by'])
  })
})

describe('the bail application contract used to write the model drafting instructions', () => {
  it('keeps its section keys in order and sends every question in order with Yes and No for a yes/no answer', () => {
    const d = definition()
    expect(d.sections.map((s) => s.key)).toEqual(['application', 'application_prayer', 'application_affidavit'])
    const answers: Record<string, string | boolean> = {}
    for (const q of d.questions) if (q.key !== 'before_arrest') answers[q.key] = `Invented ${q.key} answer.`
    answers.filed_under = ''
    for (const [before_arrest, word] of [[true, 'Yes'], [false, 'No']] as const) {
      expect(docAnswerLines(d, { ...answers, before_arrest })).toEqual(d.questions.filter((q) => q.key !== 'filed_under').map((q) => ({
        question: q.label,
        answer: q.key === 'before_arrest' ? word : `Invented ${q.key} answer.`,
      })))
    }
  })

  it('keeps every table heading and answer row, with the label printed in each language, in order', () => {
    expect(BAIL_TABLE.rows.map((row) => (row.kind === 'heading'
      ? ['heading', row.label, row.labelHi]
      : ['answer', row.question, row.label, row.labelHi]))).toEqual([
      ['heading', 'A. Case details', 'क. मामले का विवरण'],
      ['answer', 'which_application', 'Whether first, second or later bail application for this FIR',
        'इस एफ.आई.आर. के लिए पहला, दूसरा या बाद का ज़मानत आवेदन'],
      ['answer', 'fir_number_date', 'FIR number and date', 'एफ.आई.आर. संख्या और तिथि'],
      ['answer', 'police_station', 'Police station, district and State', 'थाना, ज़िला और राज्य'],
      ['answer', 'offence_sections', 'Sections invoked', 'लगाई गई धाराएँ'],
      ['answer', 'maximum_punishment', 'Maximum punishment prescribed', 'निर्धारित अधिकतम दंड'],
      ['heading', 'B. Custody', 'ख. हिरासत'],
      ['answer', 'arrest_date', 'Date of arrest', 'गिरफ़्तारी की तिथि'],
      ['answer', 'custody_period', 'Total period of custody undergone', 'हिरासत में बिताई गई कुल अवधि'],
      ['heading', 'C. Status of the trial', 'ग. विचारण की स्थिति'],
      ['answer', 'trial_stage', 'Stage of proceedings', 'कार्यवाही का चरण'],
      ['answer', 'witnesses_cited', 'Total number of witnesses cited in the chargesheet',
        'आरोप-पत्र में उद्धृत कुल गवाहों की संख्या'],
      ['answer', 'witnesses_examined', 'Number of prosecution witnesses examined', 'परीक्षित अभियोजन गवाहों की संख्या'],
      ['heading', 'D. Criminal antecedents', 'घ. आपराधिक पूर्ववृत्त'],
      ['answer', 'other_cases', 'Other criminal cases', 'अन्य आपराधिक मामले'],
      ['heading', 'E. Bail applications', 'ङ. ज़मानत आवेदन'],
      ['answer', 'earlier_bail', 'Earlier bail applications', 'पूर्व ज़मानत आवेदन'],
      ['answer', 'pending_bail', 'Other bail application pending for this FIR, in any court',
        'इस एफ.आई.आर. में किसी भी न्यायालय में लंबित अन्य ज़मानत आवेदन'],
      ['answer', 'co_accused_bail', 'Co-accused granted bail', 'सह-अभियुक्त को दी गई ज़मानत'],
      ['heading', 'F. Coercive processes', 'च. बाध्यकारी प्रक्रियाएँ'],
      ['answer', 'warrant_issued', 'Whether any non-bailable warrant was issued', 'क्या कोई अजमानतीय वारंट जारी हुआ था'],
      ['answer', 'proclaimed', 'Whether declared a proclaimed offender', 'क्या उद्घोषित अपराधी घोषित किया गया था'],
      ['heading', 'G. Special Act, notice and affidavit', 'छ. विशेष अधिनियम, नोटिस और शपथपत्र'],
      ['answer', 'special_act', 'Special Act invoked and the bail condition it places',
        'लागू विशेष अधिनियम और उसकी ज़मानत शर्त'],
      ['answer', 'notice_served', 'Notice to Public Prosecutor / informant / victim served on (date)',
        'लोक अभियोजक / सूचनाकर्ता / पीड़ित को दिया गया नोटिस (तिथि)'],
      ['answer', 'affidavit_by', 'Affidavit sworn by (relation and authority)',
        'शपथपत्र किसने दिया (संबंध और अधिकार)'],
    ])
    // A Hindi new draft prints each row's Hindi label, not its English one, when every answer is given.
    const labelsOf = (patch: Partial<MatterBodyV1>): string[] => tableRows(patch).map((row) => row[0] ?? '')
    const allAnswered = Object.fromEntries(definition().questions
      .filter((q) => q.kind !== 'yes_no' && q.key !== 'filed_under').map((q) => [q.key, 'Invented base.']))
    expect(labelsOf({ draftLanguage: 'hi', paperLayout: 2, docAnswers: allAnswered }))
      .toEqual(BAIL_TABLE.rows.map((row) => row.labelHi))
    // An old draft (no paperLayout 2) keeps the rows it had, with no new G row.
    const oldRows = BAIL_TABLE.rows.filter((row) => !('newLayoutOnly' in row && row.newLayoutOnly === true))
    expect(labelsOf({ draftLanguage: 'hi' })).toEqual(oldRows.map((row) => row.labelHi))
  })

  it('prints no row and no blank for an unanswered optional question in a new draft', () => {
    const base: Record<string, string | boolean> = Object.fromEntries(
      definition().questions.filter((q) => q.kind !== 'yes_no' && q.key !== 'filed_under').map((q) => [q.key, 'Invented base.']))
    const newDraft = { paperLayout: 2 }
    const rowsOf = (docAnswers: Record<string, string | boolean>, patch: Partial<MatterBodyV1> = {}) =>
      tableRows({ ...newDraft, ...patch, docAnswers })
    // An ordinary typed sentence prints word for word beside its row label.
    expect(rowsOf({ ...base, special_act: 'Invented special answer as typed.' }))
      .toContainEqual(['Special Act invoked and the bail condition it places', 'Invented special answer as typed.'])
    // Empty optional answers print neither a row nor a blank.
    for (const key of ['special_act', 'notice_served']) {
      const label = BAIL_TABLE.rows.find((row) => row.kind === 'answer' && row.question === key)!.label
      const rows = rowsOf({ ...base, [key]: '' })
      expect(rows.map((row) => row[0]), key).not.toContain(label)
      expect(rows.some((row) => row[1] === BLANK_DETAIL), key).toBe(false)
      expect(rowsOf({ ...base, [key]: '   ' }).map((row) => row[0]), key).not.toContain(label)
    }
    // A cleared required answer still prints its row with the blank detail.
    expect(rowsOf({ ...base, affidavit_by: '' }))
      .toContainEqual(['Affidavit sworn by (relation and authority)', BLANK_DETAIL])
    // Hindi prints the Hindi label for an answered row and omits the empty optional one.
    const hiLabel = BAIL_TABLE.rows.find((row) => row.kind === 'answer' && row.question === 'special_act')!.labelHi
    expect(rowsOf({ ...base, special_act: 'Invented Hindi line.', notice_served: '' }, { draftLanguage: 'hi' }))
      .toContainEqual([hiLabel, 'Invented Hindi line.'])
    expect(rowsOf({ ...base, special_act: '' }, { draftLanguage: 'hi' }).map((row) => row[0])).not.toContain(hiLabel)
    // An old draft (no paperLayout 2) prints no G row, keeps the old blank, and stays the same on reopen.
    const old = rowsOf({ ...base, special_act: '' }, { paperLayout: undefined })
    expect(old.map((row) => row[0])).not.toContain('Special Act invoked and the bail condition it places')
    expect(old).toContainEqual(['Maximum punishment prescribed', 'Invented base.'])
    expect(rowsOf({ ...base, maximum_punishment: '' }, { paperLayout: undefined }))
      .toContainEqual(['Maximum punishment prescribed', BLANK_DETAIL])
    const reopened = tableRows({ paperLayout: 2, docAnswers: { ...base, notice_served: 'Invented notice line.' } })
    const again = tableRows({ paperLayout: 2, docAnswers: { ...base, notice_served: 'Invented notice line.' } })
    expect(again).toEqual(reopened)
    expect(reopened).toContainEqual(['Notice to Public Prosecutor / informant / victim served on (date)', 'Invented notice line.'])
  })

  it('prints no section heading without an answer row under it in a new draft, in English and Hindi', () => {
    const required = Object.fromEntries(definition().questions
      .filter((q) => q.required === true && q.kind !== 'yes_no' && q.key !== 'filed_under').map((q) => [q.key, 'Invented answer.']))
    const headingLabels = new Set(BAIL_TABLE.rows.filter((row) => row.kind === 'heading').flatMap((row) => [row.label, row.labelHi]))
    for (const draftLanguage of ['en', 'hi'] as const) {
      for (const docAnswers of [{}, required]) {
        const rows = tableRows({ paperLayout: 2, draftLanguage, docAnswers })
        for (const [at, row] of rows.entries()) {
          if (!headingLabels.has(row[0] ?? '')) continue
          const next = rows.findIndex((one, i) => i > at && headingLabels.has(one[0] ?? ''))
          const under = rows.slice(at + 1, next < 0 ? undefined : next)
          expect(under.some((one) => !headingLabels.has(one[0] ?? '')), `${draftLanguage} ${row[0]}`).toBe(true)
        }
      }
    }
  })

  it('keeps an empty optional row of the original table in a new draft, in English and Hindi', () => {
    const base: Record<string, string | boolean> = Object.fromEntries(
      definition().questions.filter((q) => q.kind !== 'yes_no' && q.key !== 'filed_under').map((q) => [q.key, 'Invented base.']))
    for (const key of ['maximum_punishment', 'arrest_date', 'custody_period', 'trial_stage', 'witnesses_cited',
      'witnesses_examined', 'co_accused_bail', 'warrant_issued', 'proclaimed']) {
      const row = BAIL_TABLE.rows.find((one) => one.kind === 'answer' && one.question === key)
      if (row === undefined || row.kind !== 'answer') throw new Error(`no row ${key}`)
      for (const draftLanguage of ['en', 'hi'] as const) {
        const label = draftLanguage === 'hi' ? row.labelHi : row.label
        expect(tableRows({ paperLayout: 2, draftLanguage, docAnswers: { ...base, [key]: '' } }), `${draftLanguage} ${key}`)
          .toContainEqual([label, BLANK_DETAIL])
      }
    }
  })

  it('prints the edit the advocate makes to any old table answer, and a blank where that answer is cleared', () => {
    const d = definition()
    const oldRows = BAIL_TABLE.rows.filter((row) => !('newLayoutOnly' in row && row.newLayoutOnly === true))
    const answered = oldRows.flatMap((row) => (row.kind === 'answer' ? [row.question] : []))
    const base: Record<string, string | boolean> = Object.fromEntries(
      d.questions.filter((q) => q.kind !== 'yes_no' && q.key !== 'filed_under').map((q) => [q.key, 'Invented base.']))
    for (const key of answered) {
      const label = oldRows.find((row) => row.kind === 'answer' && row.question === key)!.label
      const edited = `Invented edit of ${key}.`
      expect(tableRows({ docAnswers: { ...base, [key]: edited } }), key).toContainEqual([label, edited])
      expect(tableRows({ docAnswers: { ...base, [key]: '' } }), key).toContainEqual([label, BLANK_DETAIL])
    }
  })
})

describe('the export gate of the bail application', () => {
  it('lets a filled draft through', () => {
    const g = gate(filled())
    expect(g.canExport, JSON.stringify(g.blockedBy)).toBe(true)
  })

  it('requires the affidavit signer in a new draft only', () => {
    const m = filled()
    const docAnswers = { ...m.docAnswers, affidavit_by: '' }
    const label = 'Who swears the affidavit, and how is this person related to the applicant?'
    const missing = (matter: MatterBodyV1): readonly string[] =>
      gate(matter).items.find((one) => one.id === 'required_answer_missing')?.detail ?? []
    expect(missing({ ...m, docAnswers })).not.toContain(label)
    expect(missing({ ...m, docAnswers, paperLayout: 2 })).toContain(label)
    expect(gate({ ...m, docAnswers }).canExport).toBe(true)
    expect(gate({ ...m, docAnswers, paperLayout: 2 }).canExport).toBe(false)
  })

  it.each(['which_application', 'fir_number_date', 'police_station', 'offence_sections', 'other_cases', 'earlier_bail', 'pending_bail'])(
    'blocks when the required answer %s is empty', (key) => {
      const m = filled()
      const docAnswers = { ...m.docAnswers, [key]: '' }
      expect(gate({ ...m, docAnswers }).canExport).toBe(false)
    })

  it('blocks when a section is empty', () => {
    const m = filled()
    const sections = { ...m.sections }
    delete sections.application_prayer
    expect(gate({ ...m, sections }).canExport).toBe(false)
  })
})

describe('the printed title of the bail application', () => {
  it.each([['en', true], ['hi', true], ['en', false]] as const)('stands above the table in the %s draft, before arrest %s', (lang, before) => {
    let n = 0
    const m = filled()
    const doc = buildCaseDocument({
      matter: { ...m, draftLanguage: lang, docAnswers: { ...m.docAnswers, before_arrest: before } },
      document: ID, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'x',
      labels: new Map(), now: NOW, newId: () => `id-${++n}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    }, {
      refs: (text) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: () => ({ blocks: [], warnings: [] }),
      indexPlan: () => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }),
    })
    const table = doc.sections.findIndex((s) => s.blocks.some((b) => b.kind === 'table'))
    const title = doc.sections[table - 1]?.blocks[0]
    expect(title?.kind === 'heading' ? title.runs.map((r) => r.text).join('') : null)
      .toBe(before ? 'Application for anticipatory bail' : 'Bail application')
  })

  it.each([['en', true], ['en', false]] as const)('records the title the bail file really prints, in the %s draft before arrest %s', (lang, before) => {
    const base = filled()
    const m = { ...base, draftLanguage: lang, docAnswers: { ...base.docAnswers, before_arrest: before } }
    const printed = printedTexts(m, ID, template())
    const title = printed.find((one) => one.itemId === 'document_title_heading')
    expect(title?.text).toBe(before ? 'Application for anticipatory bail' : 'Bail application')
    expect(printed.some((one) => one.text === 'Bail application' && before)).toBe(false)
  })

  it.each([['en', 'Application'], ['hi', 'आवेदन']] as const)('names the paper once: the body heading stays the section title in a %s draft', (lang, heading) => {
    let n = 0
    const m = filled()
    const doc = buildCaseDocument({
      matter: { ...m, draftLanguage: lang, docAnswers: { ...m.docAnswers, before_arrest: true } },
      document: ID, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'x',
      labels: new Map(), now: NOW, newId: () => `id-${++n}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    }, {
      refs: (text) => ({ text, missingRefs: [], citations: [], damaged: [] }),
      part: () => ({ blocks: [], warnings: [] }),
      indexPlan: () => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }),
    })
    const body = doc.sections.find((s) => s.sectionId === 'application')
    const head = body?.blocks.find((b) => b.kind === 'heading')
    expect(head?.kind === 'heading' ? head.runs.map((r) => r.text).join('') : null).toBe(heading)
    const headings = doc.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : [])))
    expect(headings.filter((text) => text === 'Application for anticipatory bail')).toHaveLength(1)
  })
})
