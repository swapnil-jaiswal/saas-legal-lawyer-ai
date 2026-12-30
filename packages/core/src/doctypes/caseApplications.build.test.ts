// The impleadment and stay vacation applications build from their own definitions: an empty draft lays out its parts,
// a filled draft passes the export gate, and the title prints once as a heading, in English and in a Hindi draft.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '../doctypes'
import { buildCaseDocument } from '../buildDocument'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { resolveExportRefs } from '../exportRefs'
import { withDateFacts } from '../dateFacts'
import { buildPart, BLANK_DETAIL } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { hindiDocumentTitle } from '../hindiPrint'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { resolveSlots } from '../doctypeRegistry'
import type { DocTypeDefinition } from '../doctype'
import type { CourtTemplateV1 } from '../courtFormat'
import type { AnnexureReport, ExportGateInput, PartValues } from '../export'
import { BLANK_PROVISION_TEXTS, TYPED_PROVISION_TEXTS } from '../../test-support/provisionBlanks'
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '../matter'
import type { CaseDocument } from '../document'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const IDS = ['other_party_application', 'interim_order_application'] as const
const TITLE: Record<(typeof IDS)[number], string> = {
  other_party_application: 'Application for impleadment',
  interim_order_application: 'Application to vacate the interim order',
}

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

// A matter with every section of the definition written, each in its own words, its required answers typed and the
// provision it is filed under answered.
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  const docAnswers = Object.fromEntries(d.questions.filter((q) => q.required === true).map((q) => [q.key, 'Invented answer.']))
  const interview: MatterBodyV1['interview'] = [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }]
  const dateValues = Object.fromEntries(d.dateFields.filter((f) => f.required === true).map((f) => [f.key, '2031-01-01']))
  // A paper with a first and a second party blocks while either side has no named party (e7ef79ae), so a filled
  // matter names both sides. A new draft also stops on a blank deponent or a blank court or bench detail, so the
  // fixture carries them and the deponent's particulars.
  const parties: Party[] = [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'd-1', role: 'deponent', order: 3, name: 'Kavren Solwick', age: '40', parentage: 'son of Invented Father',
      address: 'Invented Address', aliases: [], description: '' },
  ]
  const caseDetails: NonNullable<MatterBodyV1['caseDetails']> = {
    court: 'Invented District Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
    deponent: 'Kavren Solwick', place: 'Invented Town', date: '2031-01-01',
  }
  return { ...emptyMatter(), docTypeId: d.id, paperLayout: 2, sections, docAnswers, interview, dateValues, parties,
    caseDetails, ...over }
}

// The other required answers of the type, without the provision whose own default and blank the provision tests set.
const requiredAnswers = (d: DocTypeDefinition): Readonly<Record<string, string | boolean>> => {
  const { filed_under: _filedUnder, ...rest } = filled(d, { interview: [] }).docAnswers ?? {}
  return rest
}

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }

function build(o: { m: MatterBodyV1; document: string }): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: o.m, document: o.document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing',
    labels: new Map([['f1', 'A-1']]),
    values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const gate = (documentId: string, m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: NO_ANNEXURES,
  importPending: false, defects: [], documentId,
} as ExportGateInput)

const headingsReading = (doc: CaseDocument, text: string): number => doc.sections.flatMap((s) => s.blocks)
  .filter((b) => b.kind === 'heading' && b.runs.map((r) => r.text).join('') === text).length

