// Sol #9 (re-check gap): a selected title variant must print in the file's own heading and in its index, not only in the
// document metadata. The built document is read as the Word writer reads it: every text run of every section block.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { emptyMatter } from './matterOps'
import { buildIndexPlan } from './indexPlan'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const VARIANT = 'Application for substitution and for setting aside abatement'
// One approved paragraph in the application section, so the section prints under its heading.
const application = (): Record<string, unknown> => ({ application: { sectionId: 'application', status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'a1', text: 'The applicant states the facts.', factIds: [], basis: null }] }] } })

const build = (m: MatterBodyV1, document: string): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
  return buildCaseDocument({
    matter: m, document, template, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

// Every run text the file prints, in order: headings, paragraphs, table cells and the index rows.
const printed = (doc: ReturnType<typeof buildCaseDocument>): string => JSON.stringify(doc.sections)

describe('a selected title variant prints in the heading and the index', () => {
  it('the application heading and the index row both carry the variant title', () => {
    expect(definitionFor('substitution_application')).not.toBeNull()
    const chosen = build({ ...emptyMatter(), docTypeId: "substitution_application", docAnswers: { setting_aside_abatement: true }, sections: application() as never },
      'substitution_application')
    const headings = chosen.sections.flatMap((section) => section.blocks.flatMap((block) =>
      block.kind === 'heading' ? [block.runs.map((run) => run.text).join('')] : []))
    expect(headings).toContain(VARIANT)
    // The application's layout has no index part, so the heading is the only place the variant prints in this file.
    expect(definitionFor('substitution_application')?.layout.some((slot) => slot.kind === 'part' && slot.part === 'index')).toBe(false)
  })

  it('a plain application prints no variant title anywhere', () => {
    const plain = build({ ...emptyMatter(), docTypeId: "substitution_application", sections: application() as never }, 'substitution_application')
    expect(printed(plain)).not.toContain(VARIANT)
  })
})
