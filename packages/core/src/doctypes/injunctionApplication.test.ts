// The injunction application (suits): its four Order XXXIX tests, prayer, supporting affidavit and closing
// verification, its provisional pre-filled provision and the ex parte reminder and checklist point. Invented data only.
import { describe, expect, it } from 'vitest'
import { APPLICATION_DEFINITIONS, INJUNCTION_FILED_UNDER_DEFAULT } from './applications'
import { ALL_DEFINITIONS } from './index'
import { V1_DEFINITIONS } from './v1'
import { validateDefinition } from '../doctypeRegistry'
import { filedUnderAnswer, asksFiledUnder } from '../filedUnder'
import { docAnswerLines } from '../docAnswers'
import { emptyMatter, parseMatterBody } from '../matterOps'
import { buildCaseDocument, definitionFor } from '../buildDocument'
import { exportGate, unclosedAffidavitTitles } from '../exportGate'
import { buildIndexPlan } from '../indexPlan'
import { buildPart, BLANK_DETAIL } from '../parts'
import { resolveExportRefs } from '../exportRefs'
import { filingChecklistFor } from '../filingChecklist'
import { translate } from '../i18n'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { DocTypeDefinition, DocTypeDefinition as Def } from '../doctype'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocBlock } from '../document'
import type { AnnexureReport, ExportGateInput, PartValues } from '../export'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'injunction_application'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const def = (id: string): Def => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const VALUES: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '2031-04-05', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }
const ANNEXURES: AnnexureReport = { items: [], complete: true }
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({ sectionId, status: 'approved',
  currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] })

const fullSections = (over: Record<string, SectionDraft | null> = {}): Record<string, SectionDraft> => {
  const keys = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
    'urgency_and_ex_parte_relief', 'injunction_prayer', 'application_affidavit']
  const out: Record<string, SectionDraft> = {}
  for (const key of keys) {
    if (over[key] === null) continue
    const draft = over[key] ?? sec(key, [para(`${key}-1`, `Invented ${key} paragraph.`)])
    out[key] = draft
  }
  return out
}

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: ID, sections: fullSections(),
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
    advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
    deponent: 'Zorvan Quillfeather', place: 'Lucknow', date: '05-04-2031' },
  ...over,
} as MatterBodyV1)

const build = (m: MatterBodyV1, document: string = ID): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(fullSectionsKeys().map((key) => [`${key}-1`, '1'])),
    values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const fullSectionsKeys = (): string[] => ['brief_facts', 'prima_facie_case', 'balance_of_convenience',
  'irreparable_injury', 'urgency_and_ex_parte_relief', 'injunction_prayer', 'application_affidavit']

const gateOf = (m: MatterBodyV1, document: string = ID) => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: ANNEXURES, importPending: false, defects: [], documentId: document,
} as ExportGateInput)
const gateItem = (g: ReturnType<typeof exportGate>, id: string) => g.items.find((item) => item.id === id)
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const texts = (doc: CaseDocument): string[] => blocksOf(doc).map(textOf)
const headings = (doc: CaseDocument): string[] => blocksOf(doc)
  .filter((block) => block.kind === 'heading').map(textOf)

