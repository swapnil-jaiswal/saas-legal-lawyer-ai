// gf40: an answer that already says under ("Under Section 5 ...", "... के अंतर्गत") prints as the advocate wrote
// it; the word UNDER is not put before it. An answer that does not say under still gets one UNDER.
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
  const m = { ...emptyMatter(), paperLayout: 2, docTypeId: 'misc_application', docAnswers: { filed_under: typed } } as unknown as MatterBodyV1
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'misc_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === 'paragraph'
    ? [b.runs.map((r) => r.text).join('')] : [])).filter((line) => /^(?:under\b|u\/)/i.test(line) || line.includes(typed.trim()))
}

describe('the UNDER line', () => {
  it('prints an answer that already begins with under as the advocate wrote it', () => {
    expect(underLines('Under Section 5 of the Made-up Act')).toEqual(['Under Section 5 of the Made-up Act'])
    expect(underLines('under: Order XLI Rule 5')).toEqual(['under: Order XLI Rule 5'])
  })

  it('prints as written before sub-sections, provisions and "U/s"', () => {
    expect(underLines('Under sub-section (1) of section 5')).toEqual(['Under sub-section (1) of section 5'])
    expect(underLines('Under Sub Rule (2) of Rule 9')).toEqual(['Under Sub Rule (2) of Rule 9'])
    expect(underLines('under the provisions of the Made-up Act')).toEqual(['under the provisions of the Made-up Act'])
    expect(underLines('under provisions of the Made-up Act')).toEqual(['under provisions of the Made-up Act'])
    expect(underLines('U/s 5 of the Made-up Act')).toEqual(['U/s 5 of the Made-up Act'])
    expect(underLines('U/A 226 of the Made-up Act')).toEqual(['U/A 226 of the Made-up Act'])
    expect(underLines('U/Section 5 of the Made-up Act')).toEqual(['U/Section 5 of the Made-up Act'])
    expect(underLines('Under proviso to section 5')).toEqual(['Under proviso to section 5'])
    expect(underLines('Under Schedules I and II')).toEqual(['Under Schedules I and II'])
    expect(underLines('U/Schedule II')).toEqual(['U/Schedule II'])
    expect(underLines('u/s. 5 of the Made-up Act')).toEqual(['u/s. 5 of the Made-up Act'])
  })

  it('prints a Hindi schedule answer as it was written, and one UNDER where it says none', () => {
    expect(underLines('Under अनुसूची II')).toEqual(['Under अनुसूची II'])
    expect(underLines('under अनुसूची 2')).toEqual(['under अनुसूची 2'])
    expect(underLines('U/अनुसूची II')).toEqual(['U/अनुसूची II'])
    expect(underLines('अनुसूची II')).toEqual(['UNDER अनुसूची II'])
    expect(underLines('Under अनुसूचियाँ I और II')).toEqual(['Under अनुसूचियाँ I और II'])
  })

  it('prints an answer that says under in Hindi as it was written', () => {
    const answer = 'इलाहाबाद उच्च न्यायालय नियमावली, 1952 के अध्याय 8 के नियम 5 के अंतर्गत'
    expect(underLines(answer)).toEqual([answer])
    const typed = 'Invented Act की धारा 5 के अधीन'
    expect(underLines(typed)).toEqual([typed])
  })

  it('still puts one UNDER before a bare schedule and a lower-case section', () => {
    expect(underLines('Schedule II')).toEqual(['UNDER Schedule II'])
    expect(underLines('under section 5')).toEqual(['under section 5'])
    expect(underLines('Section 5 of the Made-up Act')).toEqual(['UNDER Section 5 of the Made-up Act'])
  })

  it('keeps an answer that only starts with the same letters', () => {
    expect(underLines('Under-trial Prisoners (Made-up) Act')).toEqual(['UNDER Under-trial Prisoners (Made-up) Act'])
    expect(underLines('Under Trial Prisoners (Made-up) Act, s. 3')).toEqual(['UNDER Under Trial Prisoners (Made-up) Act, s. 3'])
    expect(underLines('Underground Waters Act, section 2')).toEqual(['UNDER Underground Waters Act, section 2'])
  })
})
