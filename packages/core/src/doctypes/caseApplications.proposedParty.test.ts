// The impleadment application's cause title names the person to be added as the proposed party, in English and in a
// Hindi draft. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { MatterBodyV1, SectionDraft } from '../matter'
import type { PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'other_party_application'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }],
})

const matter = (lang: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: ID, draftLanguage: lang,
  docAnswers: { main_case: 'Writ Petition 7 of 2031', added_as: 'respondent' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Vaidehi', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Invented Board of Clerks', aliases: [], description: '' },
    { id: 'n1', role: 'other_person', order: 2, name: 'Invented Trust', aliases: [], description: '' },
  ],
  sections: {
    application: sec('application', 'Invented application.'),
    application_prayer: sec('application_prayer', 'Invented prayer.'),
    application_affidavit: sec('application_affidavit', 'Invented affidavit.'),
  },
})

function build(m: MatterBodyV1): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: ID, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const causeTexts = (doc: CaseDocument): string[] => doc.sections
  .filter((s) => s.part === 'cause_title')
  .flatMap((s) => s.blocks.flatMap((b) => {
    if (b.kind === 'pageBreak') return []
    if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
    return [b.runs.map((r) => r.text).join('')]
  }))

describe('the impleadment cause title', () => {
  it('prints the person to be added under the proposed party label in English', () => {
    const cause = causeTexts(build(matter('en')))
    expect(cause).toContain('1. Invented Vaidehi')
    expect(cause).toContain('…Petitioner(s)')
    expect(cause).toContain('1. Invented Board of Clerks')
    expect(cause).toContain('…Respondent(s)')
    expect(cause).toContain('1. Invented Trust')
    // decision (point 8a): the proposed party label has the leading ellipsis of the other side labels.
    expect(cause).toContain('…Person to be added')
  })

  it('prints the person to be added under the Hindi proposed party label in a Hindi draft', () => {
    const cause = causeTexts(build(matter('hi')))
    expect(cause).toContain('1. Invented Trust')
    // decision (point 8a): one person is the singular Hindi label.
    expect(cause).toContain('…जोड़ा जाने वाला व्यक्ति')
    expect(cause.join('\n')).not.toContain('Person to be added')
  })

  it.each([
    ['en', ['…Person to be added', '…Persons to be added']],
    ['hi', ['…जोड़ा जाने वाला व्यक्ति', '…जोड़े जाने वाले व्यक्ति']],
  ] as const)('labels one and two added persons in %s with a leading ellipsis and the plural form', (lang, labels) => {
    const one = build(matter(lang))
    expect(causeTexts(one)).toContain(labels[0])
    const two = build({ ...matter(lang), parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Vaidehi', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Invented Board of Clerks', aliases: [], description: '' },
      { id: 'n1', role: 'other_person', order: 2, name: 'Invented Trust', aliases: [], description: '' },
      { id: 'n2', role: 'other_person', order: 3, name: 'Invented Society', aliases: [], description: '' },
    ] })
    const cause = causeTexts(two)
    expect(cause).toContain(labels[1])
    expect(cause).not.toContain(labels[0])
  })
})
