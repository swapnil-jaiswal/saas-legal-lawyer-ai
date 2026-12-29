// The title variant a yes/no answer selects prints where the application's own heading prints (the body, under the
// cause title) and in the index entry for that application. A Hindi draft prints the Hindi variant. "no" changes nothing.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { translate } from './i18n'
import { hindiTitleVariant } from './hindiPrint'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const VARIANT = 'Application for substitution and for setting aside abatement'
const VARIANT_HI = translate('hi', 'doctype.title_variant.substitution_application.setting_aside_abatement.yes')
const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null }
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

// A drafted application section: the body prints its heading only where the section has text.
const drafted = (sectionId: string) => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-1`, text: 'Invented paragraph text for the application.', factIds: [], basis: null }] }],
})

const matter = (answers?: MatterBodyV1['docAnswers'], draftLanguage?: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'substitution_application',
  sections: { application: drafted('application') },
  ...(answers === undefined ? {} : { docAnswers: answers }),
  ...(draftLanguage === undefined ? {} : { draftLanguage }),
} as unknown as MatterBodyV1)

const build = (m: MatterBodyV1) => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'substitution_application', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented draft', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

// The heading lines the body prints, in order.
const headingsOf = (m: MatterBodyV1): string[] => {
  const doc = build(m)
  return doc.sections.flatMap((s) => s.blocks)
    .flatMap((b) => (b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : []))
}

// The description of every index row the file plans for this matter.
const indexOf = (m: MatterBodyV1): string[] => {
  const doc = build(m)
  return buildIndexPlan(doc.sections, m, template(), 'substitution_application').rows.map((r) => r.description)
}

describe('the title variant in the heading and the index', () => {
  it('yes: the application heading and its index entry carry the variant title', () => {
    const m = matter({ setting_aside_abatement: true })
    expect(headingsOf(m)).toContain(VARIANT)
    expect(headingsOf(m)).not.toContain('Application')
    expect(indexOf(m)).toContain(VARIANT)
    expect(indexOf(m)).not.toContain('Application')
  })

  it('no: the heading and the index entry stay the application title', () => {
    const m = matter({ setting_aside_abatement: false })
    expect(headingsOf(m)).toContain('Application')
    expect(headingsOf(m)).not.toContain(VARIANT)
    expect(indexOf(m)).toContain('Application')
    expect(indexOf(m)).not.toContain(VARIANT)
  })

  it('no answer at all: the output is the same as a no', () => {
    expect(headingsOf(matter())).toEqual(headingsOf(matter({ setting_aside_abatement: false })))
    expect(indexOf(matter())).toEqual(indexOf(matter({ setting_aside_abatement: false })))
  })

  it('a Hindi yes: the paper prints the Hindi variant word marked for it in the heading and the index', () => {
    const m = matter({ setting_aside_abatement: true }, 'hi')
    expect(VARIANT_HI).not.toBe('doctype.title_variant.substitution_application.setting_aside_abatement.yes')
    const printed = hindiTitleVariant('doctype.title_variant.substitution_application.setting_aside_abatement.yes')
    expect(printed).not.toBeNull()
    expect(headingsOf(m)).toContain(printed)
    expect(headingsOf(m)).not.toContain(VARIANT)
    expect(headingsOf(m)).not.toContain(VARIANT_HI)
    expect(indexOf(m)).toContain(printed)
    expect(indexOf(m)).not.toContain(VARIANT)
  })

  it('the document title follows the same variant in a Hindi draft', () => {
    const printed = hindiTitleVariant('doctype.title_variant.substitution_application.setting_aside_abatement.yes')
    expect(build(matter({ setting_aside_abatement: true }, 'hi')).documentTitle).toBe(printed)
    expect(build(matter({ setting_aside_abatement: true })).documentTitle).toBe(VARIANT)
  })
})
