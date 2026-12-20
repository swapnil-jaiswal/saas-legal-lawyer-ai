// The Word file's title property follows the title variant a yes/no answer selects through the whole build path
// (matter docAnswers -> definition titleVariants -> buildCaseDocument -> buildDocxParts), and stays the definition's
// title when no answer selects one.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { emptyMatter } from '@arzi/core/matterOps'
import { buildPart } from '@arzi/core/parts'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { PartValues } from '@arzi/core/export'
import { buildDocxParts } from './docxXml'

const NOW = '2031-04-05T09:00:00.000Z'
const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const build = (matter: MatterBodyV1) => {
  let n = 0
  return buildCaseDocument({
    matter, document: 'substitution_application', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented draft', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const substitution = (answers?: MatterBodyV1['docAnswers']): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'substitution_application', ...(answers === undefined ? {} : { docAnswers: answers }),
})

describe('the document title property in Word', () => {
  it('uses the selected title variant when the yes answer is stored on the matter', () => {
    const doc = build(substitution({ setting_aside_abatement: true }))
    expect(doc.documentTitle).toBe('Application for substitution and for setting aside abatement')
    const parts = buildDocxParts(doc, template())
    expect(parts.get('docProps/core.xml')).toContain(
      '<dc:title>Application for substitution and for setting aside abatement</dc:title>')
  })

  it('keeps the definition title when the answer is false or absent', () => {
    for (const matter of [substitution({ setting_aside_abatement: false }), substitution()]) {
      const doc = build(matter)
      expect(doc).not.toHaveProperty('documentTitle')
      const parts = buildDocxParts(doc, template())
      expect(parts.get('docProps/core.xml')).toContain('<dc:title>Substitution application</dc:title>')
    }
  })
})
