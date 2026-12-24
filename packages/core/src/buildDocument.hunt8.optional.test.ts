// An optional section whose text was deleted leaves no heading standing over nothing in the sworn affidavit.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { printedTexts } from './printedTexts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const section = (sectionId: string, id: string, text: string) => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: '2031-04-05T09:00:00.000Z', instruction: null, model: null,
    promptVersion: null, paragraphs: [{ id, text, factIds: [], basis: 'personal_knowledge' }] }] })
const matter = (documents: string): MatterBodyV1 => ({ ...emptyMatter(), docTypeId: 'evidence_affidavit',
  sections: {
    statement_of_facts: section('statement_of_facts', 's1', 'Invented statement.'),
    documents_relied_on: section('documents_relied_on', 'd1', documents),
  } }) as unknown as MatterBodyV1

const printed = (m: MatterBodyV1) => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'evidence_affidavit', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented', labels: paragraphLabels(m, 'evidence_affidavit', template().numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
    ? [b.runs.map((r) => r.text).join('')] : []))
}

describe('an optional section with no text', () => {
  it('prints no heading over nothing, and the checks read no heading either', () => {
    for (const blank of ['', '   ', '\u200B']) {
      expect(printed(matter(blank))).not.toContain('Documents relied on')
      expect(printedTexts(matter(blank), 'evidence_affidavit', template()).map((one) => one.text))
        .not.toContain('Documents relied on')
    }
  })

  it('still prints its heading once it has text', () => {
    expect(printed(matter('Invented document.'))).toContain('Documents relied on')
    expect(printedTexts(matter('Invented document.'), 'evidence_affidavit', template()).map((one) => one.text))
      .toContain('Documents relied on')
  })
})
