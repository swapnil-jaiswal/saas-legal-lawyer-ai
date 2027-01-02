// The substitution application: the optional questions and hints added for new drafts, its table of particulars,
// its old-draft behaviour and its answers sent to the model. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { docAnswerLines, questionShown } from '../docAnswers'
import { printedTexts } from '../printedTexts'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { translate } from '../i18n'
import { hindiTitleVariant } from '../hindiPrint'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { buildRegistry } from '../doctypeRegistry'
import { PAPER_CHOICES_KEY } from '../paperChoices'
import type { DocTypeDefinition } from '../doctype'
import type { DocAnswers } from '../docAnswers'
import type { CourtTemplateV1 } from '../courtFormat'
import type { ExportGateInput } from '../export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import { ALL_DEFINITIONS } from './index'
import { APPLICATION_DEFINITIONS, SUBSTITUTION_TABLE } from './applications'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'substitution_application'
const definition = (): DocTypeDefinition => {
  const found = APPLICATION_DEFINITIONS.find((d) => d.id === ID)
  if (found === undefined) throw new Error(`no definition ${ID}`)
  return found
}
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

const filled = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const d = definition()
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  const parties: MatterBodyV1['parties'] = [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ]
  return { ...emptyMatter(), docTypeId: ID, sections, parties,
    interview: [{ key: 'filed_under', answer: 'Invented provision text', notApplicable: false, answeredAt: NOW }],
    docAnswers: { filed_under: 'Invented provision text' }, ...over }
}

const build = (m: MatterBodyV1): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: ID, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'x',
    labels: new Map(), now: NOW, newId: () => `id-${++n}`,
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  }, {
    refs: (text) => ({ text, missingRefs: [], citations: [], damaged: [] }),
    part: () => ({ blocks: [], warnings: [] }),
    indexPlan: () => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }),
  })
}