describe('the two applications build from their own definitions', () => {
  for (const id of IDS) {
    it(`${id} from an empty matter lays out its standard parts and names every required section`, () => {
      const definition = def(id)
      const doc = build({ m: emptyMatter(), document: id })
      expect(doc.document).toBe(id)
      const laid = resolveSlots(definition)
        .flatMap((slot) => (slot.kind === 'part' && slot.part !== 'verification_block' ? [slot.part] : []))
      expect(doc.sections.map((s) => s.part).filter((p) => p !== null)).toEqual(laid)
      const missing = doc.warnings.filter((w) => w.code === 'section_missing').map((w) => w.detail)
      expect(missing).toEqual(definition.sections.filter((s) => s.required).map((s) => s.key))
    })

    it(`${id} from a filled matter passes the export gate and prints its model sections in layout order`, () => {
      const definition = def(id)
      const m = filled(definition)
      expect(gate(id, m).canExport, JSON.stringify(gate(id, m).blockedBy)).toBe(true)
      const doc = build({ m, document: id })
      const printed = doc.sections.filter((s) => s.sectionId !== null).map((s) => s.sectionId)
      const layoutOrder = resolveSlots(definition)
        .flatMap((slot) => (slot.kind === 'model' ? [slot.section] : []))
      expect(printed).toEqual(layoutOrder)
      expect(doc.warnings.filter((w) => w.code === 'section_not_printed' || w.code === 'section_missing')).toEqual([])
    })

    it(`${id} prints its title once as a heading, in English`, () => {
      const doc = build({ m: filled(def(id)), document: id })
      expect(headingsReading(doc, TITLE[id])).toBe(1)
    })

    // The Hindi title prints only once a translator confirms it (hindiDocumentTitle), so a Hindi draft prints the
    // word the print path resolves to, once.
    it(`${id} prints its title once as a heading in a Hindi draft, in the word the print path picks`, () => {
      const doc = build({ m: filled(def(id), { draftLanguage: 'hi' }), document: id })
      expect(headingsReading(doc, hindiDocumentTitle(id) ?? TITLE[id])).toBe(1)
    })
  }

  it('the stay vacation names its sole petitioner as the deponent in the affidavit opening line', () => {
    const base = filled(def('interim_order_application'))
    const m = {
      ...base, parties: [
        { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      caseDetails: { ...base.caseDetails, deponent: undefined },
    }
    const text = allTexts(build({ m, document: 'interim_order_application' })).join('\n')
    expect(text).toContain('I, Zorvan Quillfeather, aged about')
  })

  // The typed date is a statement the advocate made: it travels to the AI with the section request as a confirmed
  // fact, and the paper never prints it raw as a line of its own.
  it.each(['en', 'hi'] as const)('leaves the typed interim order date out of the %s paper and in the section request', (lang) => {
    const m = filled(def('interim_order_application'), {
      draftLanguage: lang, dateValues: { interim_order_date: '2026-11-02', copy_given_date: '2026-11-10' },
    })
    const text = allTexts(build({ m, document: 'interim_order_application' })).join('\n')
    expect(text).not.toContain('Date of the interim order: 2 November 2026')
    expect(text).not.toContain('अंतरिम आदेश की तिथि: 2 नवंबर 2026')
    expect(text).not.toContain('2 November 2026')
    expect(text).not.toContain('2 नवंबर 2026')
    const promptMatter = withDateFacts(m, def('interim_order_application'))
    expect(promptMatter.facts).toContainEqual(expect.objectContaining({
      id: 'date:interim_order_date', status: 'confirmed',
    }))
  })
})

const IMPLEADMENT_PROVISION = 'Order I Rule __ of the Code of Civil Procedure, 1908'
const IMPLEADMENT_TYPED = 'Order I Rule 10 of the Code of Civil Procedure, 1908'
const allTexts = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks)
  .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.runs.map((r) => r.text).join('')]))
const underLines = (doc: CaseDocument): string[] => allTexts(doc).filter((t) => t.startsWith('UNDER '))

