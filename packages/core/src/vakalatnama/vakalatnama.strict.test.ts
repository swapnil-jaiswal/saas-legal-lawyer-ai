// Counsel for and the age box are read only when the whole text is understood. Invented parties only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import type { MatterBodyV1, Party } from '../matter'
import { isAgeUnknown, readVakalatnamaFields, unguardedMinors, vakalatnamaGaps } from './fields'

const party = (id: string, role: Party['role'], order: number, name: string, age?: string): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...(age === undefined ? {} : { age }) })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
const R1 = party('r1', 'respondent', 1, 'Invented Board')
const R2 = party('r2', 'respondent', 2, 'Invented Trust')
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties: [P1, P2, R1, R2], ...over })

describe('counsel for is read only as a whole phrase', () => {
  const ticked = (counselFor: string): readonly string[] =>
    readVakalatnamaFields(matter({ caseDetails: { counselFor } })).clients
  it('ticks the named side for a plain phrase, with or without a prefix and a number list', () => {
    const cases: readonly (readonly [string, readonly string[]])[] = [
      ['Respondent', ['r1', 'r2']],
      ['Counsel for the Respondent', ['r1', 'r2']],
      ['Advocate for the Respondent', ['r1', 'r2']],
      ['Advocate for Respondent No. 2', ['r2']],
      ['Counsel for the Petitioner', ['p1', 'p2']],
      ['Appellant', ['p1', 'p2']],
      ['Counsel for the Opposite Party', ['r1', 'r2']],
      ['प्रतिवादी', ['r1', 'r2']],
      ['Counsel for the applicant', ['p1', 'p2']],
      ['Respondent Nos. 1 and 2', ['r1', 'r2']],
      ['Respondent No. 1', ['r1']],
      ['Petitioner No. 2', ['p2']],
      ['Respondent Nos. 1 to 2', ['r1', 'r2']],
      ['Respondent No.1 and Respondent No.2', ['r1', 'r2']],
    ]
    for (const [words, want] of cases) expect(ticked(words), words).toEqual(want)
  })
  it('ticks nobody when anything is left over, two sides, a negation, an exception, an ordinal or an unknown number', () => {
    const cases: readonly string[] = [
      'Counsel for the 2nd respondent',
      'Respondent Nos. 1 to 3 except 2',
      'Counsel for Respondents except No. 2',
      'all respondents other than Respondent No. 1',
      'Counsel opposing the petitioner',
      'Petitioner against respondent No. 1',
      'Appellant (defendant below)',
      'I do not act for the petitioner; I act for the respondent.',
      'Petitioner No. 1 and Respondent No. 2',
      'Respondent No. 5',
      'Respondent No. 2a',
      'Petitioner No. one',
      'Respondent No. 0',
      'Not for the respondent',
      'Respondent No. 1st',
    ]
    for (const words of cases) {
      const m = matter({ caseDetails: { counselFor: words } })
      expect(ticked(words), words).toEqual([])
      expect(vakalatnamaGaps(m, readVakalatnamaFields(m)), words).toContain('clients')
    }
  })
})

describe('the age box is read only as a whole number of years', () => {
  const withAge = (age: string): MatterBodyV1 => matter({ parties: [P1, P2, R1, R2, party('p3', 'petitioner', 3, 'Invented Minor', age)] })
  const gaps = (age: string): readonly string[] => {
    const m = withAge(age)
    return vakalatnamaGaps(m, { ...readVakalatnamaFields(m), clients: ['p3'] })
  }
  const unguarded = (age: string): boolean => unguardedMinors(withAge(age), { ...readVakalatnamaFields(withAge(age)), clients: ['p3'] }).length === 1

  it('reads under 18 for a plain number with optional Aged, about and a year word', () => {
    for (const age of ['16', '16 years', '16 year', '16 yrs', '16 वर्ष', 'Aged 16', 'about 16', '१६']) {
      expect(gaps(age), age).toContain('guardian')
      expect(gaps(age), age).not.toContain('age_unknown')
      expect(isAgeUnknown({ ...P1, age }), age).toBe(false)
      expect(unguarded(age), age).toBe(true)
    }
  })
  it('reads an adult for a plain number of 18 or more', () => {
    for (const age of ['18', '18 years', '45 वर्ष', 'Aged 30']) {
      expect(gaps(age), age).not.toContain('guardian')
      expect(gaps(age), age).not.toContain('age_unknown')
      expect(unguarded(age), age).toBe(false)
    }
  })
  it('never calls an unknown text adult or minor, and asks one age gap', () => {
    const unknown = ['She turns 18 next month', '17 yrs approx', '16+', 'minor (15)', '१७ वर्ष लगभग', '17 (minor)',
      '16.5', '16-17 years', '17-6', '6 mo', '5th standard pass, 40', 'Aged 45 on 1.1.2020', '15 years, S/o Ram',
      '16/17 years', '17 1/2 years']
    for (const age of unknown) {
      expect(gaps(age), age).toContain('age_unknown')
      expect(gaps(age), age).not.toContain('guardian')
      expect(isAgeUnknown({ ...P1, age }), age).toBe(true)
      expect(unguarded(age), age).toBe(false)
    }
  })
})
