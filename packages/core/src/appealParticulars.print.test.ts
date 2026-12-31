// The typed particulars of an appeal print even when the template leaves out the memo of parties, and a Hindi draft
// prints their labels from the catalogue. Invented names and words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock, DocParagraph } from './document'
import type { MatterBodyV1, SectionDraft } from './matter'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
  date: '1 January 2099', caseNumber: 'No. 1', deponent: 'Invented Person' }

const sec = (sectionId: string, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'first_appeal',
  sections: {
    facts: sec('facts', 'Invented facts one.'),
    grounds_of_appeal: sec('grounds_of_appeal', 'Invented grounds one.'),
    prayer: sec('prayer', 'Invented prayer one.'),
  },
  interview: [{ key: 'filed_under', answer: 'Section 7 of the Made-up Act', notApplicable: false, answeredAt: NOW }],
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  fieldValues: { court_fee: 'Fee words', valuation: 'Value words' },
  ...over,
})

function build(m: MatterBodyV1, t: CourtTemplateV1 = tpl()): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'first_appeal', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented appeal draft', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const docLines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => texts(s.blocks))

describe('the grounds of an appeal use the court template heading and numbering', () => {
  it('prints GROUNDS and A. for the first ground of a first appeal', () => {
    const m = matter({ paperLayout: 2 })
    const t = tpl()
    const labels = paragraphLabels(m, 'first_appeal', t.numbering)
    let n = 0
    const doc = buildCaseDocument({
      matter: m, document: 'first_appeal', template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
      title: 'Invented appeal draft', labels, values, now: NOW, newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    expect(docLines(doc)).toContain('GROUNDS')
    expect(docLines(doc)).not.toContain('Grounds of appeal')
    const printed = doc.sections.filter((s) => s.sectionId === 'grounds_of_appeal').flatMap((s) => s.blocks)
      .filter((b): b is DocParagraph => b.kind === 'paragraph' && b.label !== null).map((b) => b.label)
    expect(printed).toContain('A.')
  })
})

describe('appeal particulars print with or without the memo of parties component', () => {
  it('still prints the court fee and valuation when the template leaves out the memo of parties', () => {
    const t = tpl()
    t.components.memoOfParties = false
    const lines = docLines(build(matter(), t))
    expect(lines).toContain('Court fee paid on the memo of appeal: Fee words')
    expect(lines).toContain('Valuation of the appeal: Value words')
  })
})

describe('appeal particulars in a Hindi draft', () => {
  it('prints the catalogue Hindi labels for the particulars', () => {
    const lines = docLines(build(matter({ draftLanguage: 'hi' })))
    expect(lines).toContain('अपील के ज्ञापन पर दिया गया न्यायालय शुल्क: Fee words')
    expect(lines).toContain('अपील का मूल्यांकन: Value words')
    expect(lines).not.toContain('Court fee paid on the memo of appeal: Fee words')
    expect(lines).not.toContain('Valuation of the appeal: Value words')
  })
})
