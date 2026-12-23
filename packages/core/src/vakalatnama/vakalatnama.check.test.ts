import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { BuildVakalatnamaFn } from './contract'
import type { MatterBodyV1, Party } from '../matter'
import { readVakalatnamaFields } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
const R1 = party('r1', 'respondent', 1, 'Invented Board')
const R2 = party('r2', 'respondent', 2, 'Invented Trust')
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties: [P1, P2, R1, R2], ...over })
let n = 0
const paper = (m: MatterBodyV1, document: Parameters<BuildVakalatnamaFn>[0]['document'], clients: string[]): string => buildVakalatnama({ matter: m, document,
  template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, usedFallback: false, unconfirmed: [], paperSize: 'A4',
  title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
  values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
  newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), clients }, buildPart)
  .sections[1]!.blocks.map((b) => ('runs' in b ? b.runs.map((r) => r.text).join('') : '')).join('\n')

describe('who starts ticked', () => {
  const ticked = (counselFor: string): readonly string[] => readVakalatnamaFields(matter({ caseDetails: { counselFor } })).clients
  it('is the other side when counsel for names it in other words', () => {
    for (const words of ['Opposite party', 'Opposite Parties No. 1 and 2', 'Defendant', 'प्रत्यर्थी', 'विपक्षी', 'Non-applicant', 'अनावेदक']) {
      expect(ticked(words), words).toEqual(['r1', 'r2'])
    }
  })
  it('follows the side named first', () => {
    for (const words of ['Appellant (defendant below)', 'Petitioner against respondent No. 1', 'Appellant']) {
      expect(ticked(words), words).toEqual(['p1', 'p2'])
    }
  })
  it('is the respondents for an application to vacate the interim order', () => {
    expect(readVakalatnamaFields(matter({ docTypeId: 'interim_order_application' })).clients).toEqual(['r1', 'r2'])
    expect(readVakalatnamaFields(matter({ docTypeId: 'interim_order_application', caseDetails: { counselFor: 'Petitioner' } }))
      .clients).toEqual(['p1', 'p2'])
  })
})

describe('the date', () => {
  it('is kept while its year is still being typed in the date box', () => {
    for (const date of ['0002-12-23', '0020-12-23']) {
      expect(readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.date': date } })).date).toBe(date)
    }
  })
})

describe('the side of several clients', () => {
  it('is plural, in the words of the cause title above it', () => {
    expect(paper(matter(), 'first_appeal', ['p1', 'p2'])).toContain('the appellants in the above case')
    // An application's cause title keeps the petition's words, so the sentence does too.
    expect(paper(matter(), 'misc_application', ['r1', 'r2'])).toContain('the respondents in the above case')
    expect(paper(matter(), 'criminal_application', ['r1', 'r2'])).toContain('the opposite parties in the above case')
    expect(paper(matter(), 'criminal_application', ['p1'])).toContain('the applicant in the above case')
    expect(paper(matter({ draftLanguage: 'hi' }), 'criminal_application', ['p1'])).toContain('Applicant')
    expect(paper(matter(), 'first_appeal', ['p1'])).toContain('the appellant in the above case')
  })
  it('counts and names each side in Hindi when the clients stand on both', () => {
    const hi = matter({ draftLanguage: 'hi' })
    const one = paper(hi, 'petition', ['p1', 'r1'])
    expect(one).not.toContain('गण')
    expect(paper(hi, 'first_appeal', ['p1', 'r1'])).toContain('अपीलार्थी')
  })
})