// The provision each of the two applications is filed under: the impleadment suggests its provision in an editable
// box with the rule number left blank, and the stay vacation starts empty and prints a provision line only when one
// is typed.
describe('the provision line of the two applications', () => {
  it.each(['en', 'hi'] as const)('the impleadment suggests Order I with the rule number left blank, which blocks the download (%s)', (lang) => {
    const definition = def('other_party_application')
    const question = definition.questions.find((q) => q.key === 'filed_under')
    expect(question?.defaultAnswer).toBe(IMPLEADMENT_PROVISION)
    // Required answers stay in the fixture so the gate really checks only the provision question.
    const required = requiredAnswers(definition)
    // No answer saved: the suggestion still holds its untyped blank, so the paper prints the blank UNDER line and the
    // gate asks for the provision in the same words as for an empty provision.
    const m = filled(definition, { interview: [], docAnswers: required, draftLanguage: lang })
    const doc = build({ m, document: 'other_party_application' })
    expect(underLines(doc)).toEqual([`UNDER ${BLANK_DETAIL}`])
    expect(allTexts(doc).some((t) => t.includes('Rule __'))).toBe(false)
    const g = gate('other_party_application', m)
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('filed_under_missing')
    expect(g.items.find((item) => item.id === 'filed_under_missing')).toEqual({
      id: 'filed_under_missing', status: 'block', detail: ['Filed under'],
    })
    // Rule number typed: the provision passes the gate and prints as a centred UNDER line.
    const typed = filled(definition, { interview: [], docAnswers: { ...required, filed_under: IMPLEADMENT_TYPED },
      draftLanguage: lang })
    const typedDoc = build({ m: typed, document: 'other_party_application' })
    expect(underLines(typedDoc)).toEqual([`UNDER ${IMPLEADMENT_TYPED}`])
    const line = typedDoc.sections.flatMap((s) => s.blocks).find((b) =>
      b.kind === 'paragraph' && b.runs.map((r) => r.text).join('') === `UNDER ${IMPLEADMENT_TYPED}`)
    expect(line?.kind === 'paragraph' ? line.align : null).toBe('center')
    expect(gate('other_party_application', typed).canExport).toBe(true)
    expect(gate('other_party_application', typed).blockedBy).not.toContain('filed_under_missing')
    // Edited by the advocate: the typed provision prints instead of the suggestion.
    const edited = 'Section 9 of the Invented Act'
    const editedM = filled(definition, { interview: [], docAnswers: { ...required, filed_under: edited } })
    expect(underLines(build({ m: editedM, document: 'other_party_application' }))).toEqual([`UNDER ${edited}`])
    expect(gate('other_party_application', editedM).canExport).toBe(true)
    expect(gate('other_party_application', editedM).blockedBy).not.toContain('filed_under_missing')
    // Cleared by the advocate: the suggestion is not put back and the gate asks for the provision.
    const cleared = filled(definition, { interview: [], docAnswers: { ...required, filed_under: '' } })
    expect(underLines(build({ m: cleared, document: 'other_party_application' }))).toEqual(['UNDER __________'])
    expect(gate('other_party_application', cleared).blockedBy).toContain('filed_under_missing')
  })

  it.each(['en', 'hi'] as const)('a stored provision still holding the blank rule token blocks the download (%s)', (lang) => {
    const definition = def('other_party_application')
    const required = requiredAnswers(definition)
    const answered = {
      id: 'q1', origin: 'model' as const, sectionId: null,
      text: 'Filed under (section, order or rule, and the Act)', factKey: 'filed_under',
      status: 'answered' as const, answer: IMPLEADMENT_PROVISION, createdAt: NOW, answeredAt: NOW,
    }
    const stored: Partial<MatterBodyV1>[] = [
      { docAnswers: { ...required, filed_under: IMPLEADMENT_PROVISION } },
      { interview: [{ key: 'filed_under', answer: IMPLEADMENT_PROVISION, notApplicable: false, answeredAt: NOW }] },
      { caseDetails: { filedUnder: IMPLEADMENT_PROVISION } as never },
      { questions: [answered] },
    ]
    for (const over of stored) {
      const m = filled(definition, { interview: [], docAnswers: required, draftLanguage: lang, ...over })
      const doc = build({ m, document: 'other_party_application' })
      const where = JSON.stringify(over)
      expect(underLines(doc), where).toEqual([`UNDER ${BLANK_DETAIL}`])
      expect(allTexts(doc).some((t) => t.includes('Rule __')), where).toBe(false)
      const g = gate('other_party_application', m)
      expect(g.canExport, where).toBe(false)
      expect(g.blockedBy, where).toContain('filed_under_missing')
      expect(g.items.find((item) => item.id === 'filed_under_missing'), where).toEqual({
        id: 'filed_under_missing', status: 'block', detail: ['Filed under'],
      })
    }
  })

  it('the stay vacation starts with no provision, prints no line and passes the gate; a typed one prints', () => {
    const definition = def('interim_order_application')
    expect(definition.questions.find((q) => q.key === 'filed_under')?.defaultAnswer).toBeUndefined()
    const required = requiredAnswers(definition)
    const m = filled(definition, { interview: [], docAnswers: required })
    const doc = build({ m, document: 'interim_order_application' })
    expect(underLines(doc)).toEqual([])
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(false)
    expect(gate('interim_order_application', m).canExport).toBe(true)
    expect(gate('interim_order_application', m).blockedBy).not.toContain('filed_under_missing')
    // A typed provision prints as a centred UNDER line.
    const typed = 'Section 9 of the Invented Act'
    for (const over of [
      { docAnswers: { ...required, filed_under: typed } },
      { interview: [{ key: 'filed_under' as const, answer: typed, notApplicable: false, answeredAt: NOW }] },
    ]) {
      const typedM = filled(definition, {
        ...over, docAnswers: 'docAnswers' in over ? over.docAnswers : required,
      })
      const typedDoc = build({ m: typedM, document: 'interim_order_application' })
      expect(underLines(typedDoc)).toEqual([`UNDER ${typed}`])
      const found = typedDoc.sections.flatMap((s) => s.blocks).find((b) =>
        b.kind === 'paragraph' && b.runs.map((r) => r.text).join('') === `UNDER ${typed}`)
      expect(found?.kind === 'paragraph' ? found.align : null).toBe('center')
      expect(gate('interim_order_application', typedM).canExport).toBe(true)
      expect(gate('interim_order_application', typedM).blockedBy).not.toContain('filed_under_missing')
    }
  })

  it('prints the blank provision line and blocks the download for every blank form in both applications', () => {
    for (const id of ['other_party_application', 'interim_order_application'] as const) {
      const definition = def(id)
      const required = requiredAnswers(definition)
      for (const blank of BLANK_PROVISION_TEXTS) {
        const m = filled(definition, { interview: [], docAnswers: { ...required, filed_under: blank } })
        const doc = build({ m, document: id })
        expect(underLines(doc), `${id} ${blank}`).toEqual([`UNDER ${BLANK_DETAIL}`])
        expect(allTexts(doc).some((t) => t.includes(blank)), `${id} ${blank}`).toBe(false)
        const g = gate(id, m)
        expect(g.canExport, `${id} ${blank}`).toBe(false)
        expect(g.blockedBy, `${id} ${blank}`).toContain('filed_under_missing')
      }
      for (const typed of TYPED_PROVISION_TEXTS) {
        const m = filled(definition, { interview: [], docAnswers: { ...required, filed_under: typed } })
        expect(underLines(build({ m, document: id })), `${id} ${typed}`).toEqual([`UNDER ${typed}`])
        expect(gate(id, m).canExport, `${id} ${typed}`).toBe(true)
      }
    }
  })
})
