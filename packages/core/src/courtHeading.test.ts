// A paper with no court, bench or case number typed still prints a labelled court heading to fill by hand, and the
// details gate does not let a paper with no heading at all say Ready.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const section = (sectionId: string): SectionDraft => {
  const paragraphs: Paragraph[] = [{ id: `${sectionId}-p1`, text: `Invented ${sectionId}`, factIds: [], basis: 'records' }]
  return { sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] }
}
const englishPetition = (caseDetails: MatterBodyV1['caseDetails']): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const s of ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit']) sections[s] = section(s)
  return {
    ...emptyMatter(), docTypeId: 'petition', draftLanguage: 'en', sections,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    caseDetails,
  } as unknown as MatterBodyV1
}
const linesOf = (m: MatterBodyV1): string[] => {
  const t = template()
  const labels = paragraphLabels(m, 'petition', t.numbering)
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'petition', template: t, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented file', labels,
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'EN/0000/2099', place: 'Invented Town', date: '2030-01-10', caseNumber: null, deponent: 'Zorvan Quillfeather' },
    now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const out: string[] = []
  for (const sd of doc.sections) for (const b of sd.blocks) {
    if (b.kind === 'paragraph' || b.kind === 'heading') out.push(b.runs.map((r) => r.text).join(''))
    else if (b.kind === 'table') for (const row of b.rows) for (const cell of row.cells) if ('text' in cell.value) out.push(cell.value.text)
  }
  return out
}

describe('court heading of the cause title', () => {
  it('prints a labelled hand-fill blank for the court, bench and case number', () => {
    const lines = linesOf(englishPetition({}))
    expect(lines).toContain('Court: __________')
    expect(lines).toContain('Bench: __________')
    expect(lines).toContain('Case number: __________')
  })

  it('blocks the details gate while the whole court heading is blank', () => {
    const matter = englishPetition({})
    const g = exportGate({
      matter, documentId: 'petition', template: template(), citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, unconfirmed: [], importPending: false, usedFallback: false, defects: [],
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    } as never)
    const item = g.items.find((one) => one.id === 'details_missing')
    expect(item?.status).toBe('block')
  })
})
