import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const underLines = (typed: string): string[] => {
  const m = { ...emptyMatter(), docTypeId: 'misc_application', docAnswers: { filed_under: typed } } as unknown as MatterBodyV1
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'misc_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === 'paragraph'
    ? [b.runs.map((r) => r.text).join('')] : [])).filter((line) => /^(?:under\b|u\/)/i.test(line))
}

describe('the UNDER line', () => {
  it('does not say UNDER twice when the answer already begins with it', () => {
    expect(underLines('Under Section 5 of the Made-up Act')).toEqual(['UNDER Section 5 of the Made-up Act'])
    expect(underLines('under: Order XLI Rule 5')).toEqual(['UNDER Order XLI Rule 5'])
  })

  it('does not say it twice before sub-sections, provisions or "U/s"', () => {
    expect(underLines('Under sub-section (1) of section 5')).toEqual(['UNDER sub-section (1) of section 5'])
    expect(underLines('Under Sub Rule (2) of Rule 9')).toEqual(['UNDER Sub Rule (2) of Rule 9'])
    expect(underLines('under the provisions of the Made-up Act')).toEqual(['UNDER the provisions of the Made-up Act'])
    expect(underLines('under provisions of the Made-up Act')).toEqual(['UNDER provisions of the Made-up Act'])
    expect(underLines('U/s 5 of the Made-up Act')).toEqual(['U/s 5 of the Made-up Act'])
    expect(underLines('U/A 226 of the Made-up Act')).toEqual(['U/A 226 of the Made-up Act'])
    expect(underLines('U/Section 5 of the Made-up Act')).toEqual(['U/Section 5 of the Made-up Act'])
    expect(underLines('Under proviso to section 5')).toEqual(['UNDER proviso to section 5'])
    expect(underLines('Under Schedules I and II')).toEqual(['UNDER Schedules I and II'])
    expect(underLines('U/Schedule II')).toEqual(['U/Schedule II'])
    expect(underLines('u/s. 5 of the Made-up Act')).toEqual(['u/s. 5 of the Made-up Act'])
  })

  it('prints a Hindi schedule answer with the word once, in each form', () => {
    expect(underLines('Under अनुसूची II')).toEqual(['UNDER अनुसूची II'])
    expect(underLines('under अनुसूची 2')).toEqual(['UNDER अनुसूची 2'])
    expect(underLines('U/अनुसूची II')).toEqual(['U/अनुसूची II'])
    expect(underLines('अनुसूची II')).toEqual(['UNDER अनुसूची II'])
    expect(underLines('Under अनुसूचियाँ I और II')).toEqual(['UNDER अनुसूचियाँ I और II'])
  })

  it('still prints one UNDER for a bare schedule and a lower-case section', () => {
    expect(underLines('Schedule II')).toEqual(['UNDER Schedule II'])
    expect(underLines('under section 5')).toEqual(['UNDER section 5'])
  })

  it('keeps an answer that only starts with the same letters', () => {
    expect(underLines('Under-trial Prisoners (Made-up) Act')).toEqual(['UNDER Under-trial Prisoners (Made-up) Act'])
    expect(underLines('Under Trial Prisoners (Made-up) Act, s. 3')).toEqual(['UNDER Under Trial Prisoners (Made-up) Act, s. 3'])
    expect(underLines('Underground Waters Act, section 2')).toEqual(['UNDER Underground Waters Act, section 2'])
  })
})
