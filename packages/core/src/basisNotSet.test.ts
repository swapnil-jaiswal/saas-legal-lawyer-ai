// Choosing "not set" for a paragraph is an explicit choice that blocks a sworn paper even when the whole draft has
// one basis. A paragraph never touched follows the draft-wide basis; the explicit choice is stored apart from an
// untouched paragraph and survives draftRepair, save, reload and save again.
import { describe, expect, it } from 'vitest'
import { basisOf, setOneBasis } from './oneBasis'
import { setParagraphBasis } from './paragraphEdit'
import { takeParagraphIntoSection } from './conflictCopies'
import { buildSectionRequest } from './sections'
import { parseMatterBody } from './matterOps'
import { repairDraft } from './draftRepair'
import { exportGate } from './exportGate'
import { affidavitVerificationClauseOf } from './sections'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DraftRecord } from './types'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as unknown as CourtTemplateV1
const para = (id: string, basis: Basis | null): Paragraph =>
  ({ id, text: `Zorvan Quillfeather says ${id} for Mirel Tandakar.`, factIds: [], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Zorvan Quillfeather bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], caseDetails: { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42',
    advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
    deponent: 'Zorvan Quillfeather', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' },
  sections: {
    facts: section('facts', [para('f-1', null)]),
    verification: section('verification', [para('v-1', 'personal_knowledge')]),
  },
  ...over,
})
const report: AnnexureReport = { items: [], complete: true }
const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], documentId: 'petition',
} as ExportGateInput)
const sworn = (m: MatterBodyV1) => gateOf(m).items.find((i) => i.id === 'sworn_basis')
const factsPara = (m: MatterBodyV1) => m.sections.facts!.revisions[0]!.paragraphs[0]!
const recordOf = (body: MatterBodyV1): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { devA: 1 }, revision: 1, deleted: false },
  body: JSON.parse(JSON.stringify(body)) as Record<string, unknown>,
})

