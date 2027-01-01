// The injunction application (suits): its four Order XXXIX tests, prayer, supporting affidavit and closing
// verification, its provisional pre-filled provision and the ex parte reminder and checklist point. Invented data only.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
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
import { messageIn } from '../messages'
import { paragraphLabels } from '../paragraphLabels'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { DocTypeDefinition, DocTypeDefinition as Def } from '../doctype'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocBlock } from '../document'
import type { AnnexureReport, ExportGateInput, PartValues } from '../export'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'injunction_application'
const CASE_APPLICATION_IDS = ['other_party_application', 'interim_order_application', 'criminal_application']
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
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address One', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
    advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
    deponent: 'Zorvan Quillfeather', place: 'Lucknow', date: '05-04-2031' },
  docAnswers: { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
    suit_number: 'Original Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
    act_restrained: 'Invented demolition of the boundary wall' },
  ...over,
} as MatterBodyV1)

const build = (m: MatterBodyV1, document: string = ID): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, tpl().numbering),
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
    expect(d.forum).toBe('district_court')
    expect(d.confirmed).toBe(false)
    expect(d.parent).toBeNull()
    expect(APPLICATION_DEFINITIONS.map((one) => one.id)).toContain(ID)
    expect(d.limitationCheck).toBe(false)
    expect(d.dateFields).toEqual([])
  })

  it('asks the court, suit number, property, act restrained, ex parte order and urgency', () => {
    const d = def(ID)
    // Decision (injunction-app-2): the pending-suit question is split into a typed court line and suit number,
    // both required, because a suit is filed in a district or civil court.
    expect(d.questions.map((q) => q.key)).toEqual(['filed_under', 'court', 'suit_number', 'subject_matter',
      'act_restrained', 'ex_parte_ad_interim', 'ex_parte_reasons', 'urgency'])
    const court = d.questions.find((q) => q.key === 'court')
    expect(court?.label).toBe('Court')
    expect(court?.required).toBe(true)
    // The neutral-placeholder test forbids the word "year", so the label says "date of filing" instead.
    const suit = d.questions.find((q) => q.key === 'suit_number')
    expect(suit?.label).toBe('Suit number and date of filing')
    expect(suit?.required).toBe(true)
    expect(d.causeTitleQuestions).toEqual({ court: 'court', suitNumber: 'suit_number' })
    expect(d.questions.find((q) => q.key === 'ex_parte_ad_interim')?.kind).toBe('yes_no')
    expect(d.questions.find((q) => q.key === 'urgency')?.interviewKey).toBe('urgency')
    // The injunction application's filed_under, the impleadment's filed_under, each notice's filed_under and the two
    // notices' sender_label carry a defaultAnswer: the notices' optional sender label (decision notice-sender-label)
    // defaults to Sender, the lawyer asked for an editable Order I suggestion on the impleadment, and each notice
    // fills its filed under answer from its type on a new draft. Each notice's filed_under also carries a
    // screenDefault, offered in the box and saved when a new draft is created.
    for (const definition of ALL_DEFINITIONS) {
      for (const q of definition.questions) {
        if (definition.id === ID) continue
        if (definition.family === 'notice' && q.key === 'sender_label') {
          expect(q.defaultAnswer, `${definition.id}.${q.key}`).toBe('Sender')
          continue
        }
        if (definition.id === 'other_party_application' && q.key === 'filed_under') {
          expect(q.defaultAnswer, `${definition.id}.${q.key}`)
            .toBe('Order I Rule __ of the Code of Civil Procedure, 1908')
          continue
        }
        if ((definition.id === 'notice_ni_138' || definition.id === 'notice_tpa_106') && q.key === 'filed_under') {
          expect(q.defaultAnswer, `${definition.id}.${q.key}`).toBe(definition.id === 'notice_ni_138'
            ? 'Section 138 of the Negotiable Instruments Act' : 'Section 106 of the Transfer of Property Act')
          continue
        }
        expect(q.defaultAnswer, `${definition.id}.${q.key}`).toBeUndefined()
      }
    }
  })

  it('shows the confirmed Section 151 hint on the Filed under question in both languages', () => {
    const q = def(ID).questions.find((one) => one.key === 'filed_under')
    const hint = 'Section 151 is optional; it asks the court to use its inherent power.'
    expect(q?.guidance).toBe(hint)
    const key = `doctype.guidance.${ID}.filed_under`
    expect(translate('en', key)).toBe(hint)
    expect(translate('hi', key)).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', key)).not.toBe(hint)
  })

  it('passes the gate and prints the provision without Section 151', () => {
    const alone = 'Order XXXIX Rules 1 and 2 of the Code of Civil Procedure, 1908'
    const m = matter({ docAnswers: { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
      suit_number: 'Original Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
      act_restrained: 'Invented demolition of the boundary wall', filed_under: alone } })
    expect(filedUnderAnswer(m, def(ID))).toBe(alone)
    expect(gateItem(gateOf(m), 'filed_under_missing')?.status).toBe('pass')
    expect(texts(build(m))).toContain(`UNDER ${alone}`)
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
    for (const key of ['prima_facie_case', 'balance_of_convenience', 'irreparable_injury']) {
      expect(d.sections.find((s) => s.key === key)?.blocksWhenEmpty, key).toBe(true)
    }
    expect(d.sections.find((s) => s.key === 'brief_facts')?.blocksWhenEmpty).toBe(true)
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

  it('validates blocksWhenEmpty, required questions and causeTitleQuestions as optional fields', () => {
    const sample = def(ID)
    const badBlocks = validateDefinition({ ...sample,
      sections: sample.sections.map((s) => (s.key === 'prima_facie_case' ? { ...s, blocksWhenEmpty: 'yes' } : s)) })
    expect(badBlocks.ok).toBe(false)
    if (!badBlocks.ok) expect(badBlocks.errors).toContain('invalid doctype: sections.1.blocksWhenEmpty (not a boolean)')
    const badRequired = validateDefinition({ ...sample,
      questions: sample.questions.map((q) => (q.key === 'court' ? { ...q, required: 'yes' } : q)) })
    expect(badRequired.ok).toBe(false)
    if (!badRequired.ok) expect(badRequired.errors).toContain('invalid doctype: questions.1.required (not a boolean)')
    const badCause = validateDefinition({ ...sample, causeTitleQuestions: { court: 'court', suitNumber: '' } })
    expect(badCause.ok).toBe(false)
    if (!badCause.ok) expect(badCause.errors).toContain('invalid doctype: causeTitleQuestions.suitNumber (empty)')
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
    // The missing basis is named by its own item; the verification is not printed, but the gate does not also say
    // the verification is empty, because the draft has no verification box to write in.
    const noBasisGate = gateOf(noBasis)
    expect(texts(build(noBasis)).some((text) => text.startsWith('I, the deponent above named, do hereby verify'))).toBe(false)
    expect(gateItem(noBasisGate, 'sworn_basis')?.status).toBe('block')
    expect(gateItem(noBasisGate, 'verification_missing')).toMatchObject({ status: 'pass', detail: [] })
    expect(noBasisGate.blockedBy).toContain('sworn_basis')
    expect(noBasisGate.blockedBy).not.toContain('verification_missing')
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

describe('the three necessary conditions and the court heading', () => {
  const conditions = [
    ['prima_facie_case', 'Prima facie case'],
    ['balance_of_convenience', 'Balance of convenience'],
    ['irreparable_injury', 'Irreparable injury'],
  ] as const

  it.each(conditions)('blocks the download when %s is empty, spaces or blank paragraphs only', (key, title) => {
    for (const paragraphs of [[], [para('empty', '')], [para('spaces', '   ')], [para('one', ' \t '), para('two', '')]] as Paragraph[][]) {
      const m = matter({ sections: fullSections({ [key]: sec(key, paragraphs) }) })
      const g = gateOf(m)
      expect(g.canExport).toBe(false)
      expect(gateItem(g, 'sections_missing')?.status).toBe('block')
      expect(gateItem(g, 'sections_missing')?.detail).toContain(title)
      expect(g.blockedBy).toContain('sections_missing')
    }
    expect(messageIn('en', 'sections_missing').length).toBeGreaterThan(20)
    expect(messageIn('hi', 'sections_missing')).toMatch(/[\u0900-\u097F]/)
  })

  it('blocks when two are missing and names both headings, then passes when all three have text', () => {
    const two = matter({ sections: fullSections({
      prima_facie_case: sec('prima_facie_case', [para('p1', '  ')]),
      balance_of_convenience: sec('balance_of_convenience', []),
    }) })
    const g = gateOf(two)
    expect(g.canExport).toBe(false)
    expect(gateItem(g, 'sections_missing')?.status).toBe('block')
    expect(gateItem(g, 'sections_missing')?.detail).toEqual(['Prima facie case', 'Balance of convenience'])
    const all = gateOf(matter())
    expect(gateItem(all, 'sections_missing')?.status).toBe('pass')
    expect(gateItem(all, 'sections_missing')?.detail).toEqual([])
    expect(all.canExport).toBe(true)
  })

  it('the suit papers block every required empty section, the case applications block their own, and the others gain nothing', () => {
    for (const definition of ALL_DEFINITIONS) {
      if (definition.id === ID) continue
      // The case applications block an empty section, each of their own sections. The rejoinder affidavit blocks an
      // empty section too (its own tests say which). The three suit papers share one rule: every required section
      // that holds only whitespace blocks.
      const blocking = CASE_APPLICATION_IDS.includes(definition.id) ? definition.sections.map((section) => section.key)
        : definition.id === 'writ_rejoinder_affidavit' ? ['rejoinder_para_wise']
          : definition.id === 'replication' ? ['reply', 'verification']
            : definition.id === 'rejoinder' ? ['reply', 'rejoinder_affidavit']
              : definition.id === 'evidence_affidavit'
                ? ['deponent_particulars', 'statement_of_facts', 'affidavit_closing'] : []
      for (const section of definition.sections) {
        if (blocking.includes(section.key)) expect(section.blocksWhenEmpty, `${definition.id}.${section.key}`).toBe(true)
        else expect(section.blocksWhenEmpty, `${definition.id}.${section.key}`).toBeUndefined()
      }
    }
    // A petition with every section empty still only warns on sections_missing, exactly as before.
    const petition = gateOf({ ...emptyMatter(), docTypeId: 'petition' } as MatterBodyV1, 'petition')
    expect(gateItem(petition, 'sections_missing')?.status).toBe('warn')
  })

  it('prints the typed court line in place of the template court heading, then the suit number and parties', () => {
    const court = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    const suit = 'Original Suit No. 17 of 2031'
    const doc = build(matter({ docAnswers: { court, suit_number: suit } }))
    const lines = texts(doc)
    const at = (text: string): number => lines.indexOf(text)
    const after = (name: string): number => lines.findIndex((line) => line.includes(name))
    expect(at(court)).toBeGreaterThanOrEqual(0)
    expect(at(suit)).toBeGreaterThan(at(court))
    expect(after('Zorvan Quillfeather')).toBeGreaterThan(at(suit))
    expect(after('Mirel Tandakar')).toBeGreaterThan(at(suit))
    expect(lines).toContain('Plaintiff')
    expect(lines).toContain('Defendant')
    expect(lines.some((text) => /HIGH COURT/i.test(text))).toBe(false)
    expect(lines.some((text) => text === 'Invented Court')).toBe(false)
  })

  it('blocks the download with a clear message when the court or suit number is empty or only spaces', () => {
    const court = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    const suit = 'Original Suit No. 17 of 2031'
    for (const [answers, missing] of [
      [{ court: '   ', suit_number: suit, subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' }, 'Court'],
      [{ court, suit_number: '', subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' }, 'Suit number and date of filing'],
      [{ court: '', suit_number: '   ', subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' },
        ['Court', 'Suit number and date of filing']],
    ] as const) {
      const g = gateOf(matter({ docAnswers: answers }))
      expect(g.canExport).toBe(false)
      expect(gateItem(g, 'required_answer_missing')?.status).toBe('block')
      expect(gateItem(g, 'required_answer_missing')?.detail).toEqual(Array.isArray(missing) ? missing : [missing])
      expect(g.blockedBy).toContain('required_answer_missing')
    }
    expect(messageIn('en', 'required_answer_missing').length).toBeGreaterThan(20)
    expect(messageIn('hi', 'required_answer_missing')).toMatch(/[\u0900-\u097F]/)
  })

  it('offers plaintiff and defendant as the party roles of this document type', () => {
    expect(def(ID).parties).toEqual([
      { role: 'petitioner', label: 'Plaintiff' },
      { role: 'respondent', label: 'Defendant' },
    ])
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

describe('continuous numbering through all headings, and the verification reference', () => {
  const BODY = ['brief_facts', 'prima_facie_case', 'balance_of_convenience', 'irreparable_injury',
    'urgency_and_ex_parte_relief'] as const

  it('numbers the five body sections in one run, keeping prayer and affidavit in their own groups', () => {
    const labels = paragraphLabels(matter(), ID, tpl().numbering)
    expect(BODY.map((key) => labels.get(`${key}-1`))).toEqual(['1', '2', '3', '4', '5'])
    expect(labels.get('injunction_prayer-1')).toBe('1')
    expect(labels.get('application_affidavit-1')).toBe('1')
  })

  it.each(['en', 'hi'] as const)('prints the marks of the definition numbering before each paragraph (%s)', (lang) => {
    const doc = build(matter({ draftLanguage: lang, paperLayout: 2 }))
    const sectionLabels = (sectionId: SectionId): string[] => doc.sections
      .filter((s) => s.sectionId === sectionId).flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === 'paragraph' && b.label !== null ? [b.label] : []))
    expect(BODY.flatMap((key) => sectionLabels(key))).toEqual(['1.', '2.', '3.', '4.', '5.'])
    expect(sectionLabels('injunction_prayer')).toEqual(['1.'])
    expect(sectionLabels('application_affidavit')).toEqual(['1.'])
  })

  it('blocks the download until the property or subject matter and the act restrained are stated', () => {
    const base = { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
      suit_number: 'Original Suit No. 17 of 2031' }
    const g = gateOf(matter({ docAnswers: base, paperLayout: 2 }))
    expect(g.canExport).toBe(false)
    expect(gateItem(g, 'required_answer_missing')?.status).toBe('block')
    expect(gateItem(g, 'required_answer_missing')?.detail).toEqual([
      'What is the property or subject matter?', 'What act is to be restrained?'])
    const answered = matter({ paperLayout: 2, docAnswers: { ...base, subject_matter: 'Invented plot 5',
      act_restrained: 'Invented demolition of the boundary wall' } })
    expect(gateItem(gateOf(answered), 'required_answer_missing')?.status).toBe('pass')
    // An old draft is not blocked on the new-draft questions.
    expect(gateItem(gateOf(matter({ docAnswers: base })), 'required_answer_missing')?.status).toBe('pass')
  })

  it('asks the advocate for the reasons for not giving notice when an ex parte order is sought', () => {
    const base = { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
      suit_number: 'Original Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
      act_restrained: 'Invented demolition of the boundary wall' }
    const label = 'Reasons for not giving notice before seeking an ex parte order'
    const missing = matter({ paperLayout: 2, docAnswers: { ...base, ex_parte_ad_interim: true } })
    expect(gateItem(gateOf(missing), 'required_answer_missing')?.status).toBe('block')
    expect(gateItem(gateOf(missing), 'required_answer_missing')?.detail).toContain(label)
    const answered = matter({ paperLayout: 2, docAnswers: { ...base, ex_parte_ad_interim: true, ex_parte_reasons: 'Invented reasons.' } })
    expect(gateItem(gateOf(answered), 'required_answer_missing')?.status).toBe('pass')
    const no = matter({ paperLayout: 2, docAnswers: { ...base, ex_parte_ad_interim: false } })
    expect(gateItem(gateOf(no), 'required_answer_missing')?.status).toBe('pass')
    // An old draft is not blocked on the new-draft question.
    expect(gateItem(gateOf(matter({ docAnswers: { ...base, ex_parte_ad_interim: true } })), 'required_answer_missing')?.status)
      .toBe('pass')
  })

  it('names the sole plaintiff as the deponent when no deponent is recorded, takes the particulars from that row and reports the emptied deponent detail', () => {
    const m = matter({
      paperLayout: 2,
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
          age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
        advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
        deponent: '', place: 'Lucknow', date: '05-04-2031' },
    })
    expect(texts(build(m))).toContain('I, Zorvan Quillfeather, aged about 44 years, son of Invented Father, '
      + 'resident of 9 Invented Lane, the deponent, do hereby solemnly affirm and state as under:')
    expect(gateItem(gateOf(m), 'details_missing')?.detail).toContain('deponent')
  })

  // An old draft (no paperLayout mark) keeps the live rule: the opening may name the plaintiff, but the
  // download gate still reports the deponent detail missing.
  it('reports the deponent detail missing on an old draft', () => {
    const m = matter({
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
          age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
        advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
        deponent: '', place: 'Lucknow', date: '05-04-2031' },
    })
    expect(gateItem(gateOf(m), 'details_missing')?.detail).toContain('deponent')
  })

  it('prints the sole plaintiff name with blank particulars rather than a blank name', () => {
    const m = matter({
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
        advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
        deponent: '', place: 'Lucknow', date: '05-04-2031' },
    })
    const opening = texts(build(m)).find((line) => line.startsWith('I, '))
    expect(opening).toContain('I, Zorvan Quillfeather, aged about')
    expect(opening).not.toContain('I, __________')
  })

  it('prints the affidavit verification against the affidavit paragraphs, not the body numbers', () => {
    const two = sec('application_affidavit', [
      para('application_affidavit-1', 'Invented first affidavit paragraph.'),
      para('application_affidavit-2', 'Invented second affidavit paragraph.'),
    ])
    const doc = build(matter({ sections: fullSections({ application_affidavit: two }) }))
    expect(texts(doc).some((text) => text.includes('paragraphs 1 to 2'))).toBe(true)
    expect(gateItem(gateOf(matter({ sections: fullSections({ application_affidavit: two }) })), 'verification_missing')
      ?.status).toBe('pass')
  })
})

describe('the export gate blocks empty prayer, affidavit and ex parte reasons, and invisible fields', () => {
  const INVISIBLE = ['\u200b', '\u200c', '\u200d', '\u2060', '\ufeff', '\u00a0', ' \u200b '] as const

  it('blocks when an ex parte order is sought and the urgency section has no visible text', () => {
    const drafts = [null,
      sec('urgency_and_ex_parte_relief', []),
      sec('urgency_and_ex_parte_relief', [para('u1', '   ', 'records')]),
      sec('urgency_and_ex_parte_relief', [para('u1', '\u200b\u200c', 'records')]),
    ]
    for (const draft of drafts) {
      const m = matter({ docAnswers: { court: 'In the Court of the Civil Judge, Lucknow',
        suit_number: 'Original Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
        act_restrained: 'Invented demolition', ex_parte_ad_interim: true },
      sections: fullSections({ urgency_and_ex_parte_relief: draft }) })
      const g = gateOf(m)
      expect(g.canExport).toBe(false)
      expect(gateItem(g, 'sections_missing')?.status).toBe('block')
      expect(gateItem(g, 'sections_missing')?.detail).toContain('Urgency and ex parte relief')
      if (draft === null || draft.revisions[0]!.paragraphs.every((p) => p.text.trim() === '')) {
        expect(headings(build(m))).not.toContain('Urgency and ex parte relief')
      }
    }
    // No ex parte order: the same empty section is fine and prints nothing.
    const no = matter({ sections: fullSections({ urgency_and_ex_parte_relief: null }) })
    expect(gateOf(no).canExport).toBe(true)
    expect(headings(build(no))).not.toContain('Urgency and ex parte relief')
  })

  it.each([['injunction_prayer', 'Prayer'], ['application_affidavit', 'Affidavit in support']] as const)(
    'blocks when %s is absent, blank, invisible or in force but empty', (key, title) => {
      for (const draft of [null, sec(key, []), sec(key, [para('x1', '   ', 'records')]),
        sec(key, [para('x1', '\u200b\ufeff', 'records')])]) {
        const g = gateOf(matter({ sections: fullSections({ [key]: draft }) }))
        expect(g.canExport).toBe(false)
        expect(gateItem(g, 'sections_missing')?.status).toBe('block')
        expect(gateItem(g, 'sections_missing')?.detail).toContain(title)
      }
    })

  it('blocks when court, suit number or a condition holds only invisible characters', () => {
    for (const bad of INVISIBLE) {
      const forCourt = gateOf(matter({ docAnswers: { court: bad, suit_number: 'Original Suit No. 17 of 2031',
        subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' } }))
      expect(forCourt.canExport).toBe(false)
      expect(gateItem(forCourt, 'required_answer_missing')?.status).toBe('block')
      expect(gateItem(forCourt, 'required_answer_missing')?.detail).toEqual(['Court'])
      const forSuit = gateOf(matter({ docAnswers: { court: 'In the Court of the Civil Judge, Lucknow',
        suit_number: bad, subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' } }))
      expect(forSuit.canExport).toBe(false)
      expect(gateItem(forSuit, 'required_answer_missing')?.detail).toEqual(['Suit number and date of filing'])
    }
    for (const key of ['prima_facie_case', 'balance_of_convenience', 'irreparable_injury'] as const) {
      for (const text of INVISIBLE) {
        const g = gateOf(matter({ sections: fullSections({ [key]: sec(key, [para('p1', text)]) }) }))
        expect(g.canExport).toBe(false)
        expect(gateItem(g, 'sections_missing')?.status).toBe('block')
      }
    }
  })
})

describe('boolean answers never satisfy a text question, and a heading prints only with content', () => {
  it('blocks a boolean answer to the required court and suit number questions', () => {
    for (const bad of [true, false]) {
      const forCourt = gateOf(matter({ docAnswers: { court: bad, suit_number: 'Original Suit No. 17 of 2031',
        subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' } }))
      expect(forCourt.canExport).toBe(false)
      expect(gateItem(forCourt, 'required_answer_missing')?.detail).toEqual(['Court'])
      const forSuit = gateOf(matter({ docAnswers: { court: 'In the Court of the Civil Judge, Lucknow',
        suit_number: bad, subject_matter: 'Invented plot 5', act_restrained: 'Invented demolition' } }))
      expect(forSuit.canExport).toBe(false)
      expect(gateItem(forSuit, 'required_answer_missing')?.detail).toEqual(['Suit number and date of filing'])
    }
  })

  it('prints a heading only when its section has visible content', () => {
    for (const key of fullSectionsKeys()) {
      const doc = build(matter({ sections: fullSections({ [key]: null }) }))
      const title = def(ID).sections.find((s) => s.key === key)!.title
      expect(headings(doc), key).not.toContain(title)
    }
  })
})


describe('the forum and High Court leftovers', () => {
  it('asks no High Court detail of a full injunction draft and warns of none', () => {
    const d = def(ID)
    for (const q of d.questions) expect(q.key, q.key).not.toBe('bench')
    for (const q of d.questions) expect(q.label).not.toMatch(/bench/i)
    const noHighCourtDetails = matter({
      caseDetails: { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
        counselFor: 'Plaintiff', deponent: 'Zorvan Quillfeather', place: 'Lucknow', date: '05-04-2031' },
    })
    const g = gateOf(noHighCourtDetails)
    expect(gateItem(g, 'details_missing')?.detail).toEqual([])
    expect(gateItem(g, 'details_missing')?.status).toBe('pass')
    expect(g.canExport).toBe(true)
  })

  it('prints a full invented injunction draft with no High Court words', () => {
    const doc = build(matter())
    const all = [...texts(doc), ...headings(doc)].join('\n')
    expect(all).not.toMatch(/high court/i)
    expect(all).toContain('In the Court of the Civil Judge (Senior Division), Lucknow')
    expect(all).toContain('Original Suit No. 17 of 2031')
  })

  it('leaves every other definition as before except the notice and impleadment default answers', () => {
    const expected: Record<string, string> = {
      // 1.58.0: the grounds section carries citesJudgments (next step asks for judgments before grounds).
      petition: 'cf735d189abd76a8db71c18d54584f7e9c6719c4733a59633134a53829438eb5',
      stay: '107cc2ae274a74a8b4c1959ae5fa546cc9f50cc4c668dd8ec1314709ffc8a88b',
      // The six general applications took titleHeading (187a831c "Notice, counter affidavit, application and appeal
      // headings"), so each prints its own title as a heading in the body: the definition now carries titleHeading.
      misc_application: '978b6659be1cce709ef81b8af662d87501b4f572f371fdd29b097c719021b3b0',
      condonation_application: '3229abab8186a9fcf0bec7138dc262056f5b0efdd24e0ac13a2c18affafd59ee',
      early_hearing_application: 'f6bab65210b908550185ac950657ca0813bb3b98c5c63ab0b93ce25e28de070e',
      amendment_application: '9224a7ab04619890b5808639848aad496aa8d59d2c6d8fbdd21df10fd5cdac08',
      substitution_application: 'e00f63e829a9fff6984c8c0b34667366c96ce771d040fe7ebbc3be7cc5b24aa7',
      interim_relief_application: 'cb4d329306af97d566870b11126397a93387c76c2bc149e1383f8e50e5a834df',
      // Both notices and all four appeals took titleHeading and their new titles in 187a831c: LEGAL NOTICE, and MEMO
      // OF APPEAL; the section 106 notice also carries notice_mode guidance from the same commit. Each notice's
      // filed_under offers the section it is issued under as its screen default (73c69b0b), and the section 138
      // notice gained cheque_amount and demand_amount in bde2abaa and pre-fills its filed under answer from the type
      // (FILED_UNDER_138, 021db5ad). Both notices, all four appeals and the bail and impleadment applications mark
      // filed_under required in the fix round. The join with required dates (b493ae97) renamed the section 138
      // return memo date label to "Date of the bank's return memo". The three pleadings keep the joined
      // plain-with-required-sections rule, the verification as a clause without a number, and a link to a
      // verification paragraph prints the blank and blocks the download (verification references).
      // Re-taken: the section 106 notice now also pre-fills its filed under answer from its type (FILED_UNDER_106)
      // and marks that answer as new drafts only (5bc837725, defaultAnswerInNewDraftsOnly).
      notice_tpa_106: '92057ed3c4a0f8c0981a26c9a3d86c533d1b851f7847d3a1eddf061f416302ae',
      // Re-taken at the join: the section 138 notice keeps release's pre-filled filed under answer beside the
      // screen default and required mark from the newer branch, and the bank's return memo label.
      // Re-taken (gf541): the section 138 notice marks the cheque amount required in new drafts only.
      notice_ni_138: '25c733cf6423d413943e6e38868276fc5527460b327d4bcc0249224ee4cb3c4a',
      // Re-taken at the join: the newer branch's late-filing, new-facts and leave questions and its dotted
      // numbering sit beside release's verification clause without a number.
      replication: '19dddebeac30f83cad784f64f6c6660292af8fa41fdff337af6b896257794e04',
      rejoinder: '690c45b3e8b6c12b06c74decbab4315a3eeba44896fee7df1cae78b7669a8905',
      evidence_affidavit: 'fb90a27d666d0632b205698b750ef35bd8f69e902b23695f066c2b22f39bb4e1',
      // Re-taken: the order or decree under appeal question says the file does not print the answer.
      // 1.58.0: grounds carry citesJudgments, filed_under is required, and the decree/order question carries guidance.
      first_appeal: '04793bebfa29b28a45f3fdaa386833a1c92b59f39aa7c299339759d799bc0f85',
      second_appeal: 'b16c40f07f8e6aa0af6517ea6147798e95aa68a87b517579a6dfce30140a1b85',
      fafo: '8f1230f893aa7f0f4a2bb7050d70ae6e9e4131d8322f7deb9c21f656add8da8d',
      special_appeal: 'd1845f19029e6cb603db5b9725cabd7fca3f57a3566f0f08a7043fd3be2e8d4a',
      // Re-taken at the join: the dotted numbering of the newer branch beside release's verification clause.
      counter_affidavit: '307344d33322a900fee5272a7a13cbcd7a70394eb7203449ec6833668e59927d',
      // other_party_application changed in piece q-implead: the lawyer asked for an editable Order I suggestion.
      other_party_application: '2c3eb0c62a857f9725b3a588946d89b3122f7576f1d589b08dfce4d92a33c837',
      interim_order_application: '30f3dbca04b831eed65cc11709fae662e8533cbbd2f7bb17360239ff48d57ffd',
      // criminal_application changed in piece q-new-papers: d418e29b added custody guidance to affidavit_by.
      criminal_application: 'f4f5cd84e1b1971742fe2877c61e35d7789eb1902fc542ed93acf3d9bddf6801',
      // Re-taken at the join: the newer branch's late-filing question beside release's verification clause.
      writ_rejoinder_affidavit: 'e7fc4bed80c0b131072d0037d493c5290defebd63be2b0321b26a667559098d3',
    }
    // The two notice hashes changed in piece notice-sender-label: each notice now carries the optional sender_label
    // question (defaultAnswer Sender), the decision to let the advocate choose the sender's word.
    for (const d of ALL_DEFINITIONS) {
      if (d.id === ID) continue
      expect(createHash('sha256').update(JSON.stringify(d)).digest('hex'), d.id).toBe(expected[d.id])
    }
    expect(ALL_DEFINITIONS.filter((d) => d.causeTitleQuestions !== undefined).map((d) => d.id)).toEqual([ID, 'evidence_affidavit'])
  })
})
