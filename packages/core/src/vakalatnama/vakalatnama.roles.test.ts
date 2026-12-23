import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1, Party } from '../matter'
import type { VakalatnamaFields } from './contract'
import { readVakalatnamaFields } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'State of Invented Pradesh')
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}, document: Parameters<typeof buildVakalatnama>[0]['document'] = 'petition') =>
  buildVakalatnama({ matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const causeOf = (doc: ReturnType<typeof build>): string => (doc.sections[0]?.blocks ?? []).map(textOf).join('\n')
const openingOf = (doc: ReturnType<typeof build>): string => lines(doc).find((line) => line.startsWith('I, ')
  || line.startsWith('We, ') || line.startsWith('मैं, ') || line.startsWith('हम, ')) ?? ''

describe('one role word throughout the vakalatnama', () => {
  it('names a bail application with the paper’s own words Applicant and Opposite party in cause title and sentence', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'criminal_application', parties: [P1, R1] }
    const doc = build(m, { clients: ['p1'] }, 'criminal_application')
    expect(causeOf(doc)).toContain('Applicant')
    expect(causeOf(doc)).toContain('Opposite party')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent/)
    expect(openingOf(doc)).toContain('the applicant in the above case')
    expect(openingOf(doc)).not.toContain('the petitioner')
  })

  it('names an application with Applicant and Opposite party in cause title and sentence', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'misc_application', parties: [P1, R1] }
    const doc = build(m, { clients: ['r1'] }, 'misc_application')
    expect(causeOf(doc)).toContain('Applicant')
    expect(causeOf(doc)).toContain('Opposite party')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent/)
    expect(openingOf(doc)).toContain('the opposite party in the above case')
  })

  it('names an English replication Plaintiff and Defendant in cause title and sentence', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'replication', parties: [P1, R1] }
    const doc = build(m, { clients: ['p1'] }, 'replication')
    expect(causeOf(doc)).toContain('Plaintiff')
    expect(causeOf(doc)).toContain('Defendant')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent/)
    expect(openingOf(doc)).toContain('the plaintiff in the above case')
  })

  it('names a Hindi suit वादी and प्रतिवादी in cause title and sentence, never याचिकाकर्ता', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'replication', draftLanguage: 'hi', parties: [P1, R1] }
    const doc = build(m, { clients: ['p1'] }, 'replication')
    expect(causeOf(doc)).toContain('वादी')
    expect(causeOf(doc)).not.toContain('याचिकाकर्ता')
    expect(openingOf(doc)).toContain('वादी')
    expect(openingOf(doc)).not.toContain('याचिकाकर्ता')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent|Plaintiff|Defendant|Applicant|Opposite party/)
  })

  it('names a Hindi bail application आवेदक and the other side in Hindi, never the petitioner word', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'criminal_application', draftLanguage: 'hi', parties: [P1, R1] }
    const doc = build(m, { clients: ['p1'] }, 'criminal_application')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent|Applicant|Opposite party/)
    expect(causeOf(doc)).toContain('आवेदक')
    expect(causeOf(doc)).not.toContain('याचिकाकर्ता')
    expect(openingOf(doc)).toContain('आवेदक')
    expect(openingOf(doc)).not.toContain('याचिकाकर्ता')
  })
})

describe('counsel for a numbered side', () => {
  const R2 = party('r2', 'respondent', 2, 'Invented Board')
  const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
  const ticked = (counselFor: string): readonly string[] =>
    readVakalatnamaFields({ ...emptyMatter(), parties: [P1, P2, R1, R2], caseDetails: { counselFor } }).clients
  it('ticks only respondent number 2 when counsel is for Respondent No. 2', () => {
    expect(ticked('Respondent No. 2')).toEqual(['r2'])
  })
  it('ticks only the numbered petitioner when counsel is for Petitioner No. 2', () => {
    expect(ticked('Petitioner No. 2')).toEqual(['p2'])
  })
  it('ticks nobody when the number names no party on that side', () => {
    expect(ticked('Respondent No. 4')).toEqual([])
    expect(ticked('Petitioner No. 3')).toEqual([])
  })
  it('still ticks every party of a side named without a number, or with a list of numbers', () => {
    expect(ticked('Respondent')).toEqual(['r1', 'r2'])
    expect(ticked('Opposite Parties No. 1 and 2')).toEqual(['r1', 'r2'])
  })
})

describe('the sentence with no client ticked and on a notice', () => {
  it('prints a blank for the side word when no client is ticked', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [P1, R1] }
    expect(openingOf(build(m, { clients: [] }))).toContain('I, __________, __________ in the above case')
  })

  it('uses notice wording on a section 138 notice instead of the case wording', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', parties: [P1, R1] }
    const opening = openingOf(build(m, { clients: ['p1'] }, 'notice_ni_138'))
    expect(opening).toContain('in the above notice')
    expect(opening).not.toContain('in the above case')
  })
})
