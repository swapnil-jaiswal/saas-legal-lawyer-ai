// A saved draft of a general application keeps the side words it printed before this version. Only a draft begun
// with this version, or one carrying the stored side-words answer, prints Applicant and Opposite party; adding,
// editing or removing a party never changes them. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { causeTitleContextFor } from './causeTitleContext'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party } from './matter'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
const matter = (lang: 'en' | 'hi', over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'misc_application', draftLanguage: lang,
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
  ...over,
})
const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'misc_application', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented', labels: new Map(), values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const causeTexts = (doc: CaseDocument): string[] => doc.sections
  .filter((s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
  .flatMap((s) => texts(s.blocks))

describe('the side words of a saved general application', () => {
  it('an old stored draft prints Petitioner and Respondent in the paper, memo and Hindi', () => {
    for (const lang of ['en', 'hi'] as const) {
      const m = matter(lang)
      const doc = build(m)
      const cause = causeTexts(doc)
      if (lang === 'en') {
        expect(cause).toContain('…Petitioner(s)')
        expect(cause).toContain('…Respondent(s)')
        expect(cause.join('\n')).not.toMatch(/Applicant|Opposite party/)
      } else {
        expect(cause).toContain('…याचिकाकर्ता(गण)')
        expect(cause).toContain('…प्रतिवादी(गण)')
        expect(cause.join('\n')).not.toMatch(/आवेदक|प्रत्यर्थी/)
      }
      const def = definitionFor('misc_application')!
      let n = 0
      const ctx = { matter: m, template: tpl(), labels: new Map<string, string>(), values: VALUES,
        ...causeTitleContextFor(def, m) }
      const memo = texts(buildPart('memo_of_parties', ctx, () => `id-${++n}`).blocks).join('\n')
      if (lang === 'en') expect(memo).not.toMatch(/Applicant|Opposite party/)
      else expect(memo).not.toMatch(/आवेदक|प्रत्यर्थी/)
    }
  })

  it('a new draft prints Applicant and Opposite party in English and Hindi', () => {
    const en = causeTexts(build(matter('en', { applicationSides: 'applicant' })))
    expect(en).toContain('…Applicant(s)')
    expect(en).toContain('…Opposite party(ies)')
    expect(en.join('\n')).not.toMatch(/Petitioner|Respondent/)
    const hi = causeTexts(build(matter('hi', { applicationSides: 'applicant' })))
    expect(hi).toContain('…आवेदक(गण)')
    expect(hi).toContain('…प्रत्यर्थी(गण)')
    expect(hi.join('\n')).not.toMatch(/याचिकाकर्ता|प्रतिवादी/)
  })

  it('an old draft with the stored side-words answer prints the new words', () => {
    const en = causeTexts(build(matter('en', { applicationSides: 'applicant' })))
    expect(en).toContain('…Applicant(s)')
    expect(en).toContain('…Opposite party(ies)')
  })
})
