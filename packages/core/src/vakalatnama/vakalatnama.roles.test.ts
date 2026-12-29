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
const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
const R1 = party('r1', 'respondent', 1, 'State of Invented Pradesh')
const R2 = party('r2', 'respondent', 2, 'Invented Board')
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {},
  document: Parameters<typeof buildVakalatnama>[0]['document'] = 'petition', hindiLines?: boolean) =>
  buildVakalatnama({ matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}`, ...(hindiLines === undefined ? {} : { hindiLines }) },
  { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const causeOf = (doc: ReturnType<typeof build>): string => (doc.sections[0]?.blocks ?? []).map(textOf).join('\n')
const openingOf = (doc: ReturnType<typeof build>): string => lines(doc).find((line) => line.startsWith('I, ')
  || line.startsWith('We, ') || line.startsWith('मैं, ') || line.startsWith('मेरे, ') || line.startsWith('हम, ')) ?? ''

describe('one role word throughout the vakalatnama', () => {
  it('names an English general application with Applicant and Opposite party in cause title and sentence', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'misc_application', applicationSides: 'applicant',
      parties: [P1, P2, R1, R2] }
    const doc = build(m, { clients: ['r1', 'r2'] }, 'misc_application')
    expect(causeOf(doc)).toContain('Opposite party')
    expect(openingOf(doc)).toContain('the opposite parties in the above case')
    expect(openingOf(doc)).not.toContain('the respondents')
  })

  it('names an English replication Petitioner and Respondent in cause title and sentence', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'replication', parties: [P1, P2, R1, R2] }
    const doc = build(m, { clients: ['p1'] }, 'replication')
    expect(causeOf(doc)).toContain('Petitioner')
    expect(causeOf(doc)).toContain('Respondent')
    expect(openingOf(doc)).toContain('the petitioner in the above case')
    expect(openingOf(doc)).not.toContain('the plaintiff')
  })

  it('names a Hindi replication with the draft’s own Plaintiff and Defendant labels, never याचिकाकर्ता', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'replication', draftLanguage: 'hi', parties: [P1, R1] }
    const doc = build(m, { clients: ['p1'] }, 'replication')
    // decision (point 7): the draft's own cause title prints Plaintiff and Defendant in a Hindi replication.
    expect(causeOf(doc)).toContain('Plaintiff')
    expect(causeOf(doc)).toContain('Defendant')
    expect(causeOf(doc)).not.toContain('याचिकाकर्ता')
    expect(openingOf(doc)).toContain('Plaintiff')
    expect(openingOf(doc)).not.toContain('याचिकाकर्ता')
    expect(causeOf(doc)).not.toMatch(/Petitioner|Respondent|Applicant|Opposite party/)
  })

  it('names a Hindi bail application आवेदक and प्रत्यर्थी in cause title and sentence, never याचिकाकर्ता', () => {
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
  it('uses notice wording on a section 138 notice instead of the case wording', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', parties: [P1, R1] }
    const opening = openingOf(build(m, { clients: ['p1'] }, 'notice_ni_138'))
    expect(opening).toContain('in the above notice')
    expect(opening).not.toContain('in the above case')
  })

  it('uses notice wording in Hindi on a notice', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', draftLanguage: 'hi', parties: [P1, R1] }
    const opening = openingOf(build(m, { clients: ['p1'] }, 'notice_ni_138'))
    expect(opening).toContain('उपर्युक्त नोटिस में')
    expect(opening).toContain('इस नोटिस में')
    expect(opening).not.toContain('उपर्युक्त मामले में')
  })

  it('names the notice sides Sender and Addressee in Hindi with the switch on, not Petitioner and Respondent', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', draftLanguage: 'hi', parties: [P1, P2, R1] }
    const doc = build(m, { clients: ['p1', 'p2', 'r1'] }, 'notice_ni_138', true)
    expect(causeOf(doc)).toContain('प्रेषक')
    expect(causeOf(doc)).toContain('प्रेषिती')
    expect(causeOf(doc)).not.toMatch(/याचिकाकर्ता|प्रत्यर्थी|प्रतिवादी/)
    expect(openingOf(doc)).toContain('उपर्युक्त नोटिस में प्रेषकगण और प्रेषिती')
    expect(openingOf(doc)).not.toMatch(/याचिकाकर्ता|प्रत्यर्थी|प्रतिवादी/)
  })
  it('appoints a single client in Hindi without a slash form, in the passive pattern of the sworn lines', () => {
    const notice: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', draftLanguage: 'hi', parties: [P1, R1] }
    const noticeOpening = openingOf(build(notice, { clients: ['p1'] }, 'notice_ni_138', true))
    expect(noticeOpening).toContain('नियुक्त किया जाता है')
    expect(noticeOpening).toContain('अधिकार दिया जाता है')
    expect(noticeOpening).not.toMatch(/करता|करती|देता|देती/)
    const petition: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'petition', draftLanguage: 'hi', parties: [P1, R1] }
    const petitionOpening = openingOf(build(petition, { clients: ['p1'] }, 'petition', true))
    expect(petitionOpening).toContain('नियुक्त किया जाता है')
    expect(petitionOpening).toContain('अधिकार दिया जाता है')
    expect(petitionOpening).not.toMatch(/करता|करती|देता|देती/)
  })
})

describe('numbers read from the cause title whole', () => {
  const proforma = party('pr1', 'proforma_respondent', 3, 'Invented Board')
  const ticked = (counselFor: string): readonly string[] =>
    readVakalatnamaFields({ ...emptyMatter(), parties: [P1, P2, R1, R2, proforma],
      caseDetails: { counselFor } }).clients
  it('counts a proforma respondent in the respondent numbering', () => {
    expect(ticked('Respondent No. 3')).toEqual(['pr1'])
  })
  it('reads ranges and whole lists, also with the side word repeated or in Hindi', () => {
    expect(ticked('Respondent Nos. 1 to 3')).toEqual(['r1', 'r2', 'pr1'])
    expect(ticked('Respondent Nos. 1, 2, and 3')).toEqual(['r1', 'r2', 'pr1'])
    expect(ticked('Respondent No.1 and Respondent No.2')).toEqual(['r1', 'r2'])
    expect(ticked('Respondent 1 व 2')).toEqual(['r1', 'r2'])
    expect(ticked('Respondent 1 से 3')).toEqual(['r1', 'r2', 'pr1'])
  })
  it('ticks the whole side when a number cannot be read', () => {
    expect(ticked('Respondent No. 0')).toEqual(['r1', 'r2', 'pr1'])
    expect(ticked('Petitioner No. one')).toEqual(['p1', 'p2'])
  })
  it('ticks the whole side when a number is followed by letters', () => {
    for (const words of ['Respondent No. 2a', 'Respondent No. 1st', 'Respondent No. 12th']) {
      expect(ticked(words), words).toEqual(['r1', 'r2', 'pr1'])
    }
  })
  it('stops the list at the other side’s word', () => {
    const p3 = party('p3', 'petitioner', 3, 'Invented Kiran')
    const tick = (counselFor: string): readonly string[] =>
      readVakalatnamaFields({ ...emptyMatter(), parties: [P1, P2, p3, R1, R2, proforma],
        caseDetails: { counselFor } }).clients
    expect(tick('Petitioner No. 1 and Respondent No. 2')).toEqual(['p1'])
    expect(tick('Petitioners No. 1 and 2 and Respondent No. 3')).toEqual(['p1', 'p2'])
    expect(tick('याचिकाकर्ता सं. 1 एवं प्रतिवादी सं. 2')).toEqual(['p1'])
    expect(tick('Respondent No. 1 and Petitioner No. 2')).toEqual(['r1'])
  })
})
