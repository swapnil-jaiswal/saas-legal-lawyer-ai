// The counter affidavit's opening line names the deponent above the first reply section that prints, as the
// rejoinder affidavit's does. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import type { PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${sectionId}-p1`, text)] }],
})

function build(m: MatterBodyV1): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'counter_affidavit', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
}))

const counterAffidavit = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'counter_affidavit', paperLayout: 2,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'd1', role: 'deponent', order: 2, name: 'Kavren Solwick', aliases: [], description: '',
      age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' },
  ],
  caseDetails: { deponent: 'Kavren Solwick', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', 'Invented preliminary submission.'),
    para_wise_reply: sec('para_wise_reply', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

describe('the counter affidavit opening', () => {
  it('names the deponent and the particulars held in the register, above the first reply section', () => {
    const texts = textsOf(build(counterAffidavit()))
    const opening = 'I, Kavren Solwick, aged about 44 years, son of Invented Father, resident of 9 Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:'
    expect(texts).toContain(opening)
    expect(texts.filter((text) => text === opening)).toHaveLength(1)
    expect(texts.indexOf(opening)).toBeLessThan(texts.indexOf('Preliminary submissions'))
  })

  it('names the one respondent as deponent with that row’s particulars when no deponent is typed', () => {
    const m = counterAffidavit()
    m.parties = m.parties.filter((party) => party.role !== 'deponent').map((party) => party.role === 'respondent'
      ? { ...party, age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' } : party)
    m.caseDetails = { place: 'Invented Town', date: '2031-04-05' }
    const texts = textsOf(build(m))
    const opening = 'I, Mirel Tandakar, aged about 44 years, son of Invented Father, resident of 9 Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:'
    expect(texts).toContain(opening)
  })

  // An old draft (no paperLayout mark) keeps the live rule: no respondent is taken as the deponent.
  it('leaves an old draft without the one respondent named as deponent', () => {
    const m = counterAffidavit()
    delete (m as { paperLayout?: unknown }).paperLayout
    m.parties = m.parties.filter((party) => party.role !== 'deponent').map((party) => party.role === 'respondent'
      ? { ...party, age: '44', parentage: 'son of Invented Father', address: '9 Invented Lane' } : party)
    m.caseDetails = { place: 'Invented Town', date: '2031-04-05' }
    expect(textsOf(build(m)).some((text) => text.startsWith('I, Mirel Tandakar, aged about '))).toBe(false)
  })

  it('stands above the para-wise reply when the preliminary submissions have no text', () => {
    const m = counterAffidavit()
    delete m.sections.preliminary_submissions
    const texts = textsOf(build(m))
    const opening = 'I, Kavren Solwick, aged about 44 years, son of Invented Father, resident of 9 Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:'
    expect(texts.filter((text) => text === opening)).toHaveLength(1)
    expect(texts.indexOf(opening)).toBeLessThan(texts.indexOf('Para-wise reply to the writ petition'))
  })
})
