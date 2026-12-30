// gf40 point 3: the UNDER line is not put before an answer that already says under, in English ("under Section 5
// of ...") or Hindi ("... के अंतर्गत", "... के अधीन", "... के अन्तर्गत"). Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { alreadyUnder } from './buildDocument'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import type { PartValues } from './export'

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const underLines = (typed: string): string[] => {
  const m = { ...emptyMatter(), paperLayout: 2, docTypeId: 'misc_application', docAnswers: { filed_under: typed } } as unknown as MatterBodyV1
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'misc_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(), values,
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === 'paragraph'
    ? [b.runs.map((r) => r.text).join('')] : []))
    .filter((line) => line.includes(typed.trim()))
}

describe('gf40 point 3: an answer that already says under is printed as typed', () => {
  it.each([
    'इलाहाबाद उच्च न्यायालय नियमावली, 1952 के अध्याय 8 के नियम 5 के अंतर्गत',
    'इलाहाबाद उच्च न्यायालय नियमावली, 1952 के अध्याय 8 के नियम 5 के अन्तर्गत',
    'इन्वेंटेड अधिनियम की धारा 5 के अधीन',
    'under Section 5 of the Invented Act',
    'Under Section 5 of the Invented Act',
    'Order XLI Rule 5 read with under Section 151 of the Invented Act',
  ])('prints %s without another UNDER', (answer) => {
    expect(underLines(answer)).toEqual([answer])
  })

  it('still puts UNDER before an answer that does not say it', () => {
    expect(underLines('Section 5 of the Invented Act')).toEqual(['UNDER Section 5 of the Invented Act'])
    expect(underLines('अनुसूची II')).toEqual(['UNDER अनुसूची II'])
    expect(alreadyUnder('Under Trial Prisoners (Made-up) Act, s. 3')).toBe(false)
  })
})
