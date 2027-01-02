// K7 verdict (1.62.0): input and output table for the per-function verdict. Invented data only; citations marked
// '(invented)'. One named test per row of the approved table.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { K4Count, K4Result, K5SelfTest, K5Verdict, K7Rule, KindCount, KeyKind, Side } from './keyTypes'
import { verdict } from './verdict'

const ROOT = join(__dirname, '..', '..', '..', '..')

const kindCount = (patch: Partial<KindCount> = {}): KindCount => ({
  wrong: 0,
  invented: 0,
  missing: 0,
  notCheckable: 0,
  ...patch,
})

interface CountPatch {
  fact?: Partial<KindCount>
  date?: Partial<KindCount>
  amount?: Partial<KindCount>
  name?: Partial<KindCount>
  openDatesFilled?: number
  citationsNotSupplied?: number
  droppedParagraphs?: number
  brokenFormat?: number
  cutOff?: boolean
  length?: number
}

const count = (patch: CountPatch = {}): K4Count => ({
  byKind: {
    fact: kindCount(patch.fact),
    date: kindCount(patch.date),
    amount: kindCount(patch.amount),
    name: kindCount(patch.name),
  } as Record<KeyKind, KindCount>,
  openDatesFilled: patch.openDatesFilled ?? 0,
  citationsNotSupplied: patch.citationsNotSupplied ?? 0,
  droppedParagraphs: patch.droppedParagraphs ?? 0,
  brokenFormat: patch.brokenFormat ?? 0,
  cutOff: patch.cutOff ?? false,
  length: patch.length ?? 100,
})

const k4 = (
  caseId: string,
  side: Side,
  draftNo: 1 | 2,
  before: K4Count = count(),
  after: K4Count = count(),
): K4Result => ({ caseId, side, draftNo, before, after })

const kv = (caseId: string, questionId: string, winner: Side | 'same'): K5Verdict => ({
  caseId,
  questionId,
  winner,
})

const selfTest = (patch: Partial<K5SelfTest> = {}): K5SelfTest => ({
  planted: 8,
  caught: 8,
  chancePairs: 4,
  chanceRate: 0.25,
  passed: true,
  ...patch,
})

const rule = (
  decidingQuestion: Record<string, string>,
  patch: Partial<K7Rule> = {},
): K7Rule => ({
  savedAt: '2020-01-01T00:00:00.000Z',
  minWonMinusLost: 4,
  decidingQuestion,
  ...patch,
})

const EN = ['c1', 'c2', 'c3', 'c4']
const HI = ['h1-hi', 'h2-hi', 'h3-hi', 'h4-hi']

const votesFor = (caseIds: string[], questionId: string, winners: Array<Side | 'same'>): K5Verdict[] =>
  caseIds.map((caseId, i) => kv(caseId, questionId, winners[i] ?? 'same'))

const evenK4 = (caseIds: string[], errors = 0): K4Result[] => [
  ...caseIds.flatMap((caseId) => [1, 2].map((draftNo) => k4(caseId, 'old side', draftNo as 1 | 2, count(), count({ fact: { wrong: errors } })))),
  ...caseIds.flatMap((caseId) => [1, 2].map((draftNo) => k4(caseId, 'new side', draftNo as 1 | 2, count(), count({ fact: { wrong: errors } })))),
]

