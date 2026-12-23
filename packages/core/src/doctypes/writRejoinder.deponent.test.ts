// The writ rejoinder's affidavit opening names the deponent from the register, as an application's does; the counter
// affidavit keeps printing exactly as before. Invented words only.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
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

function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
}))

const rejoinder = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'writ_rejoinder_affidavit',
  docAnswers: { reply_being_answered: 'Invented counter affidavit.' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'd1', role: 'deponent', order: 2, name: 'Zorvan Quillfeather', aliases: [], description: '',
      age: '41', parentage: 'son of Invented Father', address: '12 Invented Lane' },
  ],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    rejoinder_preliminary: sec('rejoinder_preliminary', 'Invented preliminary paragraph.'),
    rejoinder_para_wise: sec('rejoinder_para_wise', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

const counterAffidavit = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'counter_affidavit',
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', 'Invented preliminary submission.'),
    para_wise_reply: sec('para_wise_reply', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

describe('the rejoinder affidavit opening', () => {
  it('names the deponent and the particulars held in the register, before the para-wise reply', () => {
    const texts = textsOf(build(rejoinder(), 'writ_rejoinder_affidavit'))
    const opening = 'I, Zorvan Quillfeather, aged about 41 years, son of Invented Father, resident of 12 Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:'
    expect(texts).toContain(opening)
    expect(texts.indexOf(opening)).toBeLessThan(texts.indexOf('Invented para-wise reply.'))
  })
})

describe('the counter affidavit stays as it prints', () => {
  it('prints the same document byte for byte', () => {
    const hash = createHash('sha256').update(JSON.stringify(build(counterAffidavit(), 'counter_affidavit'))).digest('hex')
    expect(hash).toBe('591773059f30adfe217702504cd9511dd8689d31776a852caeadac3b4010cd0a')
  })
})