describe('the injunction application definition', () => {
  it('is the seventh application, titled for a temporary injunction in a pending suit', () => {
    const d = def(ID)
    expect(d.title).toBe('Application for temporary injunction')
    expect(d.family).toBe('application')
    expect(d.confirmed).toBe(false)
    expect(d.parent).toBeNull()
    expect(APPLICATION_DEFINITIONS.map((one) => one.id)).toContain(ID)
    expect(d.limitationCheck).toBe(false)
    expect(d.dateFields).toEqual([])
  })

  it('asks the pending suit, property, act restrained, ex parte order and urgency', () => {
    const d = def(ID)
    expect(d.questions.map((q) => q.key)).toEqual(['filed_under', 'pending_suit', 'subject_matter',
      'act_restrained', 'ex_parte_ad_interim', 'urgency'])
    expect(d.questions.find((q) => q.key === 'ex_parte_ad_interim')?.kind).toBe('yes_no')
    expect(d.questions.find((q) => q.key === 'urgency')?.interviewKey).toBe('urgency')
    // Only the injunction application carries a defaultAnswer.
    for (const definition of ALL_DEFINITIONS) {
      for (const q of definition.questions) {
        if (definition.id !== ID) expect(q.defaultAnswer, `${definition.id}.${q.key}`).toBeUndefined()
      }
    }
  })

  it('pre-fills Filed under from one named constant and prints the same text', () => {
    const q = def(ID).questions.find((one) => one.key === 'filed_under')
    expect(q?.defaultAnswer).toBe(INJUNCTION_FILED_UNDER_DEFAULT)
    expect(INJUNCTION_FILED_UNDER_DEFAULT).toBe(
      'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908')
  })

  it('has the sections in order, with urgency and ex parte relief printed only when it has text', () => {
    const d = def(ID)
    expect(d.sections.map((s) => s.title)).toEqual(['Brief facts', 'Prima facie case', 'Balance of convenience',
      'Irreparable injury', 'Urgency and ex parte relief', 'Prayer', 'Affidavit in support'])
    expect(d.sections.map((s) => s.key)).toEqual(fullSectionsKeys())
    const urgency = d.sections.find((s) => s.key === 'urgency_and_ex_parte_relief')!
    expect(urgency.required).toBe(false)
    expect(urgency.printOnlyWithText).toBe(true)
    expect(d.layout.filter((slot) => slot.kind === 'part').map((slot) => (slot.kind === 'part' ? slot.part : '')))
      .toEqual(['cause_title', 'verification_block', 'advocate_block'])
    const closing = d.layout.find((slot) => slot.kind === 'part' && slot.part === 'verification_block')
    expect(closing).toMatchObject({ kind: 'part', part: 'verification_block', sectionId: null,
      closes: 'application_affidavit' })
    expect(d.titleHeading).toBe(true)
    // The supporting affidavit is the one sworn section and reads the four tests and the urgency section.
    expect(d.sections.filter((s) => s.sworn).map((s) => s.key)).toEqual(['application_affidavit'])
    expect(d.sections.find((s) => s.sworn)?.contextFrom)
      .toEqual(['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
        'urgency_and_ex_parte_relief'])
  })

  it('reminds the advocate about the proviso to Rule 3 when an ex parte order is sought', () => {
    const q = def(ID).questions.find((one) => one.key === 'ex_parte_ad_interim')
    expect(q?.guidance).toContain('proviso to Rule 3')
    expect(q?.guidance).toMatch(/reasons for not giving notice/i)
    const key = `doctype.guidance.${ID}.ex_parte_ad_interim`
    expect(translate('en', key)).toBe(q?.guidance)
    expect(translate('hi', key)).toMatch(/[\u0900-\u097F]/)
  })

  it('adds one pre-filing checklist point about the Rule 3 reasons, worded as a check for the advocate', () => {
    const items = filingChecklistFor(ID)
    const point = items.find((item) => item.id === 'ex_parte_rule_3_notice_reasons_checked')
    expect(point).toBeDefined()
    expect(point?.confirmed).toBe(false)
    expect(translate('en', point!.labelKey)).toBe('Reasons for not giving notice first checked by the advocate where '
      + 'an ex parte order is sought')
    expect(translate('hi', point!.labelKey)).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', point!.labelKey)).not.toMatch(/[0-9०-९]/)
    // Other application types keep their existing list without the point.
    expect(filingChecklistFor('interim_relief_application').map((i) => i.id))
      .not.toContain('ex_parte_rule_3_notice_reasons_checked')
  })
})

