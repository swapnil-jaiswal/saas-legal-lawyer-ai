// The stay application's Filed under line prints under its case-number line, not above the court heading.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({ sectionId, status: 'approved',
  currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] })

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'stay',
  docAnswers: { filed_under: 'Section 22 of the Innovated Act' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 7',
    applicationNumber: 'Invented App 9', advocateName: 'Invented Counsel', advocateEnrolment: 'ENR-1',
    counselFor: 'petitioner', deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    stay_application: sec('stay_application', [para('sa1', 'Invented stay application.')]),
    stay_affidavit: sec('stay_affidavit', [para('sa2', 'Invented stay affidavit.')]),
  },
})

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'stay', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), now: NOW, newId: () => `id-${++n}`,
    values: { advocateName: 'Invented Counsel', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2031-04-05', caseNumber: 'Invented Case 7', deponent: 'Zorvan Quillfeather' },
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

describe('the stay application Filed under line', () => {
  it('prints under the case-number line in the stay title', () => {
    const doc = build(matter())
    const title = doc.sections.find((s) => s.part === 'stay_title')
    expect(title).toBeDefined()
    const lines = (title?.blocks ?? []).flatMap((b) =>
      (b.kind === 'paragraph' || b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : []))
    const under = lines.findIndex((line) => line === 'UNDER Section 22 of the Innovated Act')
    expect(under).toBeGreaterThan(-1)
    expect(lines[under - 1]).toBe('Invented Case 7')
    expect(lines[0]).toBe('Invented Court')
  })
})
