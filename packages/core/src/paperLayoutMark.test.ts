// The paper layout mark travels into the document: a new draft (paperLayout 2) carries it, an old draft (no mark)
// leaves the key out, so the Word file keeps the old text rule for an old draft. Names and dates are invented.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const docOf = (matter: MatterBodyV1) => {
  let n = 0
  return buildCaseDocument({
    matter, document: 'misc_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

describe('the paper layout mark on the document', () => {
  it('a new draft (paperLayout 2) carries the mark', () => {
    const doc = docOf({ ...emptyMatter(), paperLayout: 2 } as unknown as MatterBodyV1)
    expect(doc.paperLayout).toBe(2)
  })

  it('an old draft carries no paperLayout key', () => {
    const doc = docOf(emptyMatter())
    expect('paperLayout' in doc).toBe(false)
  })
})