describe('defaultAnswer and the registry', () => {
  const base = def('misc_application') as unknown as Record<string, unknown>
  const withQuestion = (question: unknown): unknown => ({
    ...base, id: 'sample_default', questions: [question],
  })

  it('accepts a non-empty defaultAnswer and rejects other shapes', () => {
    expect(validateDefinition(withQuestion({ key: 'filed_under', label: 'Filed under', interviewKey: null,
      defaultAnswer: 'Order XXXIX Rules 1 and 2' })).ok).toBe(true)
    for (const [bad, why] of [[7, 'not a string'], [null, 'not a string'], ['   ', 'empty']] as const) {
      const r = validateDefinition(withQuestion({ key: 'filed_under', label: 'Filed under', interviewKey: null,
        defaultAnswer: bad }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors).toContain(`invalid doctype: questions.0.defaultAnswer (${why})`)
    }
  })

  it('validates guidance and printOnlyWithText and titleHeading as optional field types', () => {
    const badGuidance = validateDefinition(withQuestion({ key: 'filed_under', label: 'Filed under', interviewKey: null,
      guidance: 4 }))
    expect(badGuidance.ok).toBe(false)
    if (!badGuidance.ok) expect(badGuidance.errors).toContain('invalid doctype: questions.0.guidance (not a string)')
    const badTitle = validateDefinition({ ...base, id: 'sample_title', titleHeading: 'yes' })
    expect(badTitle.ok).toBe(false)
    if (!badTitle.ok) expect(badTitle.errors).toContain('invalid doctype: titleHeading (not a boolean)')
    const sample = def(ID)
    const badSection = validateDefinition({ ...sample,
      sections: sample.sections.map((s) => (s.key === 'brief_facts' ? { ...s, printOnlyWithText: 'yes' } : s)) })
    expect(badSection.ok).toBe(false)
    if (!badSection.ok) expect(badSection.errors).toContain('invalid doctype: sections.0.printOnlyWithText (not a boolean)')
  })
})

describe('the pre-filled Filed under', () => {
  it('prints and passes the gate before anyone types, exactly once', () => {
    const m = matter()
    expect(filedUnderAnswer(m, def(ID))).toBe(INJUNCTION_FILED_UNDER_DEFAULT)
    const g = gateOf(m)
    expect(gateItem(g, 'filed_under_missing')?.status).toBe('pass')
    const doc = build(m)
    const lines = texts(doc).filter((text) => text === `UNDER ${INJUNCTION_FILED_UNDER_DEFAULT}`)
    expect(lines).toHaveLength(1)
    expect(texts(doc).some((text) => text.includes(INJUNCTION_FILED_UNDER_DEFAULT) && text !== `UNDER ${INJUNCTION_FILED_UNDER_DEFAULT}`))
      .toBe(false)
  })

  it('blocks when the advocate clears it, printing the blank and not the default', () => {
    const m = matter({ docAnswers: { filed_under: '' } })
    expect(filedUnderAnswer(m, def(ID))).toBe('')
    expect(gateItem(gateOf(m), 'filed_under_missing')?.status).toBe('block')
    expect(gateOf(m).canExport).toBe(false)
    const doc = build(m)
    expect(texts(doc)).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(texts(doc).some((text) => text.includes(INJUNCTION_FILED_UNDER_DEFAULT))).toBe(false)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
  })

  it('prints an edited provision instead of the default and passes the gate', () => {
    const edited = 'Order XXXIX Rule 1 read with Section 151 of the Code of Civil Procedure, 1908'
    const m = matter({ docAnswers: { filed_under: edited } })
    expect(filedUnderAnswer(m, def(ID))).toBe(edited)
    expect(gateItem(gateOf(m), 'filed_under_missing')?.status).toBe('pass')
    const doc = build(m)
    expect(texts(doc)).toContain(`UNDER ${edited}`)
    expect(texts(doc).some((text) => text.includes(INJUNCTION_FILED_UNDER_DEFAULT))).toBe(false)
  })

  it('keeps a saved answer across save and reload and never overwrites it', () => {
    const saved = { filed_under: 'Order XXXIX Rule 2 read with Section 151', ex_parte_ad_interim: true }
    const m = matter({ docAnswers: saved })
    const raw = JSON.parse(JSON.stringify(m)) as Record<string, unknown>
    const read = parseMatterBody(raw)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.docAnswers).toEqual(saved)
    expect(filedUnderAnswer(read.matter, def(ID))).toBe(saved.filed_under)
    expect(texts(build(read.matter))).toContain(`UNDER ${saved.filed_under}`)
  })

  it('leaves the interim relief application without a default and blocked until answered', () => {
    const interim = def('interim_relief_application')!
    expect(interim.questions.find((q) => q.key === 'filed_under')?.defaultAnswer).toBeUndefined()
    expect(asksFiledUnder(interim)).toBe(true)
    const empty = { ...emptyMatter(), docTypeId: 'interim_relief_application' } as MatterBodyV1
    expect(filedUnderAnswer(empty, interim)).toBe('')
    expect(gateItem(gateOf(empty, 'interim_relief_application'), 'filed_under_missing')?.status).toBe('block')
  })
})

describe('ex parte yes and no, and the optional urgency section', () => {
  it('keeps a yes and a no answer and includes them in the drafting answers', () => {
    const d = def(ID)
    const yes = matter({ docAnswers: { ex_parte_ad_interim: true } })
    const no = matter({ docAnswers: { ex_parte_ad_interim: false } })
    for (const [m, answer] of [[yes, 'Yes'], [no, 'No']] as const) {
      const read = parseMatterBody(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)
      expect(read.ok).toBe(true)
      if (!read.ok) continue
      expect(read.matter.docAnswers?.ex_parte_ad_interim).toBe(answer === 'Yes')
      const line = docAnswerLines(d, read.matter.docAnswers).find((l) => l.question.includes('ex parte'))
      expect(line?.answer).toBe(answer)
    }
  })

  it('prints the urgency and ex parte relief heading only when that section has text', () => {
    const withText = build(matter())
    const order = headings(withText)
    expect(order).toEqual(['Application for temporary injunction', 'Brief facts', 'Prima facie case',
      'Balance of convenience', 'Irreparable injury', 'Urgency and ex parte relief', 'Prayer',
      'Affidavit in support', 'VERIFICATION'])
    const without = build(matter({ sections: fullSections({ urgency_and_ex_parte_relief: null }) }))
    expect(headings(without)).not.toContain('Urgency and ex parte relief')
    // A revision with only blank paragraphs counts as no text: the heading stays out too.
    const blank = sec('urgency_and_ex_parte_relief', [para('u1', '   ', 'records')])
    const emptyRev = build(matter({ sections: fullSections({ urgency_and_ex_parte_relief: blank }) }))
    expect(headings(emptyRev)).not.toContain('Urgency and ex parte relief')
  })
})

