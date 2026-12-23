// P1-1 STORE. The `.fails` marks are taken away; the cases at the end hold today (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { mergeDrafts } from '../drafts'
import { emptyMatter, parseMatterBody } from '../matterOps'
import type { DraftRecord } from '../types'
import { paperEntriesOf, withPaperEntries } from './paperStore'
import { AT, entry, paper, print, uuid } from './testPapers'

const good = paper()
const second = paper({ id: uuid(2), fingerprint: print('b'), name: 'second.txt', source: 'text', unitKind: 'para', unitCount: 3, unread: [] })

describe('paperEntriesOf', () => {
  it('an old backup without papers holds none and gets no key', () => {
    expect(paperEntriesOf({})).toEqual([])
    expect(paperEntriesOf({ referencePapers: undefined })).toEqual([])
    expect(paperEntriesOf({ referencePapers: null })).toEqual([])
    expect(withPaperEntries(emptyMatter(), [])).toEqual(emptyMatter())
    expect('referencePapers' in withPaperEntries({ referencePapers: [good] }, [])).toBe(false)
  })

  it('gives the papers back in the order they were stored', () => {
    expect(paperEntriesOf({ referencePapers: [second, good] })).toEqual([entry(second), entry(good)])
  })

  it('holds a damaged entry in its place and still opens the others', () => {
    const raw = { v: 1, id: 7, name: 'broken.pdf' }
    expect(paperEntriesOf({ referencePapers: [good, raw, null] })).toEqual([
      entry(good),
      { kind: 'held', key: 'held-1', reason: 'damaged', name: 'broken.pdf', raw },
      { kind: 'held', key: 'held-2', reason: 'damaged', name: null, raw: null },
    ])
  })

  it('holds an entry of a newer version whole and writes it back unchanged', () => {
    const raw = { v: 2, id: uuid(9), name: 'later.pdf', somethingNew: { deep: [1, 2] } }
    const entries = paperEntriesOf({ referencePapers: [raw, good] })
    expect(entries[0]).toEqual({ kind: 'held', key: 'held-0', reason: 'newer', name: 'later.pdf', raw })
    expect(withPaperEntries({}, entries)).toEqual({ referencePapers: [raw, good] })
  })

  it('never throws on a value that is not a list, and keeps it', () => {
    for (const raw of ['words', 4, true, { a: 1 }]) {
      const entries = paperEntriesOf({ referencePapers: raw })
      expect(entries).toEqual([{ kind: 'held', key: 'held-0', reason: 'damaged', name: null, raw }])
      expect(withPaperEntries({}, entries)).toEqual({ referencePapers: [raw] })
    }
  })

  it.each([
    ['a repeated id', [good, { ...second, id: good.id }]],
    ['no pages', [good, { ...second, unitCount: 0 }]],
    ['an unread page past the end', [good, { ...second, unread: [{ n: 4, status: 'scanned' }] }]],
    ['a typed text on a page that was read', [good, { ...second, decisions: [{ kind: 'typed', n: 1, text: 'x', at: AT }] }]],
    ['a left out page that was not read', [good, { ...second, unread: [{ n: 1, status: 'scanned' }],
      decisions: [{ kind: 'left_out', n: 1, at: AT }] }]],
    ['two decisions on one page', [good, { ...second, decisions: [{ kind: 'left_out', n: 1, at: AT }, { kind: 'left_out', n: 1, at: AT }] }]],
    ['a fingerprint that is not one', [good, { ...second, fingerprint: 'abc' }]],
  ])('holds an entry with %s as damaged', (_name, stored) => {
    expect(paperEntriesOf({ referencePapers: stored }).map((one) => one.kind)).toEqual(['paper', 'held'])
  })

  it('keeps typed text exactly, long or short, through a save and a load', () => {
    const text = `  Typed\n${'अ'.repeat(30_000)} \u{1F4C4}`
    const typed = paper({ decisions: [{ kind: 'typed', n: 12, text, at: AT }] })
    const saved = JSON.parse(JSON.stringify(withPaperEntries({}, [entry(typed)]))) as { referencePapers: unknown }
    expect(paperEntriesOf(saved)).toEqual([entry(typed)])
  })

  it('opens a paper whose set-aside decisions are out of order or name a page the new file read', () => {
    const aside = paper({ unread: [], setAside: [
      { kind: 'typed', n: 12, text: 'Typed words.', at: AT }, { kind: 'left_out', n: 3, at: AT }, { kind: 'not_needed', n: 1, at: AT },
    ] })
    expect(paperEntriesOf({ referencePapers: [aside] })).toEqual([entry(aside)])
  })

  it('holds a field that throws and never lets the throw out', () => {
    const throwing = new Proxy({}, { get: () => { throw new Error('invented field') } })
    const odd = Object.defineProperty({ v: 1, name: 'odd.pdf' }, 'id', { get: () => { throw new Error('invented id') } })
    const entries = paperEntriesOf({ referencePapers: [throwing, odd] })
    expect(entries.map((one) => (one.kind === 'held' ? [one.kind, one.key, one.reason, one.name] : one.kind)))
      .toEqual([['held', 'held-0', 'damaged', null], ['held', 'held-1', 'damaged', 'odd.pdf']])
    expect(entries[0]?.kind === 'held' && entries[0].raw).toBe(throwing)
    expect(entries[1]?.kind === 'held' && entries[1].raw).toBe(odd)
  })

  it('writes a damaged entry back unchanged and never changes the body it was given', () => {
    const raw = { v: 1, id: 7, name: 'broken.pdf', extra: { kept: true } }
    const stored = [raw]
    const body = { kind: 'matter', referencePapers: stored }
    const entries = paperEntriesOf(body)
    const next = withPaperEntries(body, entries)
    expect(next).toEqual({ kind: 'matter', referencePapers: [raw] })
    expect(next).not.toBe(body)
    expect(body.referencePapers).toBe(stored)
    expect(next.referencePapers).not.toBe(stored)
  })
})

// These hold today and must go on holding: what the body, an older app and the sync already do with the new field.
describe('the field in today\'s body and sync', () => {
  const stored = [good, { v: 2, later: true }]

  it('an app that does not know the field, or an entry of it, opens the draft and keeps every byte', () => {
    const parsed = parseMatterBody({ ...emptyMatter(), referencePapers: stored })
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.matter.referencePapers).toEqual(stored)
  })

  it('two devices that change papers at once: one draft wins and the other is kept as a conflict copy', () => {
    const record = (device: string, updatedAt: string, papers: unknown[]): DraftRecord => ({
      schemaVersion: 1,
      meta: { id: 'draft-1', title: 'Invented draft', court: '', paper: 'A4', status: 'in_progress', createdAt: AT, updatedAt,
        revision: 2, versions: { shared: 1, [device]: 1 }, deleted: false } as unknown as DraftRecord['meta'],
      body: { ...emptyMatter(), referencePapers: papers },
    })
    const merged = mergeDrafts(record('one', AT, [good]), record('two', '2031-03-01T11:00:00.000Z', [second]), AT, () => 'copy-1')
    expect(merged.winner).toBe('remote')
    expect(merged.record?.body.referencePapers).toEqual([second])
    expect(merged.conflictCopy?.body.referencePapers).toEqual([good])
  })
})
