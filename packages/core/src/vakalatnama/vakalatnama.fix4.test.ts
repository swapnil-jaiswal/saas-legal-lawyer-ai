import { describe, expect, it, vi } from 'vitest'
import { emptyMatter } from '../matterOps'
import { BLANK_DETAIL, buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { DocumentId, MatterBodyV1, Party } from '../matter'
import type { VakalatnamaFields } from './contract'
import { isMinor, readVakalatnamaFields, vakalatnamaGaps } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 2, 'Invented Vaidehi')
const P2 = party('p2', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'Invented Board of Clerks')
const NEW = party('n1', 'other_person', 5, 'Invented Trust')
const MINOR = party('p3', 'petitioner', 3, 'Invented Minor', { age: '16' })
const CASE = { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Writ 12 of 2026', advocateName: 'Invented Advocate Mira',
  advocateEnrolment: 'UP 0000/2020', place: 'Lucknow' }
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties: [P1, P2, R1],
  caseDetails: CASE, ...over })
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}, document: DocumentId = 'petition') =>
  buildVakalatnama({ matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
// The cause title of the paper, the first section, which is built by the same part as the draft's own cause title.
const titleOf = (doc: ReturnType<typeof build>): string[] => (doc.sections[0]?.blocks ?? []).map(textOf)
const opening = (doc: ReturnType<typeof build>): string => lines(doc).find((line) => line.startsWith('I, ')
  || line.startsWith('We, ')) ?? ''

describe('the cause title of the vakalatnama is the draft\'s own', () => {
  it('heads a first appeal with the appeal side pair and names the same side in the opening sentence', () => {
    const doc = build(matter({ docTypeId: 'first_appeal' }), { clients: ['p1', 'p2'] }, 'first_appeal')
    expect(titleOf(doc).join('\n')).toContain('Appellant')
    expect(titleOf(doc).join('\n')).not.toContain('Petitioner')
    expect(opening(doc)).toContain('the appellants')
  })
  it('names the appellants in a Hindi sentence without the cause title\'s leading ellipsis', () => {
    const doc = build(matter({ docTypeId: 'first_appeal', draftLanguage: 'hi' }), { clients: ['p1', 'p2'] }, 'first_appeal')
    const sentence = lines(doc).find((line) => line.startsWith('हम, ')) ?? ''
    expect(sentence).toContain('अपीलार्थीगण')
    expect(sentence).not.toContain('\u2026')
  })
  it('prints the court and suit number typed for an injunction application and names the same side in the sentence', () => {
    const m = matter({ docTypeId: 'injunction_application', paperLayout: 2, docAnswers: { court: 'Invented District Court',
      suit_number: 'Invented Suit 7 of 2026' } })
    const doc = build(m, { clients: ['p1', 'p2'] }, 'injunction_application')
    // A typed court line that already names a court (holds the word COURT) is printed as typed in a new draft
    // (suitCourtHeading, 21916c72).
    expect(titleOf(doc)).toContain('Invented District Court')
    expect(titleOf(doc)).toContain('Invented Suit 7 of 2026')
    expect(titleOf(doc).join('\n')).toContain('Plaintiff')
    expect(opening(doc)).toContain('the plaintiffs')
  })
})

describe('a minor needs a guardian or next friend to sign', () => {
  const withMinor = (age: string | undefined): MatterBodyV1 => matter({ parties: [P1, P2, R1,
    age === undefined ? { ...MINOR, age: undefined } : { ...MINOR, age }] })

  it('gives the guardian gap for a ticked minor with no signatory typed for them', () => {
    const m = withMinor('16')
    expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p3'] })).toContain('guardian')
  })
  it('prints the minor through a blank on the signing line when no signatory is typed', () => {
    const doc = build(withMinor('16'), { clients: ['p3'] })
    expect(lines(doc)).toContain(`Invented Minor, through ${BLANK_DETAIL}`)
    expect(lines(doc)).not.toContain('Invented Minor')
  })
  it('drops the gap and prints the signatory on the minor\'s line once a signatory is typed for them', () => {
    const m = withMinor('16')
    const fields = { clients: ['p3'], signatory: 'Om Velkar, Director', signatoryFor: 'p3' }
    expect(vakalatnamaGaps(m, { ...readVakalatnamaFields(m), ...fields })).not.toContain('guardian')
    expect(lines(build(m, fields))).toContain('Invented Minor, through Om Velkar, Director')
  })
  it('reads an age in Devanagari digits and treats an adult or unknown age as no minor', () => {
    const gapFor = (age: string | undefined): string[] => {
      const m = withMinor(age)
      return vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p3'] })
    }
    expect(gapFor('\u0967\u096C')).toContain('guardian')
    expect(gapFor('18')).not.toContain('guardian')
    expect(gapFor(undefined)).not.toContain('guardian')
  })
})

describe('who starts ticked in an other-party application', () => {
  const start = (counselFor: string, answer?: string | boolean): readonly string[] => {
    const m = matter({ docTypeId: 'other_party_application', parties: [P1, P2, R1, NEW],
      caseDetails: { ...CASE, counselFor },
      docAnswers: answer === undefined ? {} : { made_by_new_party: answer } })
    return readVakalatnamaFields(m).clients
  }
  it('starts with the petitioners when made_by_new_party is No, नहीं or false, even for counsel for the applicant', () => {
    expect(start('Counsel for the Applicant', 'No')).toEqual(['p2', 'p1'])
    expect(start('Counsel for the Applicant', 'नहीं')).toEqual(['p2', 'p1'])
    expect(start('Counsel for the Applicant', false)).toEqual(['p2', 'p1'])
  })
  it('starts with the petitioners when the answer is yes but counsel is for the non-applicant', () => {
    expect(start('Counsel for the Non-applicant', true)).toEqual(['p2', 'p1'])
    expect(start('Counsel for the अनावेदक', 'yes')).toEqual(['p2', 'p1'])
  })
  it('starts with the new person on a plain yes, or with no answer and counsel for the applicant', () => {
    expect(start('Counsel for the Applicant', 'Yes')).toEqual(['n1'])
    expect(start('Counsel for the Applicant', true)).toEqual(['n1'])
    expect(start('Counsel for the Applicant')).toEqual(['n1'])
  })
  it('reads yes-no, yes or no and not yes as no answer', () => {
    expect(start('Counsel for the Non-applicant', 'Yes-no')).toEqual(['p2', 'p1'])
    expect(start('Counsel for the Non-applicant', 'yes or no')).toEqual(['p2', 'p1'])
    expect(start('Counsel for the Non-applicant', 'not yes')).toEqual(['p2', 'p1'])
  })
})

describe('the opening sentence with no client ticked', () => {
  it('prints a blank for the side word so the sentence still reads', () => {
    expect(opening(build(matter(), { clients: [] }))).toContain(`I, ${BLANK_DETAIL}, ${BLANK_DETAIL} in the above case`)
  })
})

describe('a minor named in the opening sentence, and short answers', () => {
  const child = (age: string): MatterBodyV1 => matter({ parties: [P1, P2, R1, { ...MINOR, age }] })
  it('never opens with the minor alone when nobody is typed to sign', () => {
    expect(opening(build(child('9'), { clients: ['p3'] }))).toContain(`Invented Minor, through ${BLANK_DETAIL}`)
    expect(opening(build(child('30'), { clients: ['p3'] }))).not.toContain('through')
    expect(opening(build(child('9'), { clients: ['p3'], signatory: 'Invented Om', signatoryFor: 'p3' })))
      .toContain('Invented Minor, through Invented Om')
  })
  it('reads an age in months, weeks or days as a minor\'s', () => {
    for (const age of ['18 months', '20 weeks', '२४ माह', '40 days', '24 महिने', '24-month', '18 mths', '30 wks', '20 हफ्ते']) expect(isMinor({ ...MINOR, age }), age).toBe(true)
    for (const age of ['18', '18 years', '30 वर्ष', '18 years 4 months']) expect(isMinor({ ...MINOR, age }), age).toBe(false)
  })
  it('reads a typed N as no', () => {
    const m = matter({ docTypeId: 'other_party_application', parties: [P1, P2, R1, NEW], docAnswers: { made_by_new_party: 'N' },
      caseDetails: { ...CASE, counselFor: 'Applicant' } })
    expect(readVakalatnamaFields(m).clients).toEqual(['p2', 'p1'])
    // "N.A." answers nothing, so it reads as a blank does.
    const read = (answer: string): readonly string[] => readVakalatnamaFields({ ...m, docAnswers: { made_by_new_party: answer } }).clients
    for (const answer of ['N.A.', 'NA', 'n a', 'N/A']) expect(read(answer), answer).toEqual(read(''))
  })
})


describe('the paper reads a date of birth against its own date', () => {
  it('prints the same paper on any wall-clock day for age 24/12/2008', () => {
    const m = matter({ parties: [P1, P2, R1, { ...MINOR, age: '24/12/2008' }] })
    const fields = { clients: ['p3'] }
    try {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(2026, 11, 23, 10, 0))
      const first = lines(build(m, fields))
      vi.setSystemTime(new Date(2027, 0, 5, 10, 0))
      const second = lines(build(m, fields))
      expect(second).toEqual(first)
      expect(first).toContain(`Invented Minor, through ${BLANK_DETAIL}`)
    } finally {
      vi.useRealTimers()
    }
  })
})