describe('an explicit not set on a paragraph', () => {
  it('blocks a sworn paper even when the whole draft states one basis', () => {
    const m = setOneBasis(base(), 'records')
    const picked = setParagraphBasis(m, 'facts', 'f-1', null)
    expect(basisOf(picked, factsPara(picked))).toBeNull()
    expect(sworn(picked)?.status).toBe('block')
    expect(sworn(picked)?.detail).toContain('Facts')
    expect(gateOf(picked).canExport).toBe(false)
  })

  it('lets an untouched paragraph follow the draft-wide basis', () => {
    const m = setOneBasis(base(), 'records')
    expect(basisOf(m, factsPara(m))).toBe('records')
    expect(sworn(m)?.status).toBe('pass')
    expect(gateOf(m).canExport).toBe(true)
  })

  it('survives draftRepair and a save, reload and save again', () => {
    const picked = setParagraphBasis(setOneBasis(base(), 'records'), 'facts', 'f-1', null)
    const first = parseMatterBody(JSON.parse(JSON.stringify(picked)) as Record<string, unknown>)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(factsPara(first.matter).basis).toBeNull()
    expect(basisOf(first.matter, factsPara(first.matter))).toBeNull()
    expect(sworn(first.matter)?.status).toBe('block')
    const repaired = repairDraft(recordOf(first.matter))
    const second = parseMatterBody(JSON.parse(JSON.stringify(repaired.body)) as Record<string, unknown>)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(basisOf(second.matter, factsPara(second.matter))).toBeNull()
    expect(sworn(second.matter)?.status).toBe('block')
    const again = recordOf(second.matter).body
    expect(JSON.stringify(again)).toBe(JSON.stringify(repaired.body))
  })

  it('claims no basis for that paragraph in the verification clause the Word paper prints', () => {
    const picked = setParagraphBasis(setOneBasis(base(), 'records'), 'facts', 'f-1', null)
    const clause = affidavitVerificationClauseOf([{ paragraphs: picked.sections.facts!.revisions[0]!.paragraphs,
      labelOf: () => '1', oneBasis: picked.oneBasis }])
    expect(clause).toBeNull()
  })

  it('keeps the explicit not set on an existing paragraph when a paragraph is taken from a conflict copy', () => {
    const held: Paragraph = { id: 'p1', text: 'Zorvan Quillfeather first paragraph.', factIds: [],
      basis: null, basisNotSet: true }
    const m = base({ oneBasis: 'records', sections: { facts: section('facts', [held]) } })
    const fromCopy: Paragraph = { id: 'p2', text: 'Zorvan Quillfeather second paragraph.', factIds: [],
      basis: 'personal_knowledge' }
    const out = takeParagraphIntoSection(m, 'facts', fromCopy, { at: AT }, () => 'n1')
    const paragraphs = out.sections.facts!.revisions.at(-1)!.paragraphs
    const p1 = paragraphs.find((p) => p.id === 'p1')!
    const p2 = paragraphs.find((p) => p.id === 'p2')!
    expect(p1.basisNotSet).toBe(true)
    expect(basisOf(out, p1)).toBeNull()
    expect(basisOf(out, p2)).toBe('personal_knowledge')
  })

  it('keeps the explicit not set on a paragraph taken from a conflict copy', () => {
    const held: Paragraph = { id: 'p1', text: 'Zorvan Quillfeather first paragraph.', factIds: [],
      basis: 'personal_knowledge' }
    const m = base({ oneBasis: 'records', sections: { ...base().sections, facts: section('facts', [held]) } })
    const fromCopy: Paragraph = { id: 'p2', text: 'Zorvan Quillfeather second paragraph.', factIds: [],
      basis: null, basisNotSet: true }
    const out = takeParagraphIntoSection(m, 'facts', fromCopy, { at: AT }, () => 'n1')
    const p2 = out.sections.facts!.revisions.at(-1)!.paragraphs.find((p) => p.id === 'p2')!
    expect(p2.basisNotSet).toBe(true)
    expect(basisOf(out, p2)).toBeNull()
    expect(sworn(out)?.status).toBe('block')
  })

  it('keeps the explicit not set when the paragraph already holds its own basis beside a draft-wide basis', () => {
    const own: Paragraph = { id: 'f-1', text: 'Zorvan Quillfeather says f-1 for Mirel Tandakar.', factIds: ['fact-1'],
      basis: 'personal_knowledge' }
    const m = base({ oneBasis: 'records', sections: { ...base().sections, facts: section('facts', [own]) } })
    const picked = setParagraphBasis(m, 'facts', 'f-1', null)
    const paragraph = factsPara(picked)
    expect(paragraph.basis).toBeNull()
    expect(paragraph.basisNotSet).toBe(true)
    expect(basisOf(picked, paragraph)).toBeNull()
    expect(sworn(picked)?.status).toBe('block')
    expect(sworn(picked)?.detail).toContain('Facts')
    expect(gateOf(picked).canExport).toBe(false)
  })

  it('keeps the explicit not set when the paragraph already holds its own basis and a draft-wide basis is set later', () => {
    const own: Paragraph = { id: 'f-1', text: 'Zorvan Quillfeather says f-1 for Mirel Tandakar.', factIds: ['fact-1'],
      basis: 'personal_knowledge' }
    const m = base({ sections: { ...base().sections, facts: section('facts', [own]) } })
    const picked = setParagraphBasis(m, 'facts', 'f-1', null)
    expect(factsPara(picked).basisNotSet).toBe(true)
    const later = setOneBasis(picked, 'records')
    expect(basisOf(later, factsPara(later))).toBeNull()
    expect(sworn(later)?.status).toBe('block')
  })

  it('refuses a verification request when a facts paragraph is explicitly not set beside a draft-wide basis', () => {
    const factParagraph: Paragraph = { id: 'f1', text: 'Zorvan Quillfeather fact paragraph.', factIds: ['fact-1'],
      basis: null, basisNotSet: true }
    const m = base({ oneBasis: 'records', sections: {
      ...base().sections,
      facts: section('facts', [factParagraph]),
    } })
    expect(() => buildSectionRequest({ m, matterId: 'm1', requestId: 'r1', sectionId: 'verification',
      instruction: null, passageText: () => null } as Parameters<typeof buildSectionRequest>[0]))
      .toThrow('a sworn section needs a basis for every paragraph: facts/f1')
  })
})
