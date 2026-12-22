// C6a: flags, choices and the redraft mark.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, dateOf, entryOf, factOf, linkOf, matterOf, paperDate, paperFact, sectionOf, stampOf, versionOf } from './caseFixtures'
import { decideFlag, declineOwnWords, flagsOf, markRestingOn, registerBlocks } from './caseFlags'
import { CASE_STALE_REASON, type CaseVersion } from './caseTypes'

const v1 = versionOf('v1', { content: factOf('Old words.') })
const paper = (text = 'Old words.') => matterOf({ facts: [paperFact('f1', text), paperFact('f2', 'Other.')],
  sections: { facts: sectionOf('facts', 'It rests.', ['f1']), grounds: sectionOf('grounds', 'It does not.', ['f2']) },
  caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e1', v1)] } })
const next = (over: Partial<CaseVersion>) => caseRecordOf({ entries: [entryOf('e1', v1, versionOf('v2', { content: factOf('New words.'), reason: 'corrected', after: ['v1'], ...over }))] })
const only = (record = next({}), matter = paper(), filed = false) => flagsOf(matter, record, filed)[0]!

describe('flagsOf', () => {
  it('is quiet while nothing changed and for a paper taken out', () => {
    expect(flagsOf(paper(), caseRecordOf({ entries: [entryOf('e1', v1)] }), false)).toEqual([])
    expect(flagsOf({ ...paper(), caseRegister: { version: 1, state: 'taken_out', links: [linkOf('f1', 'e1', v1)] } } as never, next({}), false)).toEqual([])
  })
  it.each([[{}, 'corrected', ['use_new', 'keep']], [{ reason: 'later' }, 'later', ['add_new', 'keep']],
    [{ reason: 'varied_by_order' }, 'varied_by_order', ['add_new', 'keep']], [{ reason: 'withdrawn' }, 'withdrawn', ['take_out', 'keep']],
    [{ standing: 'disputed' }, 'standing', ['take_out', 'keep']]] as [Partial<CaseVersion>, string, string[]][])('raises %j', (over, reason, choices) => {
    expect(only(next(over))).toMatchObject({ reason, choices, decided: false, versionId: 'v2' })
  })
  it('offers no choice where the register must be settled first', () => {
    const split = caseRecordOf({ entries: [entryOf('e1', v1, versionOf('x', { content: factOf('X.'), reason: 'later', after: ['v1'] }), versionOf('y', { content: factOf('Y.'), reason: 'later', after: ['v1'] }))] })
    expect(only(split)).toMatchObject({ reason: 'conflict', choices: [], registerWords: null })
    expect(only(caseRecordOf({ entries: [entryOf('e1', v1, { odd: 1 })] }))).toMatchObject({ reason: 'unreadable', choices: [] })
  })
  it('gives a filed paper no choice and the correction line only for a correction', () => {
    expect(only(next({}), paper(), true)).toMatchObject({ choices: [], considerCorrection: true })
    expect(only(next({ reason: 'later' }), paper(), true)).toMatchObject({ choices: [], considerCorrection: false })
  })
  it('asks about the paper’s own edit until "No" is said for those words', () => {
    const same = caseRecordOf({ entries: [entryOf('e1', v1)] })
    const edited = paper('Edited here.')
    const flag = only(same, edited)
    expect(flag).toMatchObject({ reason: 'own_words', choices: [] })
    expect(flagsOf(declineOwnWords(edited, flag.link), same, false)).toEqual([])
    expect(registerBlocks(edited, same, false)).toEqual({ undecided: 0, redraft: [] })
  })
})

describe('decideFlag', () => {
  const choose = (choice: 'use_new' | 'keep' | 'add_new' | 'take_out', record = next({}), matter = paper()) =>
    decideFlag({ matter, record, flag: only(record, matter), choice, stamp: stampOf() })
  it('uses the new words and marks only the sections that rest on them', () => {
    const matter = choose('use_new')
    expect(matter.facts[0]).toMatchObject({ id: 'f1', text: 'New words.' })
    expect(matter.sections.facts).toMatchObject({ status: 'stale', staleBecause: CASE_STALE_REASON })
    expect(matter.sections.grounds?.status).toBe('drafted')
    expect(registerBlocks(matter, next({}), false)).toEqual({ undecided: 0, redraft: ['facts'] })
  })
  it('keeps the words for that version only', () => {
    const matter = choose('keep')
    expect(matter.facts[0]?.text).toBe('Old words.')
    expect(registerBlocks(matter, next({}), false)).toEqual({ undecided: 0, redraft: [] })
    const newer = next({})
    newer.entries[0]!.versions.push(versionOf('v3', { content: factOf('Newer.'), reason: 'corrected', after: ['v2'] }))
    expect(registerBlocks(matter, newer, false).undecided).toBe(1)
  })
  it('adds a later fact beside the old one and takes a withdrawn one out', () => {
    expect(choose('add_new', next({ reason: 'later' })).facts.map((one) => one.text)).toEqual(['Old words.', 'Other.', 'New words.'])
    expect(choose('take_out', next({ reason: 'withdrawn' })).facts.map((one) => one.id)).toEqual(['f2'])
    const matter = paper()
    expect(choose('use_new', next({ reason: 'withdrawn' }), matter)).toBe(matter)
  })
  it('marks every drafted section for a date row and for the order', () => {
    const matter = { ...paper(), chronology: [paperDate('c1', dateOf('Sealed').text)] }
    for (const [kind, id] of [['date', 'c1'], ['order', 'order']] as const) {
      const marked = markRestingOn(matter, kind, id)
      expect([marked.sections.facts?.status, marked.sections.grounds?.status]).toEqual(['stale', 'stale'])
    }
  })
  it('blocks nothing on a filed paper or outside a case', () => {
    expect(registerBlocks(paper(), next({}), true)).toEqual({ undecided: 0, redraft: [] })
    expect(registerBlocks(matterOf(), null, false)).toEqual({ undecided: 0, redraft: [] })
    expect(registerBlocks(paper(), next({}), false).undecided).toBe(1)
  })
})
