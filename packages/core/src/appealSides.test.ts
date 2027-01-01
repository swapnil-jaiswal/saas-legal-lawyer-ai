// Side words of an appeal in the built paper and of a revision in its cause-title context. The appeal's missing side
// is named in exportGate.sideWords.test.ts, and its screen words are rendered in AppealSides.screens.test.tsx.
// Invented names and words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { causeTitleContextFor } from './causeTitleContext'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const VALUES = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
const APPEALS = ['first_appeal', 'second_appeal', 'fafo', 'special_appeal'] as const

const matter = (id: string, en: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: 'en',
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
  ...en,
})
const build = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const docLines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))

describe('side words of a revision', () => {
  it('names a revision Revisionist and Opposite party, as a paper of its own labels says', () => {
    const revision = {
      kind: 'arzi-doctype', version: 1, id: 'revision_petition', title: 'Revision', family: 'application',
      forum: 'district_court', confirmed: false, parent: null,
      parties: [{ role: 'petitioner', label: 'Revisionist' }, { role: 'respondent', label: 'Opposite party' }],
      sections: [], layout: [], questions: [], dateFields: [], limitationCheck: false, numbering: {},
    } as unknown as DocTypeDefinition
    expect(causeTitleContextFor(revision, matter('petition')).partyLabels).toEqual({
      petitioner: 'Revisionist', respondent: 'Opposite party',
    })
  })

})

describe('an appeal keeps its own side words', () => {
  it('prints Appellant and Respondent in the cause title and memo of parties of every appeal', () => {
    for (const id of APPEALS) {
      const lines = docLines(build(matter(id), id)).join('\n')
      expect(lines, id).toContain('…Appellant(s)')
      expect(lines, id).toContain('…Respondent(s)')
      expect(lines, id).not.toContain('Petitioner(s)')
    }
  })

  it('prints a writ petition exactly as it printed before', () => {
    const lines = docLines(build(matter('petition'), 'petition'))
    expect(lines).toEqual([
      'INDEX', 'Sl. No.', 'Particulars', 'Page No.', '1', 'MEMO OF PARTIES', '', 'MEMO OF PARTIES',
      '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS', '1. Mirel Tandakar', '…Respondent(s)',
      '__________', '__________', 'Invented Case 1', '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS',
      '1. Mirel Tandakar', '…Respondent(s)', 'Invented Advocate', 'ENR-0-0', '__________',
      'Place: Invented Town', 'Date: 2030-01-10',
    ])
  })

  it('prints a new writ petition with the labelled court heading and the party block once', () => {
    const lines = docLines(build(matter('petition', { paperLayout: 2 }), 'petition'))
    expect(lines).toEqual([
      'INDEX', 'Sl. No.', 'Particulars', 'Page No.', '1', 'MEMO OF PARTIES', '', 'MEMO OF PARTIES',
      '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS', '1. Mirel Tandakar', '…Respondent(s)',
      'Court: __________', 'Invented Case 1', 'Invented Advocate', 'ENR-0-0', '__________',
      'Place: Invented Town', 'Date: 10 January 2030',
    ])
  })
})
