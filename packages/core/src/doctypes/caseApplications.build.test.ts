// The impleadment and stay vacation applications build from their own definitions: an empty draft lays out its parts,
// a filled draft passes the export gate, and the title prints once as a heading, in English and in a Hindi draft.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from '../doctypes'
import { buildCaseDocument } from '../buildDocument'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { resolveExportRefs } from '../exportRefs'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { hindiDocumentTitle } from '../hindiPrint'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { resolveSlots } from '../doctypeRegistry'
import type { DocTypeDefinition } from '../doctype'
import type { CourtTemplateV1 } from '../courtFormat'
import type { AnnexureReport, ExportGateInput, PartValues } from '../export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import type { CaseDocument } from '../document'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
const IDS = ['impleadment_application', 'stay_vacation_application'] as const
const TITLE: Record<(typeof IDS)[number], string> = {
  impleadment_application: 'Application for impleadment',
  stay_vacation_application: 'Application to vacate the interim order',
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
  return { ...emptyMatter(), docTypeId: d.id, sections, docAnswers, interview, ...over }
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
})
