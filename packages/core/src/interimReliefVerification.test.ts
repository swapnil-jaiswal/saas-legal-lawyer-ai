// The interim relief application ends its affidavit with its own full verification, exactly as the other applications
// do, and the export gate reads its affidavit as sworn in the same way it reads the misc application's affidavit.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { AnnexureReport, ExportGateInput, PartValues } from './export'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocBlock, DocParagraph } from './document'

const NOW = '2030-02-11T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const para = (id: string, text: string, basis: Basis | null): Paragraph => ({ id, text, factIds: [], basis })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
})

const interview = [{ key: 'filed_under', answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }]

// The interim relief sections: the application, its prayer and the affidavit in support.
const interimSections = (affidavitBasis: Basis | null): Record<string, SectionDraft> => ({
  application: sec('application', [para('ap1', 'Invented application paragraph.', 'records')]),
  interim_prayer: sec('interim_prayer', [para('ip1', 'Invented interim prayer.', 'records')]),
  application_affidavit: sec('application_affidavit', [
    para('aa1', 'Invented records paragraph.', 'records'),
    para('aa2', 'Invented advice paragraph.', affidavitBasis),
  ]),
})
const miscSections = (affidavitBasis: Basis | null): Record<string, SectionDraft> => ({
  application: sec('application', [para('ap1', 'Invented application paragraph.', 'records')]),
  application_affidavit: sec('application_affidavit', [
    para('aa1', 'Invented records paragraph.', 'records'),
    para('aa2', 'Invented advice paragraph.', affidavitBasis),
  ]),
})
const LABELS = new Map([['ap1', '1'], ['ip1', '1'], ['aa1', '1'], ['aa2', '2']])

const matter = (documentId: DocumentId, sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: documentId, interview, sections,
} as MatterBodyV1)

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }

const build = (documentId: DocumentId, m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: documentId, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: LABELS, values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const verificationTexts = (doc: CaseDocument): string[] => {
  const found = doc.sections.find((s) => s.part === 'verification_block')
  if (found === undefined) return []
  return found.blocks
    .filter((b: DocBlock): b is DocParagraph => b.kind !== 'table' && b.kind !== 'pageBreak')
    .map((p) => p.runs.map((r) => r.text).join(''))
}

const gate = (documentId: DocumentId, m: MatterBodyV1) => exportGate({
  matter: m, template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: NO_ANNEXURES,
  importPending: false, defects: [], documentId,
} as ExportGateInput)
const swornItem = (documentId: DocumentId, m: MatterBodyV1) =>
  gate(documentId, m).items.find((i) => i.id === 'sworn_basis')

describe('interim relief application verification', () => {
  it('prints its own full verification after the affidavit, from the affidavit paragraphs, before the advocate block', () => {
    const doc = build('interim_relief_application', matter('interim_relief_application', interimSections('legal_advice')))
    const texts = verificationTexts(doc)
    expect(texts[0]).toBe('VERIFICATION')
    expect(texts).toContain('I, the deponent above named, do hereby verify that the contents of paragraph 1 are true '
      + 'as per records and that the contents of paragraph 2 are based on legal advice, which I believe to be true.')
    expect(texts.some((t) => t.startsWith('Place:'))).toBe(true)
    expect(texts.some((t) => t.startsWith('Date:'))).toBe(true)
    expect(texts[texts.length - 1]).toBe('DEPONENT')
    expect(texts.join('\n')).not.toMatch(/no part of it is false|nothing material has been concealed/i)
    const order = doc.sections.map((s) => s.sectionId ?? s.part)
    expect(order.indexOf('verification_block')).toBeGreaterThan(order.indexOf('application_affidavit'))
    expect(order.indexOf('verification_block')).toBeLessThan(order.indexOf('advocate_block'))
  })

  it('prints the same verification clause as the misc application for the same affidavit', () => {
    const interim = verificationTexts(build('interim_relief_application',
      matter('interim_relief_application', interimSections('legal_advice'))))
    const misc = verificationTexts(build('misc_application', matter('misc_application', miscSections('legal_advice'))))
    const clause = (texts: string[]) => texts.filter((t) => t.startsWith('I, the deponent above named'))
    expect(clause(interim)).toEqual(clause(misc))
    expect(clause(interim)).toHaveLength(1)
  })

  it('treats the affidavit as sworn in the gate, the same way as the misc application', () => {
    const interimBlocked = swornItem('interim_relief_application',
      matter('interim_relief_application', interimSections(null)))
    const miscBlocked = swornItem('misc_application', matter('misc_application', miscSections(null)))
    expect(interimBlocked?.status).toBe('block')
    expect(miscBlocked?.status).toBe(interimBlocked?.status)
    expect(interimBlocked?.detail).toContain('Affidavit in support')

    const interimOk = swornItem('interim_relief_application',
      matter('interim_relief_application', interimSections('legal_advice')))
    const miscOk = swornItem('misc_application', matter('misc_application', miscSections('legal_advice')))
    expect(interimOk?.status).toBe('pass')
    expect(miscOk?.status).toBe(interimOk?.status)
  })
})
