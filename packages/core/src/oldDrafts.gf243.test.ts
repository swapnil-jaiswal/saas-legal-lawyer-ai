// Old drafts (no paperLayout 2) keep the 50aecd18 reading of the rules that changed with the new paper: a typed
// provision with three dots or an ellipsis, an empty saved Filed under beside an interview answer, the heading of a
// required pleading section with no text, a typed stay number prefix, and a notice's case-detail date. New drafts
// keep the new rules. Invented words only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart, BLANK_DETAIL } from './parts'
import { printedTexts } from './printedTexts'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { neededCaseDetailsFor } from './neededCaseDetails'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { DocTypeDefinition } from './doctype'
import type { AnnexureReport, ExportGateItemId, PartValues } from './export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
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
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), sections, caseDetails: { court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Invented Case 1', place: 'Invented Town', advocateName: 'Invented Advocate',
    advocateEnrolment: 'ENR-0-0', date: '2030-01-10', deponent: 'Invented Deponent' }, ...over }
}
function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const annexures: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1, id: string) => exportGate({
  matter: m, documentId: id, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures, importPending: false, defects: [], registerBlocks: undefined,
} as never)
const gateItem = (g: ReturnType<typeof gateOf>, id: ExportGateItemId) => g.items.find((item) => item.id === id)

const textsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((b: DocBlock) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))
  return [b.runs.map((run) => run.text).join('')]
}))
const headingsOf = (doc: CaseDocument, sectionId: SectionId): string[] =>
  (doc.sections.find((s) => s.sectionId === sectionId)?.blocks ?? [])
    .filter((b): b is DocBlock & { kind: 'heading' } => b.kind === 'heading')
    .map((b) => b.runs.map((run) => run.text).join(''))

describe('a typed filed-under provision with three dots or an ellipsis', () => {
  const notice = def('first_appeal')
  for (const typed of ['Section 5...', 'Section 5…', 'Section 5 of the Invented Act...']) {
    it(`prints as typed in an old draft: ${typed}`, () => {
      const m = filled(notice, { docAnswers: { filed_under: typed } })
      expect(textsOf(build(m, 'first_appeal'))).toContain(`UNDER ${typed}`)
      expect(gateItem(gateOf(m, 'first_appeal'), 'filed_under_missing')?.status).toBe('pass')
      expect(gateOf(m, 'first_appeal').blockedBy).not.toContain('filed_under_missing')
    })
  }

  it('is still the blank in a new draft', () => {
    const m = filled(notice, { paperLayout: 2, docAnswers: { filed_under: 'Section 5...' } })
    const doc = build(m, 'first_appeal')
    expect(textsOf(doc)).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing' && w.detail === 'filed_under')).toBe(true)
    expect(gateItem(gateOf(m, 'first_appeal'), 'filed_under_missing')?.status).toBe('block')
  })
})

describe('a saved empty Filed under beside an interview answer', () => {
  const interview = [{ key: 'filed_under' as const, answer: 'Section 9 of the Invented Act', notApplicable: false, answeredAt: NOW }]
  it('prints the interview answer in an old draft', () => {
    const m = filled(def('first_appeal'), { docAnswers: { filed_under: '' }, interview })
    expect(textsOf(build(m, 'first_appeal'))).toContain('UNDER Section 9 of the Invented Act')
    expect(gateOf(m, 'first_appeal').blockedBy).not.toContain('filed_under_missing')
  })
  it('keeps the empty box winning in a new draft', () => {
    const m = filled(def('first_appeal'), { paperLayout: 2, docAnswers: { filed_under: '' }, interview })
    expect(textsOf(build(m, 'first_appeal'))).toContain(`UNDER ${BLANK_DETAIL}`)
    expect(gateItem(gateOf(m, 'first_appeal'), 'filed_under_missing')?.status).toBe('block')
  })
})

describe('a required pleading section with no visible paragraph', () => {
  it('prints its heading in an old draft', () => {
    const m = filled(def('evidence_affidavit'), { sections: { deponent_particulars: sec('deponent_particulars', []) } })
    expect(headingsOf(build(m, 'evidence_affidavit'), 'deponent_particulars')).toContain('The deponent and their particulars')
  })
  it('prints no bare heading in a new draft', () => {
    const m = filled(def('evidence_affidavit'), { paperLayout: 2, sections: { deponent_particulars: sec('deponent_particulars', [para('p1', '   ')]) } })
    expect(headingsOf(build(m, 'evidence_affidavit'), 'deponent_particulars')).toEqual([])
  })
})

describe('a stay number box carrying a typed label', () => {
  const lines = (applicationNumber: string, paperLayout?: number): string[] => {
    let n = 0
    const m = { ...emptyMatter(), paperLayout, caseDetails: { applicationNumber, court: 'Invented Court',
      bench: 'Invented Bench', caseNumber: 'Invented Case 1' } } as MatterBodyV1
    return buildPart('stay_title', { matter: m, template: template(), labels: new Map(), values }, () => `id-${++n}`)
      .blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : []))
  }
  it('keeps the typed C.M. Stay Application prefix in an old draft', () => {
    expect(lines('C.M. Stay Application No. 45')).toContain('Civil Misc. Stay Application No. C.M. Stay Application No. 45')
  })
  it('drops it in a new draft', () => {
    expect(lines('C.M. Stay Application No. 45', 2)).toContain('Civil Misc. Stay Application No. 45')
  })
})

describe('a notice and the date typed in Case details', () => {
  it('is printed text of an old notice, so the gate reads the token', () => {
    const m = filled(def('notice_tpa_106'), { caseDetails: { ...filled(def('notice_tpa_106')).caseDetails, date: '[[PARTY_1]]' } })
    expect(printedTexts(m, 'notice_tpa_106', template()).some((p) => p.itemId === 'date' && p.text === '[[PARTY_1]]')).toBe(true)
    const g = gateOf(m, 'notice_tpa_106')
    expect(g.blockedBy).toContain('token_unknown')
  })
  it('is not printed text of a new notice', () => {
    const m = filled(def('notice_tpa_106'), { paperLayout: 2, caseDetails: { ...filled(def('notice_tpa_106')).caseDetails, date: '[[PARTY_1]]' } })
    expect(printedTexts(m, 'notice_tpa_106', template()).some((p) => p.itemId === 'date')).toBe(false)
    expect(gateOf(m, 'notice_tpa_106').blockedBy).not.toContain('token_unknown')
  })
  it('names the date as needed and missing in an old notice, not in a new one', () => {
    const old = { ...emptyMatter(), caseDetails: { court: 'Invented Court' } } as MatterBodyV1
    expect(neededCaseDetailsFor('notice_tpa_106', old).map(({ field }) => field)).toContain('date')
    expect(neededCaseDetailsFor('notice_tpa_106', { ...old, paperLayout: 2 }).map(({ field }) => field)).not.toContain('date')
    expect(gateItem(gateOf(old, 'notice_tpa_106'), 'details_missing')?.detail).toContain('date')
    expect(gateItem(gateOf({ ...old, paperLayout: 2 }, 'notice_tpa_106'), 'details_missing')?.detail ?? []).not.toContain('date')
  })
})
