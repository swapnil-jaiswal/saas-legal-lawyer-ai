// C3a-1: writing entries.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, entryOf, factOf, matterOf, paperDate, paperFact, stampOf, versionOf } from './caseFixtures'
import { addEntry, addVersion, emptyCase, offersFromPaper, settleEntry, withdrawEntry, type EntryInput } from './caseEntries'
import { entryState } from './caseState'

const input = (over: Partial<EntryInput> = {}): EntryInput => ({ content: factOf('The shop was sealed.'), standing: 'ours', by: null,
  source: { kind: 'typed', document: 'Counter-affidavit', date: null, paragraph: '4', page: '2' }, ...over })
const one = caseRecordOf({ entries: [entryOf('e1', versionOf('v1'))] })
const full = (count: number) => entryOf('e1', versionOf('v0'), ...Array.from({ length: count - 1 }, (_, i) => versionOf(`v${i + 1}`, { reason: 'later', after: [`v${i}`] })))

describe('entries', () => {
  it('starts a case and adds an entry without changing the record given', () => {
    const empty = emptyCase('d1', 'Invented case', stampOf())
    const before = structuredClone(empty)
    const added = addEntry(empty, input(), stampOf())
    expect(added.ok && added.record.entries).toHaveLength(1)
    expect(empty).toEqual(before)
  })
  it.each([[{ standing: null }, 'no_standing'], [{ source: null }, 'no_source'], [{ content: factOf('  ') }, 'empty'],
    [{ source: { kind: 'typed', document: ' ', date: null, paragraph: '', page: '' } }, 'no_source'],
    [{ standing: 'admitted' }, 'no_by_whom'], [{ standing: 'admitted', by: { who: 'Mirel Tandakar', where: '' } }, 'no_by_whom'],
    [{ standing: 'other_side_says' }, 'no_by_whom']] as [Partial<EntryInput>, string][])('refuses %j', (over, problem) => {
    expect(addEntry(caseRecordOf(), input(over), stampOf())).toEqual({ ok: false, problem })
  })
  it('adds a version, keeps the old one and asks for a reason', () => {
    const changed = addVersion(one, 'e1', input({ content: factOf('It was sealed in May.') }), 'corrected', stampOf())
    expect(changed.ok && changed.record.entries[0]?.versions).toMatchObject([{ id: 'v1' }, { reason: 'corrected', after: ['v1'] }])
    expect(addVersion(one, 'e1', input(), null, stampOf())).toEqual({ ok: false, problem: 'no_reason' })
    expect(addVersion(one, 'nope', input(), 'later', stampOf())).toEqual({ ok: false, problem: 'unknown_entry' })
  })
  it('withdraws by adding a version', () => {
    const gone = withdrawEntry(one, 'e1', stampOf())
    expect(gone.ok && gone.record.entries[0]?.versions).toHaveLength(2)
    expect(gone.ok && entryState(gone.record.entries[0]!).kind).toBe('withdrawn')
  })
  it('refuses at a limit and drops nothing', () => {
    const packed = caseRecordOf({ entries: Array.from({ length: 500 }, (_, i) => entryOf(`e${i}`, versionOf('v1'))) })
    expect(addEntry(packed, input(), stampOf())).toEqual({ ok: false, problem: 'entry_limit' })
    expect(addVersion(caseRecordOf({ entries: [full(50)] }), 'e1', input(), 'later', stampOf())).toEqual({ ok: false, problem: 'version_limit' })
  })
  it('settles a conflict past the limit with a version that follows both', () => {
    const split = full(50)
    split.versions.push(versionOf('z', { content: factOf('Other.'), reason: 'later', after: ['v48'] }))
    const record = caseRecordOf({ entries: [split] })
    expect(addVersion(record, 'e1', input(), 'later', stampOf())).toEqual({ ok: false, problem: 'in_conflict' })
    const settled = settleEntry(record, 'e1', input(), 'corrected', stampOf())
    expect(settled.ok && settled.record.entries[0]?.versions.at(-1)).toMatchObject({ after: ['v49', 'z'] })
    expect(settled.ok && entryState(settled.record.entries[0]!).kind).toBe('usable')
  })
  it('offers only what the paper confirmed, and its order', () => {
    const offers = offersFromPaper(matterOf({ facts: [paperFact('f1', 'Kept.'), paperFact('f2', 'Not yet.', 'proposed')],
      chronology: [paperDate('c1', 'Sealed.'), paperDate('c2', 'Unsure.', 'proposed')],
      impugnedOrder: { text: 'Seal the shop.', date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' } }))
    expect(offers.map((offer) => [offer.itemKind, offer.itemId])).toEqual([['fact', 'f1'], ['date', 'c1'], ['order', 'order']])
  })
})
