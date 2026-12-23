// C6a: flags, choices and the redraft mark.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, dateOf, entryOf, factOf, linkOf, matterOf, orderOf, paperDate, paperFact, sectionOf, stampOf, versionOf } from './caseFixtures'
import { decideFlag, declineOwnWords, flagsOf, markRestingOn, registerBlocks } from './caseFlags'
import { CASE_STALE_REASON, type CaseVersion } from './caseTypes'

const v1 = versionOf('v1', { content: factOf('Old words.') })
const paper = (text = 'Old words.') => matterOf({ facts: [paperFact('f1', text), paperFact('f2', 'Other.')],
  sections: { facts: sectionOf('facts', 'It rests.', ['f1']), grounds: sectionOf('grounds', 'It does not.', ['f2']) },
  caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e1', v1)] } })
const next = (over: Partial<CaseVersion>) => caseRecordOf({ entries: [entryOf('e1', v1, versionOf('v2', { content: factOf('New words.'), reason: 'corrected', after: ['v1'], ...over }))] })
const only = (record = next({}), matter = paper(), filed = false) => flagsOf(matter, record, filed)[0]!

// Finding 5: an order placed as a date row is linked to a chronology row, never to the impugned-order slot.
const orderV1 = versionOf('ov1', { content: orderOf('The shop shall stay shut.') })
const orderRow = { ...paperDate('c1', 'The shop shall stay shut.'), date: '2031-01-05', dateText: '' }
const orderLink = (itemKind: 'date' | 'order' = 'date') =>
  ({ ...linkOf('c1', 'oe', orderV1), itemKind }) as ReturnType<typeof linkOf>
const orderPaper = (row = orderRow, itemKind: 'date' | 'order' = 'date') => matterOf({
  chronology: [row],
  impugnedOrder: { text: 'Real order.', date: '2031-01-01', authority: 'Invented Tribunal', reference: 'R-2' },
  caseRegister: { version: 1, state: 'in', links: [orderLink(itemKind)] } })
const orderRecord = (withdraw = false) => caseRecordOf({ entries: [entryOf('oe', orderV1,
  ...(withdraw ? [versionOf('ov2', { content: orderOf('The shop shall stay shut.'), reason: 'withdrawn' as const, after: ['ov1'] })] : []))] })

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
  it.each(['date', 'order'] as const)('is quiet for an order placed as a date row linked as %s', (itemKind) => {
    expect(flagsOf(orderPaper(orderRow, itemKind), orderRecord(), false)).toEqual([])
  })
  it('raises own_words when the date row an order rests on is edited, and varied_by_order with the row words', () => {
    const edited = flagsOf(orderPaper({ ...orderRow, event: 'Edited row.' }), orderRecord(), false)[0]!
    expect(edited).toMatchObject({ reason: 'own_words', paperWords: { kind: 'date', text: 'Edited row.' } })
    const varied = flagsOf(orderPaper(), caseRecordOf({ entries: [entryOf('oe', orderV1,
      versionOf('ov2', { content: orderOf('New order.'), reason: 'varied_by_order', after: ['ov1'] }))] }), false)[0]!
    expect(varied).toMatchObject({ reason: 'varied_by_order', paperWords: { kind: 'date', text: 'The shop shall stay shut.' } })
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
  it('marks every drafted section stale when a later date is added beside the old one', () => {
    const dv1 = versionOf('dv1', { content: dateOf('The notice was served.') })
    const dv2 = versionOf('dv2', { content: dateOf('The notice was served on another day.', '2031-01-10'), reason: 'later', after: ['dv1'] })
    const record = caseRecordOf({ entries: [entryOf('de1', dv1, dv2)] })
    const matter = matterOf({ chronology: [paperDate('c1', 'The notice was served.')],
      sections: { facts: sectionOf('facts', 'It rests.', ['c1']), grounds: sectionOf('grounds', 'It does not.', []) },
      caseRegister: { version: 1, state: 'in', links: [linkOf('c1', 'de1', dv1)] } })
    const flag = flagsOf(matter, record, false)[0]!
    expect(flag).toMatchObject({ reason: 'later', choices: ['add_new', 'keep'] })
    const out = decideFlag({ matter, record, flag, choice: 'add_new', stamp: stampOf() })
    expect(out.chronology).toHaveLength(2)
    expect(out.sections.facts).toMatchObject({ status: 'stale', staleBecause: CASE_STALE_REASON })
    expect(out.sections.grounds).toMatchObject({ status: 'stale', staleBecause: CASE_STALE_REASON })
    expect(registerBlocks(out, record, false)).toEqual({ undecided: 0, redraft: ['facts', 'grounds'] })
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
  it('takes out the linked date row and never nulls a real impugned order', () => {
    const record = orderRecord(true)
    const matter = orderPaper()
    const flag = flagsOf(matter, record, false)[0]!
    expect(flag.reason).toBe('withdrawn')
    const out = decideFlag({ matter, record, flag, choice: 'take_out', stamp: stampOf() })
    expect(out.chronology).toEqual([])
    expect(out.impugnedOrder).toMatchObject({ text: 'Real order.' })
  })
  // Finding D4: a legacy 'order' link on a chronology row is the date slot when replaced, and the choice is kept on
  // that one link, never a second link on one row.
  it('replaces a legacy order link on a chronology row once and records the decision there', () => {
    const matter = orderPaper(orderRow, 'order')
    const record = caseRecordOf({ entries: [entryOf('oe', orderV1,
      versionOf('ov2', { content: orderOf('The shop may open.'), reason: 'corrected', after: ['ov1'] }))] })
    const flag = flagsOf(matter, record, false)[0]!
    expect(flag.reason).toBe('corrected')
    const out = decideFlag({ matter, record, flag, choice: 'use_new', stamp: stampOf() })
    const links = (out as unknown as { caseRegister: { links: { itemKind: string; itemId: string; decision: unknown }[] } }).caseRegister.links
    expect(links).toHaveLength(1)
    expect(links[0]).toMatchObject({ itemKind: 'date', itemId: 'c1',
      decision: { versionId: 'ov2', choice: 'use_new' } })
    expect(flagsOf(out, record, false)).toEqual([])
  })
  it('marks every drafted section for a date row and for the order', () => {
    const matter = { ...paper(), chronology: [paperDate('c1', dateOf('Sealed').text)] }
    for (const [kind, id] of [['date', 'c1'], ['order', 'order']] as const) {
      const marked = markRestingOn(matter, kind, id)
      expect([marked.sections.facts?.status, marked.sections.grounds?.status]).toEqual(['stale', 'stale'])
    }
  })
  // The record state decides: while it is unread or missing the paper is held back, not treated as outside a case.
  it('blocks while the case record is unread or missing, and blocks nothing on a filed paper', () => {
    expect(registerBlocks(paper(), next({}), true)).toEqual({ undecided: 0, redraft: [] })
    expect(registerBlocks(matterOf(), null, false)).toEqual({ undecided: 0, redraft: [], unread: true })
    expect(registerBlocks(matterOf(), 'missing', false)).toEqual({ undecided: 0, redraft: [], unread: true })
    expect(registerBlocks(paper(), next({}), false).undecided).toBe(1)
  })
})
