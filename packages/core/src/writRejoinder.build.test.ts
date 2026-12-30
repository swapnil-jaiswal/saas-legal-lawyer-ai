// The rejoinder affidavit built from its own definition: a draft opens, prints its title once and passes the export gate
// when filled, in English and in Hindi. Set-up copied from doctypeBuild.test.ts and exportGate.doctypes.test.ts.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { hindiDocumentTitle } from './hindiPrint'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput, PartValues } from './export'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const DOC = 'writ_rejoinder_affidavit'
const TITLE = 'Rejoinder affidavit'
const SECTIONS = ['rejoinder_preliminary', 'rejoinder_para_wise', 'verification'] as const
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' } as Paragraph] }],
})
// Every section written in its own invented words, in the draft's language.
const filled = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: DOC, docAnswers: { reply_being_answered: 'Invented counter affidavit.' },
  dateValues: { filing_date: '2026-02-02' },
  // A paper that prints a cause title is held back before download while either side has no named party.
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Petitioner', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Invented Respondent', aliases: [], description: '' },
  ],
  sections: Object.fromEntries(SECTIONS.map((key) => [key, sec(key, `Invented ${key} text.`)])),
  ...over,
})

function build(m: MatterBodyV1): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: DOC, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const printedSections = (doc: CaseDocument): (string | null)[] =>
  doc.sections.filter((s) => s.sectionId !== null).map((s) => s.sectionId)
const titleCount = (doc: CaseDocument): number => JSON.stringify(doc).split(TITLE).length - 1
const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: DOC,
} as ExportGateInput)

describe('the rejoinder affidavit in a writ petition, built from its definition', () => {
  it('prints its sections in order and its title once, in English', () => {
    const doc = build(filled())
    expect(doc.document).toBe(DOC)
    expect(printedSections(doc)).toEqual([...SECTIONS])
    expect(titleCount(doc)).toBe(1)
  })

  it('prints its title once in a Hindi draft too, in English, until a translator gives a Hindi title without brackets', () => {
    const doc = build(filled({ draftLanguage: 'hi', draftNumerals: 'devanagari' }))
    expect(printedSections(doc)).toEqual([...SECTIONS])
    expect(hindiDocumentTitle(DOC)).toBeNull()
    expect(titleCount(doc)).toBe(1)
  })

  it('leaves out the preliminary reply when it has no text, and the rest still prints', () => {
    const m = filled()
    delete m.sections.rejoinder_preliminary
    expect(printedSections(build(m))).toEqual(['rejoinder_para_wise', 'verification'])
  })

  it('passes the export gate when filled, and blocks while the para-wise reply is empty', () => {
    const g = gate(filled())
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('verification_numbers')
    const empty = filled()
    delete empty.sections.rejoinder_para_wise
    const blocked = gate(empty)
    expect(blocked.canExport).toBe(false)
    expect(JSON.stringify(blocked)).toContain('Para-wise reply to the counter affidavit')
  })
})