describe('K7 verdict table', () => {
  it('row 1: a rule saved before the run is accepted and a rule saved later throws', () => {
    const k5 = votesFor(EN, 'grounds-main', ['new side', 'new side', 'new side', 'new side'])
    const past = verdict(rule({ Grounds: 'grounds-main' }), [], k5, selfTest())
    expect(past.map((r) => r.fn)).toEqual(['Grounds'])
    expect(() => verdict(
      rule({ Grounds: 'grounds-main' }, { savedAt: '2999-01-01T00:00:00.000Z' }),
      [],
      k5,
      selfTest(),
    )).toThrow()
  })

  it('the needed lead is 4 of 6 or above chance, whatever minWonMinusLost says', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const fiveOne = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const better = verdict(
      rule({ Grounds: 'grounds-main' }, { minWonMinusLost: 5 }),
      [],
      fiveOne,
      selfTest({ planted: 8, caught: 8, chancePairs: 4, chanceRate: 0.25, passed: true }),
    )[0]!
    expect(better.wonMinusLost).toBe(4)
    expect(better.outcome).toBe('clearly better')

    const fourOld = votesFor(['c1', 'c2', 'c3', 'c4'], 'grounds-main', ['old side', 'old side', 'old side', 'old side'])
    const worse = verdict(
      rule({ Grounds: 'grounds-main' }, { minWonMinusLost: 5 }),
      [],
      fourOld,
      selfTest({ planted: 8, caught: 8, chancePairs: 4, chanceRate: 0.25, passed: true }),
    )[0]!
    expect(worse.wonMinusLost).toBe(-4)
    expect(worse.outcome).toBe('worse')
  })

  it('the result keeps the rule decidingQuestion key order, with the sections group in its place', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const results = verdict(rule({
      sections: 'sections-main',
      Grounds: 'grounds-main',
      Facts: 'facts-main',
      Prayer: 'prayer-main',
    }), [], k5, selfTest())
    expect(results.map((r) => r.fn)).toEqual(['sections', 'Grounds', 'Facts', 'Prayer'])
  })

  it('row 2: counts by cases, sums both drafts for K4 errors and makes a case majority with a tie as same', () => {
    const k5: K5Verdict[] = [
      // c1: two drafts, both new side -> new side
      kv('c1', 'grounds-main', 'new side'),
      kv('c1', 'grounds-main', 'new side'),
      // c2: one new, one old -> tie -> same
      kv('c2', 'grounds-main', 'new side'),
      kv('c2', 'grounds-main', 'old side'),
      // c3: two old, one new -> old side
      kv('c3', 'grounds-main', 'old side'),
      kv('c3', 'grounds-main', 'old side'),
      kv('c3', 'grounds-main', 'new side'),
    ]
    const k4Rows: K4Result[] = [
      k4('c1', 'new side', 1, count(), count({ fact: { wrong: 4 } })),
      k4('c1', 'new side', 2, count(), count()),
      k4('c1', 'old side', 1, count(), count({ fact: { wrong: 2 } })),
      k4('c1', 'old side', 2, count(), count({ fact: { wrong: 2 } })),
      k4('c2', 'new side', 1, count(), count()),
      k4('c2', 'new side', 2, count(), count()),
      k4('c2', 'old side', 1, count(), count()),
      k4('c2', 'old side', 2, count(), count()),
      k4('c3', 'new side', 1, count(), count()),
      k4('c3', 'new side', 2, count(), count()),
      k4('c3', 'old side', 1, count(), count()),
      k4('c3', 'old side', 2, count(), count()),
    ]
    const result = verdict(rule({ Grounds: 'grounds-main' }), k4Rows, k5, selfTest())[0]!
    expect(result.wonMinusLost).toBe(0)
    expect(result.outcome).toBe('no clear difference')

    // Both drafts summed: draft 1 is worse for the new side, draft 2 is worse for the old side; summed the new
    // side has fewer errors (4 against 5) so it passes the K4 requirement.
    const cases6 = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5b = votesFor(cases6, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const k4b: K4Result[] = cases6.flatMap((caseId) => {
      const rows = [
        k4(caseId, 'new side', 1, count(), count({ fact: { wrong: 4 } })),
        k4(caseId, 'new side', 2, count(), count()),
        k4(caseId, 'old side', 1, count(), count({ fact: { wrong: 3 } })),
        k4(caseId, 'old side', 2, count(), count({ fact: { wrong: 2 } })),
      ]
      return rows
    })
    const sumPasses = verdict(rule({ Grounds: 'grounds-main' }), k4b, k5b, selfTest())[0]!
    expect(sumPasses.wonMinusLost).toBe(4)
    expect(sumPasses.outcome).toBe('clearly better')
    const k4c = k4b.map((row) => row.side === 'old side' && row.draftNo === 2
      ? { ...row, after: count({ fact: { wrong: 1 } }) }
      : row)
    const sumEqual = verdict(rule({ Grounds: 'grounds-main' }), k4c, k5b, selfTest())[0]!
    expect(sumEqual.outcome).toBe('no clear difference')
  })

  it('a function whose deciding question has no cases takes no K4 rows for its vetoes or lengthShown', () => {
    const k4Rows: K4Result[] = [
      k4('c1', 'new side', 1, count(), count({ fact: { wrong: 2 } })),
      k4('c1', 'new side', 2, count(), count({ fact: { wrong: 2 } })),
      k4('c1', 'old side', 1, count(), count()),
      k4('c1', 'old side', 2, count(), count()),
    ]
    const result = verdict(rule({ Grounds: 'grounds-main' }), k4Rows, [], selfTest())[0]!
    expect(result.wonMinusLost).toBe(0)
    expect(result.outcome).toBe('no clear difference')
    expect(result.vetoes).toEqual([])
    expect(result.lengthShown).toBeUndefined()
  })

  it('clearly better needs K4 rows on both sides for the decided cases with fewer new-side errors', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const oldOnly: K4Result[] = cases.flatMap((caseId) => [
      k4(caseId, 'old side', 1, count(), count({ fact: { wrong: 5 } })),
      k4(caseId, 'old side', 2, count(), count({ fact: { wrong: 5 } })),
    ])
    const missingNew = verdict(rule({ Grounds: 'grounds-main' }), oldOnly, k5, selfTest())[0]!
    expect(missingNew.outcome).toBe('no clear difference')

    const unrelated: K4Result[] = [
      k4('cx', 'new side', 1, count(), count({ fact: { wrong: 1 } })),
    ]
    const noDecidedRows = verdict(rule({ Grounds: 'grounds-main' }), unrelated, k5, selfTest())[0]!
    expect(noDecidedRows.outcome).toBe('no clear difference')
  })

  it('row 3: won minus lost at least 4 of 6 and above chance is clearly better', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const result = verdict(rule({ Grounds: 'grounds-main' }), [], k5, selfTest({ chanceRate: 0.25 }))[0]!
    expect(result.wonMinusLost).toBe(4)
    expect(result.outcome).toBe('clearly better')
    expect(result.en).toBe('clearly better')
    expect(result.hi).toBe('no clear difference')
  })

  it('row 4: won minus lost 3, or not above the chance level, is no clear difference', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k53 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'old side', 'same'])
    const three = verdict(rule({ Grounds: 'grounds-main' }), [], k53, selfTest())[0]!
    expect(three.wonMinusLost).toBe(3)
    expect(three.outcome).toBe('no clear difference')
    const k5four = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const notAbove = verdict(rule({ Grounds: 'grounds-main' }), [], k5four, selfTest({ chanceRate: 0.75 }))[0]!
    expect(notAbove.wonMinusLost).toBe(4)
    expect(notAbove.outcome).toBe('no clear difference')
  })

  it('row 5: lost minus won at least 4 is worse', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['old side', 'old side', 'old side', 'old side', 'old side', 'new side'])
    const result = verdict(rule({ Grounds: 'grounds-main' }), [], k5, selfTest())[0]!
    expect(result.wonMinusLost).toBe(-4)
    expect(result.outcome).toBe('worse')
  })

  it('row 6: English and Hindi are shown separately; Hindi worse while English better is not clearly better', () => {
    const cases = [...EN, ...HI]
    const k5 = votesFor(cases, 'grounds-main', [
      'new side', 'new side', 'new side', 'new side',
      'old side', 'old side', 'old side', 'old side',
    ])
    const result = verdict(rule({ Grounds: 'grounds-main' }), [], k5, selfTest())[0]!
    expect(result.en).toBe('clearly better')
    expect(result.hi).toBe('worse')
    expect(result.outcome).toBe('no clear difference')
  })

  it('row 7: one deciding question per function; another question worse only blocks to no clear difference', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const deciding = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const extra = votesFor(cases, 'grounds-extra', ['old side', 'old side', 'old side', 'old side', 'new side', 'new side'])
    const result = verdict(rule({ Grounds: 'grounds-main' }), [], [...deciding, ...extra], selfTest())[0]!
    expect(result.wonMinusLost).toBe(4)
    expect(result.outcome).toBe('no clear difference')
    // The other question never turns the verdict into worse on its own.
    const decidingWorse = votesFor(cases, 'grounds-main', ['old side', 'old side', 'old side', 'old side', 'old side', 'new side'])
    const worse = verdict(rule({ Grounds: 'grounds-main' }), [], [...decidingWorse, ...extra], selfTest())[0]!
    expect(worse.outcome).toBe('worse')
  })

  it('row 8: a function with keys must also have fewer K4 errors after to be clearly better', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const sameErrors = evenK4(cases, 1)
    const notFewer = verdict(rule({ Grounds: 'grounds-main' }), sameErrors, k5, selfTest())[0]!
    expect(notFewer.outcome).toBe('no clear difference')
    const fewerWithBigBefore: K4Result[] = cases.flatMap((caseId) => [
      k4(caseId, 'new side', 1, count({ fact: { wrong: 9 } }), count()),
      k4(caseId, 'new side', 2, count({ fact: { wrong: 9 } }), count()),
      k4(caseId, 'old side', 1, count(), count({ fact: { wrong: 0 } })),
      k4(caseId, 'old side', 2, count(), count({ fact: { wrong: 1 } })),
    ])
    const fewer = verdict(rule({ Grounds: 'grounds-main' }), fewerWithBigBefore, k5, selfTest())[0]!
    expect(fewer.outcome).toBe('clearly better')
  })

  it('row 9: a wrong fact or citation left after grounding and confirmed by both drafts lists a veto and caps at no clear difference', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const k4Rows: K4Result[] = cases.flatMap((caseId) => [
      k4(caseId, 'new side', 1, count(), count({ fact: { wrong: 4 }, citationsNotSupplied: caseId === 'c2' ? 1 : 0 })),
      k4(caseId, 'new side', 2, count(), count({ fact: { wrong: 4 }, citationsNotSupplied: caseId === 'c2' ? 1 : 0 })),
      k4(caseId, 'old side', 1, count(), count({ fact: { wrong: 9 } })),
      k4(caseId, 'old side', 2, count(), count({ fact: { wrong: 9 } })),
    ])
    const result = verdict(rule({ Grounds: 'grounds-main' }), k4Rows, k5, selfTest())[0]!
    expect(result.outcome).toBe('no clear difference')
    expect(result.vetoes).toContain('wrong fact left after grounding: c1')
    expect(result.vetoes).toContain('citation not supplied left after grounding: c2')

    // One draft alone is not confirmed by a second reading.
    const oneDraft: K4Result[] = cases.flatMap((caseId) => [
      k4(caseId, 'new side', 1, count(), count({ fact: { wrong: 4 } })),
      k4(caseId, 'new side', 2, count(), count()),
      k4(caseId, 'old side', 1, count(), count({ fact: { wrong: 9 } })),
      k4(caseId, 'old side', 2, count(), count({ fact: { wrong: 9 } })),
    ])
    const noVeto = verdict(rule({ Grounds: 'grounds-main' }), oneDraft, k5, selfTest())[0]!
    expect(noVeto.vetoes).toEqual([])
    expect(noVeto.outcome).toBe('clearly better')
  })

  it('row 10: a self-test that did not pass gives every outcome no clear difference with a reason', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'new side'])
    const results = verdict(rule({ Grounds: 'grounds-main', Facts: 'facts-main' }), [], [
      ...k5,
      ...votesFor(cases, 'facts-main', ['old side', 'old side', 'old side', 'old side', 'old side', 'old side']),
    ], selfTest({ passed: false }))
    for (const result of results) {
      expect(result.outcome).toBe('no clear difference')
      expect(result.en).toBe('no clear difference')
      expect(result.hi).toBe('no clear difference')
      expect(result.vetoes).toContain('self-test not passed')
    }
  })

  it('row 11: the sections group moves only if Grounds is clearly better and Facts and Prayer are not worse', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const fiveOne: Side[] = ['new side', 'new side', 'new side', 'new side', 'new side', 'old side']
    const fourTwo: Side[] = ['new side', 'new side', 'new side', 'new side', 'old side', 'old side']
    const threeThree: Side[] = ['new side', 'new side', 'new side', 'old side', 'old side', 'old side']
    const rule11 = rule({
      Grounds: 'grounds-main',
      Facts: 'facts-main',
      Prayer: 'prayer-main',
      sections: 'sections-main',
    })
    const good = verdict(rule11, [], [
      ...votesFor(cases, 'grounds-main', fiveOne),
      ...votesFor(cases, 'facts-main', fourTwo),
      ...votesFor(cases, 'prayer-main', threeThree),
    ], selfTest())
    const groupGood = good.find((r) => r.fn === 'sections')
    expect(groupGood?.outcome).toBe('clearly better')

    const factsWorse = verdict(rule11, [], [
      ...votesFor(cases, 'grounds-main', fiveOne),
      ...votesFor(cases, 'facts-main', ['old side', 'old side', 'old side', 'old side', 'old side', 'new side']),
      ...votesFor(cases, 'prayer-main', threeThree),
    ], selfTest())
    const groupBlocked = factsWorse.find((r) => r.fn === 'sections')
    expect(groupBlocked?.outcome).toBe('no clear difference')
  })

  it('row 12: lengthShown is shown and changing it changes no outcome', () => {
    const cases = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
    const k5 = votesFor(cases, 'grounds-main', ['new side', 'new side', 'new side', 'new side', 'new side', 'old side'])
    const withLength = (length: number): K4Result[] => [
      ...cases.flatMap((caseId) => [1, 2].map((draftNo) => k4(
        caseId, 'old side', draftNo as 1 | 2, count({ length: 7 }), count({ length, fact: { wrong: 1 } }),
      ))),
      ...cases.flatMap((caseId) => [1, 2].map((draftNo) => k4(
        caseId, 'new side', draftNo as 1 | 2, count({ length: 7 }), count({ length }),
      ))),
    ]
    const short = verdict(rule({ Grounds: 'grounds-main' }), withLength(100), k5, selfTest())[0]!
    const long = verdict(rule({ Grounds: 'grounds-main' }), withLength(250), k5, selfTest())[0]!
    expect(short.lengthShown).toBe(24 * 100)
    expect(long.lengthShown).toBe(24 * 250)
    expect(short.outcome).toBe('clearly better')
    expect(long.outcome).toBe(short.outcome)
  })

  it('row 13: web app and relay import nothing from modelCompare and the package index does not export it', () => {
    const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      if (name === 'node_modules' || name === 'dist') return []
      const path = join(dir, name)
      return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|tsx)$/.test(name) ? [path] : []
    })
    const places = ['apps/web/src', 'apps/relay/src', 'packages/core/src'].map((p) => join(ROOT, p))
    // The one exception, as in apps/relay/src/compare/notImported.test.ts: only the laptop comparison folder
    // apps/relay/src/compare may use modelCompare; every other file stays as strict as before.
    const relayCompare = join('apps', 'relay', 'src', 'compare')
    const outside = places.flatMap(filesUnder)
      .filter((file) => !file.includes(join('src', 'modelCompare')) && !file.includes(relayCompare))
    const importing = outside.filter((file) => /modelCompare/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(ROOT, file))
    expect(importing).toEqual([])
    const pkg = readFileSync(join(ROOT, 'packages', 'core', 'package.json'), 'utf8')
    expect(pkg).not.toMatch(/modelCompare/)
  })
})