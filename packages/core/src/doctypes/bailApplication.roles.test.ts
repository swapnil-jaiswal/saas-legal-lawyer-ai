// The bail application's cause title uses the role words of its own definition in English and in a Hindi draft.
// Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import { PAPER_CHOICES_KEY } from '../paperChoices'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { MatterBodyV1, SectionDraft } from '../matter'
import type { PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'criminal_application'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }],
})

const matter = (lang: 'en' | 'hi'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: ID, draftLanguage: lang,
  docAnswers: { which_application: 'First', fir_number_date: 'FIR 1 of 2031', police_station: 'Invented Thana',
    offence_sections: 'Section 1 of the Made-up Act', other_cases: 'None', earlier_bail: 'None', pending_bail: 'None' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'State of Inventia', aliases: [], description: '' },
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

describe('the bail application cause title', () => {
  it.each([
    ['en', '…Applicant(s)', '…Opposite party'],
    ['hi', '…आवेदक(गण)', '…प्रत्यर्थी'],
  ] as const)('names the sides %s with the pair %s and %s in the cause title', (lang, applicant, opposite) => {
    const cause = causeTexts(build(matter(lang)))
    expect(cause).toContain(applicant)
    expect(cause).toContain(opposite)
    expect(cause).not.toContain('…Petitioner(s)')
    expect(cause).not.toContain('…Respondent(s)')
    expect(cause.join('\n')).not.toMatch(/याचिकाकर्ता|प्रतिवादी/)
    if (lang === 'hi') expect(cause.join('\n')).not.toMatch(/Applicant|Opposite party/)
  })

  it('follows the party-count choice for Applicant, as the template labels do', () => {
    const m = { ...matter('en'), [PAPER_CHOICES_KEY]: { partyLabelsByCount: true } } as MatterBodyV1
    const cause = causeTexts(build(m))
    expect(cause).toContain('…Applicant')
    expect(cause).not.toContain('…Applicant(s)')
    expect(cause).toContain('…Opposite party')
  })
})
