// P1-2 LIST. Every case is it.fails until the piece is built; the piece takes each `.fails` away (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { addPaper, applyNewReading, moveEntry, paperFromDocument, removeEntry, replacePaper, sameFile } from './paperList'
import type { PaperEntry, UnitDecision } from './contract'
import { AT, LATER, documentOf, entry, paper, print, uuid } from './testPapers'

const a = paper()
const b = paper({ id: uuid(2), fingerprint: print('b'), name: 'b.pdf' })
const c = paper({ id: uuid(3), fingerprint: print('c'), name: 'c.pdf' })
const held: PaperEntry = { kind: 'held', key: 'held-1', reason: 'newer', name: 'later.pdf', raw: { v: 2 } }
const keys = (entries: readonly PaperEntry[]): string[] => entries.map((one) => one.key)

describe('paperFromDocument', () => {
  it.fails('keeps counts and unread pages, and no text', () => {
    const made = paperFromDocument({ doc: documentOf(5, [2, 4]), fingerprint: print('d'), id: uuid(4), at: AT })
    expect(made).toEqual({ ok: true, paper: { v: 1, id: uuid(4), name: 'invented-paper.pdf', source: 'pdf', fingerprint: print('d'),
      addedAt: AT, unitKind: 'page', unitCount: 5, unread: [{ n: 2, status: 'scanned' }, { n: 4, status: 'scanned' }],
      decisions: [], setAside: [] } })
    expect(JSON.stringify(made)).not.toContain('Invented words')
  })

  it.fails('refuses a file with no pages', () => {
    expect(paperFromDocument({ doc: documentOf(0), fingerprint: print('d'), id: uuid(4), at: AT })).toEqual({ ok: false, reason: 'no_pages' })
  })
})

describe('add, remove and reorder', () => {
  it.fails('adds at the end without changing the list it was given', () => {
    const before = Object.freeze([entry(a), held]) as readonly PaperEntry[]
    expect(addPaper(before, b)).toEqual({ ok: true, entries: [entry(a), held, entry(b)] })
    expect(before).toHaveLength(2)
  })

  it.fails('refuses the same file under another name and says which paper holds it', () => {
    expect(addPaper([entry(b), entry(a)], paper({ id: uuid(8), name: 'copy.pdf' }))).toEqual({ ok: false, reason: 'same_file', key: a.id })
  })

  it.fails('two files with one name and different bytes are two papers', () => {
    expect(addPaper([entry(a)], { ...b, name: a.name }).ok).toBe(true)
  })

  it.fails('removes a paper or a held entry, and nothing for an unknown key', () => {
    const list = [entry(a), held, entry(b)]
    expect(keys(removeEntry(list, a.id))).toEqual(['held-1', b.id])
    expect(keys(removeEntry(list, 'held-1'))).toEqual([a.id, b.id])
    expect(removeEntry(list, 'nothing')).toEqual(list)
  })

  it.fails('moves one place and stops at both ends', () => {
    const list = [entry(a), entry(b), entry(c)]
    expect(keys(moveEntry(list, c.id, -1))).toEqual([a.id, c.id, b.id])
    expect(keys(moveEntry(list, a.id, 1))).toEqual([b.id, a.id, c.id])
    expect(moveEntry(list, a.id, -1)).toEqual(list)
    expect(moveEntry(list, c.id, 1)).toEqual(list)
    expect(moveEntry(list, 'nothing', 1)).toEqual(list)
  })
})

describe('replace and choose again', () => {
  const typed: UnitDecision = { kind: 'typed', n: 12, text: 'Typed words.', at: AT }
  const earlier: UnitDecision = { kind: 'not_needed', n: 3, at: AT }

  it.fails('a page typed in and the paper then replaced: the typed text is set aside, never lost and never carried over', () => {
    const old = paper({ decisions: [typed], setAside: [earlier] })
    const next = paper({ id: uuid(8), name: 'better.pdf', fingerprint: print('e'), addedAt: LATER, unitCount: 149, unread: [] })
    expect(replacePaper([entry(old), entry(b)], old.id, next)).toEqual({ ok: true, entries: [
      entry({ ...next, id: old.id, addedAt: AT, decisions: [], setAside: [earlier, typed] }), entry(b)] })
  })

  it.fails('refuses a replacement that is already in the case, the same paper too', () => {
    expect(replacePaper([entry(a), entry(b)], a.id, { ...c, fingerprint: b.fingerprint })).toEqual({ ok: false, reason: 'same_file', key: b.id })
    expect(replacePaper([entry(a)], a.id, { ...c, fingerprint: a.fingerprint })).toEqual({ ok: false, reason: 'same_file', key: a.id })
    expect(replacePaper([entry(a), held], 'held-1', c)).toEqual({ ok: false, reason: 'unknown_paper' })
  })

  it.fails('knows the same file, the same file read differently and another file', () => {
    expect(sameFile(a, { ...a, id: uuid(8), name: 'renamed.pdf', addedAt: LATER })).toBe('same')
    expect(sameFile(a, { ...a, unread: [] })).toBe('read_differently')
    expect(sameFile(a, { ...a, unitCount: 151 })).toBe('read_differently')
    expect(sameFile(a, b)).toBe('other_file')
  })

  it.fails('a new reading of the same bytes sets the decisions aside', () => {
    const old = paper({ decisions: [typed] })
    expect(applyNewReading([entry(old)], old.id, paper({ unread: [] }))).toEqual({ ok: true, entries: [entry(paper({ unread: [], setAside: [typed] }))] })
    expect(applyNewReading([entry(old)], old.id, b)).toEqual({ ok: false, reason: 'unknown_paper' })
  })
})