describe('the supporting affidavit, verification and the download gate', () => {
  it('prints a VERIFICATION from the affidavit when it has a basis, and blocks without one', () => {
    const ok = build(matter())
    expect(texts(ok).some((text) => text.startsWith('I, the deponent above named, do hereby verify'))).toBe(true)
    expect(texts(ok).some((text) => text === 'DEPONENT')).toBe(true)
    expect(gateItem(gateOf(matter()), 'verification_missing')?.status).toBe('pass')

    const noBasis = matter({ sections: fullSections({
      application_affidavit: sec('application_affidavit', [para('a1', 'Invented affidavit text.', null)]),
    }) })
    expect(gateItem(gateOf(noBasis), 'verification_missing')?.status).toBe('block')
    expect(gateItem(gateOf(noBasis), 'verification_missing')?.detail)
      .toEqual(['Application for temporary injunction: Verification is empty'])
  })

  it('blocks with the same closing link when the affidavit has text but the verification slot is gone', () => {
    const d = def(ID)
    const unclosed: DocTypeDefinition = { ...d,
      layout: d.layout.filter((slot) => !(slot.kind === 'part' && slot.part === 'verification_block')) }
    expect(unclosedAffidavitTitles(matter(), unclosed)).toEqual(['Affidavit in support'])
    expect(unclosedAffidavitTitles(emptyMatter(), unclosed)).toEqual([])
  })

  it('keeps the interim relief and stay definitions unchanged', () => {
    const interim = def('interim_relief_application')!
    expect(interim.title).toBe('Interim relief application')
    expect(interim.sections.map((s) => s.key)).toEqual(['application', 'interim_prayer', 'application_affidavit'])
    expect(interim.questions.map((q) => [q.key, q.defaultAnswer])).toEqual([
      ['filed_under', undefined], ['main_case', undefined], ['interim_relief', undefined], ['urgency', undefined]])
    expect(interim.layout.find((s) => s.kind === 'part' && s.part === 'verification_block'))
      .toMatchObject({ closes: 'application_affidavit' })
    expect(def('stay')).toEqual(V1_DEFINITIONS.find((d) => d.id === 'stay'))
    expect(def('petition')).toEqual(V1_DEFINITIONS.find((d) => d.id === 'petition'))
    // The interim draft still prints its own headings in order with no title heading or urgency section.
    const interimMatter = matter({ docTypeId: 'interim_relief_application', sections: {
      application: sec('application', [para('ap1', 'Invented application paragraph.')]),
      interim_prayer: sec('interim_prayer', [para('ip1', 'Invented prayer paragraph.')]),
      application_affidavit: sec('application_affidavit', [para('aa1', 'Invented affidavit paragraph.')]),
    }, interview: [{ key: 'filed_under', answer: 'Invented provision', notApplicable: false, answeredAt: NOW }] })
    expect(headings(build(interimMatter, 'interim_relief_application'))).not.toContain('Application for temporary injunction')
  })
})

describe('Hindi labels for the injunction application', () => {
  it('words the type, every question, the sections, annexure filing choice and checklist in both languages', () => {
    const d = def(ID)
    for (const q of d.questions) {
      const typed = `doctype.question.${ID}.${q.key}`
      const generic = `doctype.question.${q.key}`
      const key = translate('en', typed) !== typed ? typed : generic
      expect(translate('en', key), q.key).toBe(q.label)
      expect(translate('hi', key), q.key).toMatch(/[\u0900-\u097F]/)
      expect(translate('hi', key), q.key).not.toBe(q.label)
    }
    for (const prefix of ['doctype.title', 'doctype.short']) {
      expect(translate('hi', `${prefix}.${ID}`)).toMatch(/[\u0900-\u097F]/)
    }
    expect(translate('hi', 'doctype.title.injunction_application')).toContain(`(${d.title})`)
    for (const key of ['annexures.list.filed_with', 'annexures.list.application.injunction_application',
      'pdf_join.application.injunction_application']) {
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
    expect(translate('en', 'annexures.list.application.injunction_application')).toBe(d.title)
    expect(translate('en', 'pdf_join.application.injunction_application')).toBe(d.title)
    for (const section of d.sections) {
      const key = `sections.title.${section.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`
      expect(translate('hi', key), key).toMatch(/[\u0900-\u097F]/)
    }
  })

  it('the definition is well formed and loads in the registry', () => {
    const r = validateDefinition(definitionFor(ID))
    expect(r.ok).toBe(true)
  })
})
