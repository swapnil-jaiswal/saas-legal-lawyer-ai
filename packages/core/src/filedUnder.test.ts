// Piece p2-filed-under: every application, appeal and notice asks the provision it is filed under, and the built
// document prints it as a centred UNDER line under the case-number line (or the opening heading of a notice).
// Decisions: the question key and label are the reviewing advocate's; an empty answer prints the app's blank and
// warns placeholder_missing, never an invented provision; the writ petition and stay files do not change.
import { describe, expect, it } from 'vitest'
import { APPLICATION_DEFINITIONS } from './doctypes/applications'
import { APPEAL_DEFINITIONS } from './doctypes/appeals'
import { NOTICE_DEFINITIONS } from './doctypes/notices'
import { V1_DEFINITIONS } from './doctypes/v1'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter, parseMatterBody } from './matterOps'
import { exportGate } from './exportGate'
import { validateDefinition } from './doctypeRegistry'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { DocTypeDefinition, DocQuestion } from './doctype'
import { INJUNCTION_FILED_UNDER_DEFAULT } from './doctypes/applications'
import type { AnnexureReport, ExportGateItemId, PartValues } from './export'
import { BLANK_PROVISION_TEXTS, TYPED_PROVISION_TEXTS } from '../test-support/provisionBlanks'
import { asksFiledUnder } from './filedUnder'

const NOW = '2031-04-05T09:00:00.000Z'
const LABEL = 'Filed under (section, order or rule, and the Act)'
const NOTICE_DEFAULT = {
  notice_tpa_106: 'Section 106 of the Transfer of Property Act, 1882',
  notice_ni_138: 'Section 138 of the Negotiable Instruments Act, 1881',
} as const
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }

const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
// A new draft (paperLayout 2): the wider provision-blank rule and the empty box winning over an older answer are the
// new paper's rules; an old draft keeps the 50aecd18 reading.
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), paperLayout: 2, sections, caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Invented Case 1' }, ...over }
}
function build(m: MatterBodyV1, document: string, tpl: CourtTemplateV1 = template()): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const completeAnnexures: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1, id: string) => exportGate({
  matter: m, documentId: id, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: completeAnnexures,
  importPending: false, defects: [],
})
const gateItem = (g: ReturnType<typeof exportGate>, id: ExportGateItemId) => g.items.find((item) => item.id === id)
const blocksOf = (doc: CaseDocument): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const textOf = (block: DocBlock): string =>
  block.kind === 'table' || block.kind === 'pageBreak' ? '' : block.runs.map((run) => run.text).join('')
const parasOf = (doc: CaseDocument) => blocksOf(doc).filter((b) => b.kind === 'paragraph' || b.kind === 'heading')

