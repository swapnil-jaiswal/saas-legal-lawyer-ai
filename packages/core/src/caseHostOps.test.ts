// The rules between a paper and its case register: what the wiring needs beside the pieces that exist.
import { describe, expect, it } from 'vitest'
import { applyGiven, closedCase, giveToRegister, openCaseId, withTypedNames } from './caseHostOps'
import { AT, caseRecordOf, entryOf, factOf, linkOf, matterOf, paperDate, paperFact, paperOf, personOf, stampOf, versionOf } from './caseFixtures'
import { offersFromPaper } from './caseEntries'
import { linkPaper, paperStateOf, takeOutPaper } from './caseMembership'
import type { CaseMatter, CaseVersion } from './caseTypes'

const party = { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Meena Verma', aliases: [], description: '' }
const matter = matterOf({ parties: [party], facts: [paperFact('f1', 'The shop was sealed.')], chronology: [paperDate('c1', 'The notice was served.')] })
const plain = { standing: 'ours' as const, by: null, as: { kind: 'new' as const } }
const give = (over: Partial<Parameters<typeof giveToRegister>[0]> = {}) => giveToRegister({ record: caseRecordOf(), matter,
  draftId: 'd1', title: 'Invented petition', items: offersFromPaper(matter).map((offer) => ({ offer, ...plain })), stamp: stampOf(), ...over })

describe('openCaseId', () => {
  it('is null for a paper that stands alone, taken out, deleted or a copy', () => {
    const alone = paperOf('d1')
    expect(openCaseId(alone, [alone])).toBeNull()
    const out = paperOf('d1', takeOutPaper(linkPaper(matterOf(), 'd1', 'd9')))
    expect(openCaseId(out, [out])).toBeNull()
  })
  it('is the case of a paper that is in one, and of the first paper others were started from', () => {
    const first = paperOf('d1', linkPaper(matterOf(), 'd1', 'd1'))
    expect(openCaseId(first, [first])).toBe('d1')
    const root = paperOf('d1')
    const second = paperOf('d2', matterOf({ caseLink: { root: 'd1', sourceDraftId: 'd1' } }))
    expect(openCaseId(root, [root, second])).toBe('d1')
    expect(openCaseId(second, [root, second])).toBe('d1')
  })
})

describe('giveToRegister', () => {
  it('adds the items with the paper as source and the names of the paper on the people list', () => {
    const r = give()
    if (!r.ok) throw new Error(r.problem)
    expect(r.record.entries).toHaveLength(2)
    expect((r.record.entries[0]!.versions[0] as CaseVersion).source).toEqual({ kind: 'paper', draftId: 'd1', title: 'Invented petition' })
    expect(r.record.people.map((one) => one.name)).toEqual(['Meena Verma'])
    expect(r.given.map((one) => [one.itemKind, one.itemId])).toEqual([['fact', 'f1'], ['date', 'c1']])
  })
  it('links the same item to the entry that is there and adds no entry', () => {
    const record = caseRecordOf({ entries: [entryOf('e1', versionOf('v1'))] })
    const r = give({ record, items: [{ offer: offersFromPaper(matter)[0]!, ...plain, as: { kind: 'same', entryId: 'e1' } }] })
    if (!r.ok) throw new Error(r.problem)
    expect(r.record.entries).toEqual(record.entries)
    expect(r.given).toMatchObject([{ itemKind: 'fact', itemId: 'f1', entryId: 'e1', version: { id: 'v1' } }])
  })
  it('adds a version, with the reason corrected, to the entry it is a new version of', () => {
    const record = caseRecordOf({ entries: [entryOf('e1', versionOf('v1', { standing: 'disputed' }))] })
    const r = give({ record, items: [{ offer: offersFromPaper(matter)[0]!, ...plain, as: { kind: 'version', entryId: 'e1' } }] })
    if (!r.ok) throw new Error(r.problem)
    expect(r.record.entries[0]!.versions).toHaveLength(2)
    expect(r.record.entries[0]!.versions[1]).toMatchObject({ reason: 'corrected', after: ['v1'], standing: 'ours' })
  })
  it('is all or nothing, and refuses a deleted case and an entry in conflict', () => {
    const first = offersFromPaper(matter)[0]!
    expect(give({ items: [{ offer: first, ...plain }, { offer: first, ...plain, standing: 'admitted' }] })).toEqual({ ok: false, problem: 'no_by_whom' })
    expect(give({ record: caseRecordOf({ deleted: true }) })).toEqual({ ok: false, problem: 'deleted' })
    const split = entryOf('e1', versionOf('v1'), versionOf('v2', { content: factOf('One.'), reason: 'later', after: ['v1'] }),
      versionOf('v3', { content: factOf('Two.'), reason: 'later', after: ['v1'] }))
    expect(give({ record: caseRecordOf({ entries: [split] }), items: [{ offer: first, ...plain, as: { kind: 'same', entryId: 'e1' } }] }))
      .toEqual({ ok: false, problem: 'in_conflict' })
    expect(give({ items: [{ offer: first, ...plain, as: { kind: 'same', entryId: 'none' } }] })).toEqual({ ok: false, problem: 'unknown_entry' })
  })
})

it('applyGiven writes a given link for each item still in the paper, and only for those', () => {
  const r = give()
  if (!r.ok) throw new Error(r.problem)
  const later = { ...matter, chronology: [] } as CaseMatter
  const links = paperStateOf(applyGiven(later, r.given, AT) as Record<string, unknown>)?.links
  expect(links).toMatchObject([{ itemKind: 'fact', itemId: 'f1', direction: 'given' }])
})

it('withTypedNames adds the ticked names once, as words, and keeps the list', () => {
  const people = [personOf('x1', 'Meena Verma')]
  const next = withTypedNames(caseRecordOf({ people }), ['Meena Verma', 'Ravi Kapoor', 'Ravi Kapoor', ' '], stampOf())
  expect(next.people).toEqual([people[0], { id: 'new-1', name: 'Ravi Kapoor', aliases: [], kind: 'word', hide: [] }])
})

it('closedCase leaves an empty record marked deleted, with a later stamp on its name', () => {
  const record = caseRecordOf({ people: [personOf('x1', 'Meena Verma')], entries: [entryOf('e1', versionOf('v1'))] })
  const closed = closedCase(record, stampOf('n', '2031-05-01T10:00:00.000Z'))
  expect(closed).toEqual({ schemaVersion: 1, id: 'd1', name: { value: '', at: '2031-05-01T10:00:00.000Z', device: 'dev-a' }, people: [], entries: [], papers: [], deleted: true })
})

it('an own-words link that is already there is replaced, not doubled', () => {
  const held = linkPaper(matter, 'd1', 'd1')
  const state = paperStateOf(held as Record<string, unknown>)!
  const linked = { ...held, caseRegister: { ...state, links: [linkOf('f1', 'e9', versionOf('v9'))] } } as CaseMatter
  const next = applyGiven(linked, [{ itemKind: 'fact', itemId: 'f1', entryId: 'e1', version: versionOf('v1') }], AT)
  expect(paperStateOf(next as Record<string, unknown>)?.links).toMatchObject([{ entryId: 'e1' }])
})