const tableRows = (over: Partial<MatterBodyV1>): string[][] => {
  const doc = build(filled(over))
  const table = doc.sections.flatMap((s) => s.blocks).find((b) => b.kind === 'table')
  if (table === undefined || table.kind !== 'table') return []
  return table.rows.map((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
}

const gate = (m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: ID,
} as ExportGateInput)

const ALL: DocAnswers = {
  deceased_party: 'Mirel Tandakar',
  deceased_side: 'the opposite party',
  legal_representatives: 'Rani Kapoor, widow, aged 40, resident of Invented Town',
  right_to_sue_survives: true,
  setting_aside_abatement: true,
  abatement_reason: 'The heirs came to know of the death later.',
}

const LABELS = ['Deceased party', 'Side of the deceased party', 'Date of death', 'Date of knowledge',
  'Legal representatives', 'Right to sue survives', 'Setting aside abatement', 'Reason for the delay']

const headings = (m: MatterBodyV1): string[] => build(m).sections.flatMap((s) => s.blocks)
  .flatMap((b) => (b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : []))

describe('the substitution application definition and its hints', () => {
  it('is a live application in the registry and keeps its old keys, labels, sections and title', () => {
    const d = definition()
    expect(d.trial).toBeUndefined()
    expect(buildRegistry(APPLICATION_DEFINITIONS).rejected).toEqual([])
    expect(buildRegistry(ALL_DEFINITIONS).rejected).toEqual([])
    expect(d.title).toBe('Substitution application')
    expect(d.titleVariants).toEqual([{ question: 'setting_aside_abatement', answer: true,
      title: 'Application for substitution and for setting aside abatement' }])
    expect(d.sections.map((s) => s.key)).toEqual(['application', 'application_affidavit'])
    const old = (key: string) => d.questions.find((q) => q.key === key)
    expect(old('deceased_party')?.label).toBe('Which party has died?')
    expect(old('legal_representatives')?.label).toBe('Who should take the place of that party?')
    expect(old('setting_aside_abatement')?.label).toBe('Is setting aside of abatement also sought?')
    for (const q of d.questions) expect(q.interviewKey).toBeNull()
  })

  it('adds the two hints without a default answer and the optional questions, with no question about 90 days', () => {
    const d = definition()
    expect(d.questions.map((q) => q.key)).toEqual(['filed_under', 'deceased_party', 'deceased_side',
      'legal_representatives', 'setting_aside_abatement', 'right_to_sue_survives', 'abatement_reason'])
    const q = (key: string) => d.questions.find((one) => one.key === key)
    expect(q('filed_under')?.guidance).toBe('Order XXII, Rule 3 if a plaintiff or petitioner died, Rule 4 if a defendant or respondent died; add Rule 9 to set aside the abatement and Rule 11 in an appeal')
    expect(q('filed_under')?.defaultAnswer).toBeUndefined()
    expect(q('legal_representatives')?.guidance).toBe("Each one's name, relation to the deceased, age and address")
    for (const key of ['deceased_side', 'right_to_sue_survives', 'abatement_reason']) {
      expect(q(key)?.required, key).toBeUndefined()
      expect(q(key)?.requiredInNewDraftsOnly, key).toBeUndefined()
    }
    expect(q('right_to_sue_survives')?.kind).toBe('yes_no')
    expect(q('abatement_reason')?.showWhen).toEqual({ question: 'setting_aside_abatement', answer: true })
    expect(JSON.stringify(d)).not.toMatch(/90\s*days?/i)
    expect(d.dateFields.map((f) => f.key)).toEqual(['death_date', 'knowledge_date'])
    for (const key of ['filed_under', 'deceased_side', 'legal_representatives', 'right_to_sue_survives',
      'abatement_reason']) {
      const own = `doctype.question.${ID}.${key}`
      const shared = `doctype.question.${key}`
      const label = translate('en', own) === own ? shared : own
      expect(translate('en', label), key).toBe(q(key)?.label)
      expect(translate('hi', label), key).toMatch(/[\u0900-\u097F]/)
    }
    for (const key of ['filed_under', 'legal_representatives']) {
      const guide = `doctype.guidance.${ID}.${key}`
      expect(translate('en', guide), key).toBe(q(key)?.guidance)
      expect(translate('hi', guide), key).toMatch(/[\u0900-\u097F]/)
    }
  })

  it('has a table of particulars whose every row is for new drafts only and has Hindi words', () => {
    const d = definition()
    expect(d.answersTable).toBe(SUBSTITUTION_TABLE)
    expect(d.layout.some((slot) => slot.kind === 'answers_table')).toBe(true)
    expect(SUBSTITUTION_TABLE.rows.every((row) => row.newLayoutOnly === true)).toBe(true)
    expect(SUBSTITUTION_TABLE.rows.map((row) => row.label)).toEqual(LABELS)
    for (const row of SUBSTITUTION_TABLE.rows) expect(row.labelHi).toMatch(/[\u0900-\u097F]/)
    const answered = SUBSTITUTION_TABLE.rows.flatMap((row) => (row.kind === 'answer' ? [row.question] : []))
    expect(answered).toEqual(['deceased_party', 'deceased_side', 'legal_representatives', 'right_to_sue_survives',
      'setting_aside_abatement', 'abatement_reason'])
    for (const question of answered) expect(d.questions.map((q) => q.key)).toContain(question)
    const dated = SUBSTITUTION_TABLE.rows.flatMap((row) => (row.kind === 'date' ? [row.field] : []))
    expect(dated).toEqual(['death_date', 'knowledge_date'])
    for (const field of dated) expect(d.dateFields.map((f) => f.key)).toContain(field)
  })
})

describe('the substitution table: inputs and exact output', () => {
  it('an old draft (no paperLayout 2) prints no table, and keeps its stops and notes identical to the base', () => {
    const old = filled({ docAnswers: { filed_under: 'Invented provision text' } })
    expect(tableRows({ docAnswers: { filed_under: 'Invented provision text' } })).toEqual([])
    const doc = build(old)
    expect(doc.sections.flatMap((s) => s.blocks).some((b) => b.kind === 'table')).toBe(false)
    expect(printedTexts(old, ID, template()).some((p) => p.place === 'Table of particulars')).toBe(false)
    // Even if new answers and dates sit in an old draft they print nothing and do not block.
    expect(tableRows({ docAnswers: { filed_under: 'Invented provision text', ...ALL },
      dateValues: { death_date: '2031-01-02', knowledge_date: '2031-01-03' } })).toEqual([])
    const before = gate(old)
    const after = gate({ ...old, docAnswers: { filed_under: 'Invented provision text', ...ALL } })
    expect(before.canExport).toBe(true)
    expect(after.canExport).toBe(true)
    expect(after.items.map((item) => [item.id, item.status])).toEqual(before.items.map((item) => [item.id, item.status]))
    expect(build(old).warnings).toEqual(build({ ...old, docAnswers: { filed_under: 'Invented provision text', ...ALL } }).warnings)
    // An old draft holding only its own old answer sends only that line, as at the base.
    expect(docAnswerLines(definition(), { filed_under: 'Invented provision text' }, false)
      .map((line) => line.question)).toEqual(['Filed under (section, order or rule, and the Act)'])
  })

  it('a new draft with nothing answered prints no table and no blank', () => {
    expect(tableRows({ paperLayout: 2 })).toEqual([])
    expect(tableRows({ paperLayout: 2, docAnswers: { filed_under: 'Invented provision text' } })).toEqual([])
    expect(tableRows({ paperLayout: 2, docAnswers: { ...ALL, deceased_party: '' } }))
      .not.toContainEqual(['Deceased party', ''])
  })

  it('a new draft with everything answered prints each row word for word, in English and in Hindi', () => {
    const dates = { death_date: '2031-01-02', knowledge_date: '2031-01-03' }
    const expected = [
      ['Deceased party', 'Mirel Tandakar'],
      ['Side of the deceased party', 'the opposite party'],
      ['Date of death', '2 January 2031'],
      ['Date of knowledge', '3 January 2031'],
      ['Legal representatives', 'Rani Kapoor, widow, aged 40, resident of Invented Town'],
      ['Right to sue survives', 'Yes'],
      ['Setting aside abatement', 'Yes'],
      ['Reason for the delay', 'The heirs came to know of the death later.'],
    ]
    expect(tableRows({ paperLayout: 2, docAnswers: { filed_under: 'Invented provision text', ...ALL }, dateValues: dates }))
      .toEqual(expected)
    const hiLabels = SUBSTITUTION_TABLE.rows.map((row) => row.labelHi)
    const hiRows = tableRows({ paperLayout: 2, draftLanguage: 'hi', dateValues: dates,
      docAnswers: { filed_under: 'आदेश २२ नियम ४', ...ALL } })
    expect(hiRows.map((row) => row[0])).toEqual(hiLabels)
    expect(hiRows[5]?.[1]).toBe(translate('hi', 'doctype.answer.yes'))
    expect(hiRows.map((row) => row[0])).not.toContain('Reason for the delay')
  })

  it('prints the two typed date rows in the table and in the printed texts, in English and in Hindi', () => {
    const dates = { death_date: '2031-01-02', knowledge_date: '2031-01-03' }
    const dated = { paperLayout: 2, docAnswers: { filed_under: 'x', deceased_party: 'Mirel Tandakar' }, dateValues: dates }
    expect(tableRows(dated)).toEqual([
      ['Deceased party', 'Mirel Tandakar'],
      ['Date of death', '2 January 2031'],
      ['Date of knowledge', '3 January 2031'],
    ])
    const m = filled(dated)
    expect(printedTexts(m, ID, template()).filter((p) => p.place === 'Table of particulars').map((p) => p.text))
      .toEqual(expect.arrayContaining(['2 January 2031', '3 January 2031']))
    // A Hindi draft with its date style and Devanagari numerals: both labels and both dates change together.
    const hi = tableRows({ paperLayout: 2, draftLanguage: 'hi', draftNumerals: 'devanagari', dateValues: dates,
      docAnswers: { filed_under: 'x', deceased_party: 'मिरेल टंडकर' },
      [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_dot' } } as Partial<MatterBodyV1>)
    expect(hi).toEqual([
      ['मृतक पक्षकार', 'मिरेल टंडकर'],
      ['मृत्यु की तिथि', '०२.०१.२०३१'],
      ['जानकारी की तिथि', '०३.०१.२०३१'],
    ])
    expect(printedTexts(filled({ paperLayout: 2, draftLanguage: 'hi', draftNumerals: 'devanagari', dateValues: dates,
      docAnswers: { filed_under: 'x' }, [PAPER_CHOICES_KEY]: { dateStyle: 'dmy_dot' } } as Partial<MatterBodyV1>),
    ID, template()).filter((p) => p.place === 'Table of particulars').map((p) => p.text))
      .toEqual(expect.arrayContaining(['०२.०१.२०३१', '०३.०१.२०३१']))
    // An empty or non-ISO stored value prints no row and no blank.
    expect(tableRows({ paperLayout: 2, docAnswers: { filed_under: 'x', deceased_party: 'Mirel Tandakar' },
      dateValues: { death_date: '', knowledge_date: 'not-a-date' } }))
      .toEqual([['Deceased party', 'Mirel Tandakar']])
  })

  it('an old draft with the variant answer true keeps its base headings, with no extra heading or row', () => {
    const old = filled({ docAnswers: { filed_under: 'Invented provision text', setting_aside_abatement: true },
      dateValues: { death_date: '2031-01-02', knowledge_date: '2031-01-03' } })
    expect(headings(old)).toContain('Application for substitution and for setting aside abatement')
    expect(headings(old)).not.toContain('Application')
    expect(tableRows({ docAnswers: { filed_under: 'Invented provision text', setting_aside_abatement: true },
      dateValues: { death_date: '2031-01-02', knowledge_date: '2031-01-03' } })).toEqual([])
    expect(printedTexts(old, ID, template()).some((p) => p.place === 'Table of particulars')).toBe(false)
    const hi = filled({ draftLanguage: 'hi', docAnswers: { filed_under: 'आदेश २२ नियम ४', setting_aside_abatement: true },
      dateValues: { death_date: '2031-01-02', knowledge_date: '2031-01-03' } })
    expect(headings(hi)).toContain(hindiTitleVariant('doctype.title_variant.substitution_application.setting_aside_abatement.yes'))
    expect(headings(hi)).not.toContain(translate('hi', 'sections.title.application'))
  })

  it('a stored reason is neither printed nor sent when the abatement answer is No', () => {
    const stale: DocAnswers = { filed_under: 'x', setting_aside_abatement: false,
      abatement_reason: 'Invented stale reason.' }
    const rows = tableRows({ paperLayout: 2, docAnswers: stale })
    expect(rows).toContainEqual(['Setting aside abatement', 'No'])
    expect(rows.map((row) => row[0])).not.toContain('Reason for the delay')
    const m = filled({ paperLayout: 2, docAnswers: stale })
    expect(printedTexts(m, ID, template()).map((p) => p.text)).not.toContain('Invented stale reason.')
    expect(docAnswerLines(definition(), stale, true).map((line) => line.answer)).not.toContain('Invented stale reason.')
  })

  it('a yes to abatement prints and shows the reason; a no hides it', () => {
    const yes = { filed_under: 'Invented provision text', ...ALL, setting_aside_abatement: true }
    expect(tableRows({ paperLayout: 2, docAnswers: yes })).toContainEqual(
      ['Reason for the delay', 'The heirs came to know of the death later.'])
    expect(questionShown(definition().questions.find((q) => q.key === 'abatement_reason')!, yes)).toBe(true)
    const no: DocAnswers = { filed_under: 'Invented provision text', deceased_party: 'Mirel Tandakar',
      deceased_side: 'the opposite party',
      legal_representatives: 'Rani Kapoor, widow, aged 40, resident of Invented Town',
      right_to_sue_survives: true, setting_aside_abatement: false }
    expect(questionShown(definition().questions.find((q) => q.key === 'abatement_reason')!, no)).toBe(false)
    expect(docAnswerLines(definition(), no).map((line) => line.question)).not.toContain('What is the reason for the delay?')
    const noRows = tableRows({ paperLayout: 2, docAnswers: no })
    expect(noRows).toContainEqual(['Setting aside abatement', 'No'])
    expect(noRows.map((row) => row[0])).not.toContain('Reason for the delay')
  })

  it('covers ordinary sentences, an answer not understood, empty, a draft reopened and the same choice twice', () => {
    const rows = (docAnswers: DocAnswers, over: Partial<MatterBodyV1> = {}) =>
      tableRows({ paperLayout: 2, ...over, docAnswers: { filed_under: 'Invented provision text', ...docAnswers } })
    const cases: { name: string; input: DocAnswers; want: string[][] }[] = [
      { name: 'ordinary sentences as typed',
        input: { deceased_party: '  Mirel Tandakar  ', deceased_side: 'the applicant side',
          legal_representatives: 'Rani Kapoor, daughter, aged 35', right_to_sue_survives: false,
          setting_aside_abatement: true, abatement_reason: '  The heirs learnt later.  ' },
        want: [['Deceased party', 'Mirel Tandakar'], ['Side of the deceased party', 'the applicant side'],
          ['Legal representatives', 'Rani Kapoor, daughter, aged 35'], ['Right to sue survives', 'No'],
          ['Setting aside abatement', 'Yes'], ['Reason for the delay', 'The heirs learnt later.']] },
      { name: 'an answer the table does not know adds no row',
        input: { deceased_party: 'Mirel Tandakar', unknown_extra: 'Invented stray answer.' },
        want: [['Deceased party', 'Mirel Tandakar']] },
      { name: 'empty and whitespace answers add no row',
        input: { deceased_party: '   ', deceased_side: '', legal_representatives: ' ',
          right_to_sue_survives: false, setting_aside_abatement: false, abatement_reason: '   ' },
        want: [['Right to sue survives', 'No'], ['Setting aside abatement', 'No']] },
    ]
    for (const row of cases) expect(rows(row.input), row.name).toEqual(row.want)
    const reopened = rows(ALL)
    expect(rows(ALL)).toEqual(reopened)
    expect(reopened).toEqual(rows(ALL))
    const twice = rows({ ...ALL, setting_aside_abatement: true })
    expect(twice).toEqual(reopened)
    expect(rows({ ...ALL, setting_aside_abatement: true })).toEqual(twice)
  })
})

describe('a date the table prints and the paragraphs do not', () => {
  const withText = (text: string, over: Partial<MatterBodyV1>): MatterBodyV1 => {
    const m = filled(over)
    for (const section of definition().sections) m.sections[section.key as SectionId] = sec(section.key as SectionId, [para(`${section.key}-p1`, text)])
    return m
  }
  const dates = (m: MatterBodyV1) => gate(m).items.find((one) => one.id === 'dates_not_printed')
  const OLD_DATE = 'The party died on 3 February 2026.'
  it('warns and says that the table holds it, in a new draft', () => {
    expect(dates(withText(OLD_DATE, { paperLayout: 2, dateValues: { death_date: '2026-02-13' } })))
      .toEqual({ id: 'dates_not_printed', status: 'warn', detail: ['Date of death'], inTable: true })
    expect(dates(withText(OLD_DATE, { paperLayout: 2, dateValues: { death_date: '2026-02-03', knowledge_date: '2026-03-15' } })))
      .toEqual({ id: 'dates_not_printed', status: 'warn', detail: ['Date of knowledge'], inTable: true })
  })
  it('passes when the paragraphs hold the date, and never stops the file', () => {
    expect(dates(withText(OLD_DATE, { paperLayout: 2, dateValues: { death_date: '2026-02-03' } })))
      .toEqual({ id: 'dates_not_printed', status: 'pass', detail: [] })
    expect(gate(withText(OLD_DATE, { paperLayout: 2, dateValues: { death_date: '2026-02-13' } })).blockedBy)
      .not.toContain('dates_not_printed')
  })
  it('keeps the live row in an old draft, which prints no table', () => {
    expect(dates(withText(OLD_DATE, { paperLayout: undefined, dateValues: { death_date: '2026-02-13' } })))
      .toEqual({ id: 'dates_not_printed', status: 'warn', detail: ['Date of death'] })
  })
})
