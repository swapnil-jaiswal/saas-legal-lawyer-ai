// P2-2 COVERAGE. Built; every case runs (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { coverageOf, coverageTotals, draftBlocks } from './paperCoverage'
import type { PaperEntry, UnitDecision } from './contract'
import { AT, entry, paper, print, uuid } from './testPapers'

const typed = (n: number): UnitDecision => ({ kind: 'typed', n, text: 'Typed words.', at: AT })
const notNeeded = (n: number): UnitDecision => ({ kind: 'not_needed', n, at: AT })
const leftOut = (n: number): UnitDecision => ({ kind: 'left_out', n, at: AT })
const small = paper({ unitCount: 4, unread: [{ n: 2, status: 'scanned' }] })
const other = paper({ id: uuid(2), name: 'other.pdf', fingerprint: print('b'), unitCount: 10, unread: [] })
const all = new Set([uuid(1), uuid(2)])

describe('coverageOf', () => {
  it('147 of 150 with three pages not read', () => {
    const found = coverageOf(paper())
    expect(found).toMatchObject({ total: 150, sentCount: 147, notRead: [12, 13, 88], typed: [], notNeeded: [], leftOut: [], setAside: 0 })
    expect(found.fromFile).toHaveLength(147)
  })

  it('puts every page in exactly one list', () => {
    const found = coverageOf(paper({ decisions: [leftOut(5), typed(12), notNeeded(13)] }))
    expect(found).toMatchObject({ notRead: [88], typed: [12], notNeeded: [13], leftOut: [5], sentCount: 147 })
    const every = [...found.fromFile, ...found.typed, ...found.notRead, ...found.notNeeded, ...found.leftOut]
    expect(every.sort((x, y) => x - y)).toEqual(Array.from({ length: 150 }, (_, at) => at + 1))
  })
})

describe('coverageTotals', () => {
  it('counts again when a paper is added, and keeps pages and paragraphs apart', () => {
    expect(coverageTotals([])).toEqual({ page: null, para: null })
    expect(coverageTotals([entry(small)])).toEqual({ page: { papers: 1, total: 4, sent: 3, notRead: 1 }, para: null })
    const words = paper({ id: uuid(3), fingerprint: print('c'), source: 'docx', unitKind: 'para', unitCount: 7, unread: [] })
    expect(coverageTotals([entry(small), entry(other), entry(words)])).toEqual({
      page: { papers: 2, total: 14, sent: 13, notRead: 1 }, para: { papers: 1, total: 7, sent: 7, notRead: 0 } })
  })

  it('counts a held entry in nothing', () => {
    const held: PaperEntry = { kind: 'held', key: 'held-0', reason: 'damaged', name: null, raw: 'bad' }
    expect(coverageTotals([held])).toEqual({ page: null, para: null })
    expect(coverageTotals([held, entry(small)])).toEqual({ page: { papers: 1, total: 4, sent: 3, notRead: 1 }, para: null })
  })
})

describe('draftBlocks', () => {
  const blocks = (entries: readonly PaperEntry[], loaded: ReadonlySet<string> = all, reading = 0) => draftBlocks({ entries, loaded, reading })

  it('no papers: nothing blocks', () => { expect(blocks([])).toEqual([]) })

  it('blocks while any page of any paper is unresolved', () => {
    expect(blocks([entry(other), entry(small)])).toEqual([
      { kind: 'not_read', key: small.id, name: small.name, unitKind: 'page', units: [2] }])
    expect(blocks([entry(paper({ decisions: [typed(12), notNeeded(13)] }))])).toMatchObject([{ kind: 'not_read', units: [88] }])
  })

  it('typing the page in unblocks', () => { expect(blocks([entry({ ...small, decisions: [typed(2)] })])).toEqual([]) })
  it('marking it not needed unblocks', () => { expect(blocks([entry({ ...small, decisions: [notNeeded(2)] })])).toEqual([]) })
  it('a better file unblocks', () => { expect(blocks([entry({ ...small, fingerprint: print('f'), unread: [] })])).toEqual([]) })
  it('leaving out a page that was read never blocks', () => { expect(blocks([entry({ ...other, decisions: [leftOut(1)] })])).toEqual([]) })

  it('names every other reason, in list order', () => {
    const held: PaperEntry = { kind: 'held', key: 'held-0', reason: 'newer', name: 'later.pdf', raw: { v: 2 } }
    expect(blocks([held, entry({ ...small, setAside: [typed(3)] })], new Set(), 1)).toEqual([
      { kind: 'still_reading' },
      { kind: 'held', key: 'held-0', name: 'later.pdf', reason: 'newer' },
      { kind: 'not_read', key: small.id, name: small.name, unitKind: 'page', units: [2] },
      { kind: 'set_aside', key: small.id, name: small.name, count: 1 },
      { kind: 'file_needed', key: small.id, name: small.name },
    ])
  })

  it('does not ask for the file when nothing of it would be sent', () => {
    const typedOnly = paper({ unitCount: 2, unread: [{ n: 1, status: 'scanned' }], decisions: [typed(1), leftOut(2)] })
    expect(blocks([entry(typedOnly)], new Set())).toEqual([])
  })
})