describe('the filed_under question and its UNDER line', () => {
  it('is asked with the same key and label on every application, appeal and notice', () => {
    for (const d of [...APPLICATION_DEFINITIONS, ...APPEAL_DEFINITIONS, ...NOTICE_DEFINITIONS]) {
      const question = d.questions.find((q) => q.key === 'filed_under')
      // The injunction application pre-fills its provision and carries the confirmed Section 151 hint; each notice
      // pre-fills the section it is issued under and fills its answer from its type on a new draft; every
      // application, appeal and notice marks the question required. The substitution application carries its
      // approved Order XXII hint (1.61.0).

      expect(question, d.id).toEqual(d.id === 'injunction_application'
        ? { key: 'filed_under', label: LABEL, interviewKey: null, required: true, notAName: true,
          defaultAnswer: INJUNCTION_FILED_UNDER_DEFAULT,
          guidance: 'Section 151 is optional; it asks the court to use its inherent power.' }
        : d.family === 'notice'
          ? { key: 'filed_under', label: LABEL, interviewKey: null, required: true,
            screenDefault: NOTICE_DEFAULT[d.id as keyof typeof NOTICE_DEFAULT], notAName: true,
            defaultAnswer: d.id === 'notice_ni_138'
              ? 'Section 138 of the Negotiable Instruments Act' : 'Section 106 of the Transfer of Property Act',
            ...(d.id === 'notice_tpa_106' ? { defaultAnswerInNewDraftsOnly: true as const } : {}) }
          : d.id === 'substitution_application'
            ? { key: 'filed_under', label: LABEL, interviewKey: null, required: true, notAName: true,
              guidance: 'Order XXII, Rule 3 if a plaintiff or petitioner died, Rule 4 if a defendant or respondent died; add Rule 9 to set aside the abatement and Rule 11 in an appeal' }
          : d.family === 'application'
            ? { key: 'filed_under', label: LABEL, interviewKey: null, required: true, notAName: true }
            : { key: 'filed_under', label: LABEL, interviewKey: null, required: true })
    }
  })

  it('is asked by the stay application, whose field stays available, and not by the writ petition', () => {
    expect(def('petition').questions.some((q) => q.key === 'filed_under')).toBe(false)
    // Lawyer's answer (21 Dec): filed under is NOT mandatory for a stay application, but the field stays available.
    expect(def('stay').questions.find((q) => q.key === 'filed_under')).toEqual({
      key: 'filed_under', label: LABEL, interviewKey: null,
    })
  })

  it.each([
    ['condonation_application', 'Section 5 of the Invented Limitation Act'],
    ['first_appeal', 'Section 96 of the Invented Code of Civil Procedure'],
  ] as const)('prints UNDER <answer>, centred, directly below the case-number line in %s', (id, answer) => {
    const m = filled(def(id), { interview: [{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }] })
    const doc = build(m, id)
    const paras = parasOf(doc)
    const at = paras.findIndex((p) => textOf(p) === `UNDER ${answer}`)
    expect(at).toBeGreaterThan(0)
    const found = paras[at]!
    expect(found.kind).toBe('paragraph')
    expect((found as { align: string }).align).toBe('center')
    // Directly below the case-number line.
    expect(textOf(paras[at - 1]!)).toBe('Invented Case 1')
  })

  it('prints UNDER <answer> in a notice under its opening heading', () => {
    const answer = 'Section 106 of the Transfer of Property Act'
    const m = filled(def('notice_tpa_106'), { interview: [{ key: 'filed_under', answer, notApplicable: false,
      answeredAt: NOW }] })
    const doc = build(m, 'notice_tpa_106')
    const paras = parasOf(doc)
    const at = paras.findIndex((p) => textOf(p) === `UNDER ${answer}`)
    expect(at).toBeGreaterThan(0)
    expect((paras[at] as { align: string }).align).toBe('center')
    expect(paras[at - 1]!.kind).toBe('heading')
  })

  it('prints the missing-answer blank and warns instead of inventing a provision', () => {
    for (const id of ['condonation_application', 'first_appeal']) {
      const doc = build(filled(def(id)), id)
      const texts = parasOf(doc).map(textOf)
      expect(texts, id).toContain(`UNDER ${BLANK_DETAIL}`)
      expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'), id).toBe(true)
    }
    // A new section 106 notice fills its provision from its type; an old draft stays blank and warns.
    const filledNotice = build(filled(def('notice_tpa_106')), 'notice_tpa_106')
    expect(parasOf(filledNotice).map(textOf)).toContain('UNDER Section 106 of the Transfer of Property Act')
    expect(filledNotice.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
    const oldNotice = build({ ...filled(def('notice_tpa_106')), paperLayout: 1 }, 'notice_tpa_106')
    expect(parasOf(oldNotice).map(textOf)).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(oldNotice.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
    // A saved pre-filled answer prints; clearing it brings the blank back.
    const saved = build(filled(def('notice_tpa_106'), { docAnswers: { filed_under: NOTICE_DEFAULT.notice_tpa_106 } }), 'notice_tpa_106')
    expect(parasOf(saved).map(textOf)).toContain(`UNDER ${NOTICE_DEFAULT.notice_tpa_106}`)
    const cleared = build(filled(def('notice_tpa_106'), { docAnswers: { filed_under: '' } }), 'notice_tpa_106')
    expect(parasOf(cleared).map(textOf)).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(cleared.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
  })

  it('leaves the writ petition file without any UNDER line', () => {
    const petition = def('petition')
    const sections: Record<string, SectionDraft> = {}
    for (const section of petition.sections) {
      sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
    }
    const m: MatterBodyV1 = { ...emptyMatter(), sections, docTypeId: 'petition',
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1' } }
    const doc = build(m, 'petition')
    expect(parasOf(doc).some((p) => textOf(p).startsWith('UNDER '))).toBe(false)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
  })

  it('prints the UNDER line for every application, appeal and notice definition', () => {
    const answer = 'Section 1 of the Invented Act'
    for (const d of [...APPLICATION_DEFINITIONS, ...APPEAL_DEFINITIONS, ...NOTICE_DEFINITIONS]) {
      const m = filled(d, { interview: [{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }] })
      const paras = parasOf(build(m, d.id))
      const found = paras.find((p) => textOf(p) === `UNDER ${answer}`)
      expect(found, d.id).toBeDefined()
      expect((found as { align: string }).align, d.id).toBe('center')
    }
  })

  it('inserts the UNDER line after the built case-number blocks when a court line expands to many blocks', () => {
    const answer = 'Section 1 of the Invented Act'
    const t = template()
    // A party-list court line expands to one built paragraph per party, so counting raw template lines misplaces the
    // UNDER line above the case number.
    ;(t.causeTitle as unknown as { courtLines: string[] }).courtLines = ['{{petitioners}}']
    const parties: MatterBodyV1['parties'] = [
      { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ]
    const m = { ...filled(def('condonation_application'), {
      interview: [{ key: 'filed_under' as const, answer, notApplicable: false, answeredAt: NOW }],
    }), parties }
    const paras = parasOf(build(m, 'condonation_application', t))
    const at = paras.findIndex((p) => textOf(p) === `UNDER ${answer}`)
    expect(at).toBeGreaterThan(0)
    expect(textOf(paras[at - 1]!)).toBe('Invented Case 1')
    expect(paras.slice(0, at).map(textOf).join('\n')).toContain('Zorvan Quillfeather')
  })

  it('reads the filed_under answer entered in the document questions panel from docAnswers', () => {
    const answer = 'Section 5 of the Invented Limitation Act'
    const m = filled(def('condonation_application'), { docAnswers: { filed_under: answer } })
    const doc = build(m, 'condonation_application')
    const paras = parasOf(doc)
    expect(paras.some((p) => textOf(p) === `UNDER ${answer}`)).toBe(true)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
  })

  it('parseMatterBody accepts and keeps the filed_under answer', () => {
    const answer = 'Section 96 of the Invented Code of Civil Procedure'
    const raw = filled(def('first_appeal'), {
      interview: [{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }],
    })
    const read = parseMatterBody(JSON.parse(JSON.stringify(raw)) as Record<string, unknown>)
    expect(read.ok).toBe(true)
    if (read.ok) {
      expect(read.matter.interview).toEqual([{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }])
    }
  })

  it('the registry accepts a question whose interviewKey is filed_under and still rejects an unknown key', () => {
    const good: DocQuestion = { key: 'filed_under', label: LABEL, interviewKey: 'filed_under' }
    expect(validateDefinition({ ...def('first_appeal'), questions: [good] }).ok).toBe(true)
    const bad = { key: 'filed_under', label: LABEL, interviewKey: 'not_a_key' }
    expect(validateDefinition({ ...def('first_appeal'), questions: [bad] }).ok).toBe(false)
  })
})

describe('the export gate blocks a document whose filed_under is missing', () => {
  it('blocks an application, an appeal and a notice when filed_under is empty and passes once answered', () => {
    for (const id of ['condonation_application', 'first_appeal', 'notice_tpa_106', 'misc_application']) {
      const missing = gateOf(filled(def(id), { docAnswers: { filed_under: '' } }), id)
      expect(gateItem(missing, 'filed_under_missing')?.status, id).toBe('block')
      expect(missing.canExport, id).toBe(false)
      expect(missing.blockedBy, id).toContain('filed_under_missing')
      const answer = 'Section 1 of the Invented Act'
      const answered = gateOf(filled(def(id), {
        interview: [{ key: 'filed_under', answer, notApplicable: false, answeredAt: NOW }],
      }), id)
      expect(gateItem(answered, 'filed_under_missing')?.status, id).toBe('pass')
      expect(answered.blockedBy, id).not.toContain('filed_under_missing')
    }
  })

  it('passes the gate when filed_under is saved in docAnswers by the panel', () => {
    for (const id of ['condonation_application', 'first_appeal', 'notice_tpa_106']) {
      const answer = 'Section 1 of the Invented Act'
      const answered = gateOf(filled(def(id), { docAnswers: { filed_under: answer } }), id)
      expect(gateItem(answered, 'filed_under_missing')?.status, id).toBe('pass')
      expect(answered.blockedBy, id).not.toContain('filed_under_missing')
    }
  })

  it('does not block the writ petition or the stay application: filed under is optional on a stay', () => {
    for (const d of V1_DEFINITIONS) {
      const g = gateOf(filled(d), d.id)
      expect(gateItem(g, 'filed_under_missing')?.status, d.id).toBe('pass')
      expect(g.blockedBy, d.id).not.toContain('filed_under_missing')
    }
  })

  it('a stay application with an empty Filed under downloads and prints no UNDER line', () => {
    const m = filled(def('stay'))
    const g = gateOf(m, 'stay')
    expect(gateItem(g, 'filed_under_missing')?.status).toBe('pass')
    expect(g.blockedBy).not.toContain('filed_under_missing')
    const doc = build(m, 'stay')
    expect(parasOf(doc).some((p) => textOf(p).startsWith('UNDER '))).toBe(false)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
  })

  it('a stay or interim paper with a cleared Filed under box ignores an older blank answer', () => {
    for (const id of ['stay', 'interim_order_application'] as const) {
      const m = filled(def(id), {
        docAnswers: { filed_under: '' },
        interview: [{ key: 'filed_under', answer: 'Order I Rule __ CPC', notApplicable: false, answeredAt: NOW }],
      })
      const g = gateOf(m, id)
      expect(gateItem(g, 'filed_under_missing')?.status, id).toBe('pass')
      expect(g.blockedBy, id).not.toContain('filed_under_missing')
      const doc = build(m, id)
      expect(parasOf(doc).some((p) => textOf(p).startsWith('UNDER ')), id).toBe(false)
      expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'), id).toBe(false)
    }
  })

  it('a stay application with a Filed under value prints it and passes the gate', () => {
    const answer = 'Section 151 of the Invented Code of Civil Procedure'
    for (const over of [
      { docAnswers: { filed_under: answer } },
      { interview: [{ key: 'filed_under' as const, answer, notApplicable: false, answeredAt: NOW }] },
    ]) {
      const m = filled(def('stay'), over)
      const g = gateOf(m, 'stay')
      expect(gateItem(g, 'filed_under_missing')?.status).toBe('pass')
      const paras = parasOf(build(m, 'stay'))
      const found = paras.find((p) => textOf(p) === `UNDER ${answer}`)
      expect(found).toBeDefined()
      expect((found as { align: string }).align).toBe('center')
    }
  })

  it('still blocks the other applications when Filed under is empty', () => {
    for (const d of APPLICATION_DEFINITIONS) {
      // The injunction application carries a pre-filled provision, so clearing it is what leaves it empty here.
      const g = gateOf(filled(d, { docAnswers: { filed_under: '' } }), d.id)
      expect(gateItem(g, 'filed_under_missing')?.status, d.id).toBe('block')
      expect(g.blockedBy, d.id).toContain('filed_under_missing')
    }
  })

  it('never asks a section 138 notice for the section its own type already fills', () => {
    const g = gateOf(filled(def('notice_ni_138'), { paperLayout: 2 }), 'notice_ni_138')
    expect(gateItem(g, 'filed_under_missing')?.status).toBe('pass')
  })

  it('names the missing field in the gate detail and never echoes matter text', () => {
    const g = gateOf(filled(def('notice_tpa_106'), { docAnswers: { filed_under: '' } }), 'notice_tpa_106')
    expect(gateItem(g, 'filed_under_missing')).toEqual({
      id: 'filed_under_missing', status: 'block', detail: ['Filed under'],
    })
  })

  it('blocks a stay or stay-vacation application whose provision holds a blank, instead of dropping the line', () => {
    for (const id of ['stay', 'interim_order_application']) {
      for (const blank of BLANK_PROVISION_TEXTS) {
        for (const over of [
          { docAnswers: { filed_under: blank } },
          { interview: [{ key: 'filed_under' as const, answer: blank, notApplicable: false, answeredAt: NOW }] },
        ]) {
          const m = filled(def(id), over)
          const g = gateOf(m, id)
          expect(gateItem(g, 'filed_under_missing'), `${id} ${blank}`).toEqual({
            id: 'filed_under_missing', status: 'block', detail: ['Filed under'],
          })
          const doc = build(m, id)
          const texts = parasOf(doc).map(textOf)
          expect(texts.some((t) => t.startsWith('UNDER ')), `${id} ${blank}`).toBe(true)
          expect(texts, `${id} ${blank}`).not.toContain(`UNDER ${blank}`)
          expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'),
            `${id} ${blank}`).toBe(true)
        }
      }
      for (const typed of TYPED_PROVISION_TEXTS) {
        const m = filled(def(id), { docAnswers: { filed_under: typed } })
        expect(gateItem(gateOf(m, id), 'filed_under_missing')?.status, `${id} ${typed}`).toBe('pass')
        expect(parasOf(build(m, id)).map(textOf), `${id} ${typed}`).toContain(`UNDER ${typed}`)
      }
    }
  })

  it('blocks every paper that asks Filed under when its provision holds a blank', () => {
    for (const d of ALL_DEFINITIONS.filter(asksFiledUnder)) {
      for (const blank of BLANK_PROVISION_TEXTS) {
        const m = filled(d, { docAnswers: { filed_under: blank } })
        const g = gateOf(m, d.id)
        expect(gateItem(g, 'filed_under_missing')?.status, `${d.id} ${blank}`).toBe('block')
        expect(g.blockedBy, `${d.id} ${blank}`).toContain('filed_under_missing')
        const texts = parasOf(build(m, d.id)).map(textOf)
        expect(texts, `${d.id} ${blank}`).not.toContain(`UNDER ${blank}`)
      }
    }
  })
})

describe('an old blank provision with no saved Filed under answer', () => {
  it('blocks the injunction application and every paper with a default provision line, from each older source', () => {
    const withDefault = ALL_DEFINITIONS.filter((d) =>
      d.questions.some((q) => q.key === 'filed_under' && q.defaultAnswer !== undefined))
    expect(withDefault.map((d) => d.id).sort()).toEqual(
      ['injunction_application', 'notice_ni_138', 'notice_tpa_106', 'other_party_application'])
    for (const d of withDefault) {
      const label = d.questions.find((q) => q.key === 'filed_under')?.label ?? ''
      for (const blank of ['Order I Rule __ CPC', 'Order XXXIX Rule __ CPC']) {
        const sources: Record<string, Partial<MatterBodyV1>> = {
          interview: { interview: [{ key: 'filed_under', answer: blank, notApplicable: false, answeredAt: NOW }] },
          caseDetails: { caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1', filedUnder: blank } as never },
          answeredQuestion: { questions: [{ id: 'q1', origin: 'model', sectionId: null, text: label,
            factKey: 'filed_under', status: 'answered', answer: blank, createdAt: NOW, answeredAt: NOW }] },
        }
        for (const [where, over] of Object.entries(sources)) {
          const m = filled(d, over)
          const g = gateOf(m, d.id)
          const at = `${d.id} ${blank} ${where}`
          expect(gateItem(g, 'filed_under_missing'), at).toEqual({
            id: 'filed_under_missing', status: 'block', detail: ['Filed under'],
          })
          expect(g.canExport, at).toBe(false)
          expect(g.blockedBy, at).toContain('filed_under_missing')
          const doc = build(m, d.id)
          const texts = parasOf(doc).map(textOf)
          expect(texts, at).not.toContain(`UNDER ${blank}`)
          expect(texts, at).toContain(`UNDER ${BLANK_DETAIL}`)
          expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under'), at).toBe(true)
        }
      }
    }
  })
})
