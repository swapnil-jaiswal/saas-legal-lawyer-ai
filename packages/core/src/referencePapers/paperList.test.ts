// P1-2 LIST. Built: every case runs as a plain `it` (docs/REFERENCE_PAPERS.md).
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
  it('keeps counts and unread pages, and no text', () => {
    const made = paperFromDocument({ doc: documentOf(5, [2, 4]), fingerprint: print('d'), id: uuid(4), at: AT })
    expect(made).toEqual({ ok: true, paper: { v: 1, id: uuid(4), name: 'invented-paper.pdf', source: 'pdf', fingerprint: print('d'),
      addedAt: AT, unitKind: 'page', unitCount: 5, unread: [{ n: 2, status: 'scanned' }, { n: 4, status: 'scanned' }],
      decisions: [], setAside: [] } })
    expect(JSON.stringify(made)).not.toContain('Invented words')
  })

  it('refuses a file with no pages', () => {
    expect(paperFromDocument({ doc: documentOf(0), fingerprint: print('d'), id: uuid(4), at: AT })).toEqual({ ok: false, reason: 'no_pages' })
  })
})

describe('add, remove and reorder', () => {
  it('adds at the end without changing the list it was given', () => {
    const before = Object.freeze([entry(a), held]) as readonly PaperEntry[]
    expect(addPaper(before, b)).toEqual({ ok: true, entries: [entry(a), held, entry(b)] })
    expect(before).toHaveLength(2)
  })

  it('refuses the same file under another name and says which paper holds it', () => {
    expect(addPaper([entry(b), entry(a)], paper({ id: uuid(8), name: 'copy.pdf' }))).toEqual({ ok: false, reason: 'same_file', key: a.id })
  })

  it('two files with one name and different bytes are two papers', () => {
    expect(addPaper([entry(a)], { ...b, name: a.name }).ok).toBe(true)
  })

  it('removes a paper or a held entry, and nothing for an unknown key', () => {
    const list = [entry(a), held, entry(b)]
    expect(keys(removeEntry(list, a.id))).toEqual(['held-1', b.id])
    expect(keys(removeEntry(list, 'held-1'))).toEqual([a.id, b.id])
    expect(removeEntry(list, 'nothing')).toEqual(list)
  })

  it('moves one place and stops at both ends', () => {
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

  it('a page typed in and the paper then replaced: the typed text is set aside, never lost and never carried over', () => {
    const old = paper({ decisions: [typed], setAside: [earlier] })
    const next = paper({ id: uuid(8), name: 'better.pdf', fingerprint: print('e'), addedAt: LATER, unitCount: 149, unread: [] })
    expect(replacePaper([entry(old), entry(b)], old.id, next)).toEqual({ ok: true, entries: [
      entry({ ...next, id: old.id, addedAt: AT, decisions: [], setAside: [earlier, typed] }), entry(b)] })
  })

  it('refuses a replacement that is already in the case, the same paper too', () => {
    expect(replacePaper([entry(a), entry(b)], a.id, { ...c, fingerprint: b.fingerprint })).toEqual({ ok: false, reason: 'same_file', key: b.id })
    expect(replacePaper([entry(a)], a.id, { ...c, fingerprint: a.fingerprint })).toEqual({ ok: false, reason: 'same_file', key: a.id })
    expect(replacePaper([entry(a), held], 'held-1', c)).toEqual({ ok: false, reason: 'unknown_paper' })
  })

  it('knows the same file, the same file read differently and another file', () => {
    expect(sameFile(a, { ...a, id: uuid(8), name: 'renamed.pdf', addedAt: LATER })).toBe('same')
    expect(sameFile(a, { ...a, unread: [] })).toBe('read_differently')
    expect(sameFile(a, { ...a, unitCount: 151 })).toBe('read_differently')
    expect(sameFile(a, b)).toBe('other_file')
  })

  it('a new reading of the same bytes sets the decisions aside', () => {
    const old = paper({ decisions: [typed] })
    expect(applyNewReading([entry(old)], old.id, paper({ unread: [] }))).toEqual({ ok: true, entries: [entry(paper({ unread: [], setAside: [typed] }))] })
    expect(applyNewReading([entry(old)], old.id, b)).toEqual({ ok: false, reason: 'unknown_paper' })
  })
})

const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value)
    for (const one of Object.values(value as object)) deepFreeze(one)
  }
  return value
}

describe('nothing changes what it was given', () => {
  it('every function works on deep-frozen input and leaves it as it was', () => {
    const plain = paper({ decisions: [{ kind: 'not_needed', n: 3, at: AT }] })
    const list = deepFreeze([entry(plain), entry(b), entry(c)]) as readonly PaperEntry[]
    const before = JSON.stringify(list)
    const next = deepFreeze(paper({ id: uuid(8), fingerprint: print('e'), name: 'better.pdf', unitCount: 149, unread: [] }))
    const added = deepFreeze(paper({ id: uuid(7), fingerprint: print('g'), name: 'new.pdf' }))
    const doc = deepFreeze(documentOf(5, [2, 4]))
    expect(paperFromDocument({ doc, fingerprint: print('d'), id: uuid(4), at: AT }).ok).toBe(true)
    expect(paperFromDocument({ doc: deepFreeze(documentOf(0)), fingerprint: print('d'), id: uuid(4), at: AT }).ok).toBe(false)
    expect(addPaper(list, added).ok).toBe(true)
    expect(keys(removeEntry(list, plain.id))).toEqual([b.id, c.id])
    expect(keys(moveEntry(list, plain.id, 1))).toEqual([b.id, plain.id, c.id])
    expect(replacePaper(list, plain.id, next).ok).toBe(true)
    expect(applyNewReading(list, plain.id, deepFreeze(paper({ unread: [] }))).ok).toBe(true)
    expect(sameFile(deepFreeze(paper()), deepFreeze(next))).toBe('other_file')
    expect(JSON.stringify(list)).toBe(before)
    expect(list).toHaveLength(3)
  })

  it('returns a new list each time, so a caller cannot change the one it passed', () => {
    const list = [entry(a), entry(b)]
    const added = addPaper(list, c)
    expect(added.ok).toBe(true)
    expect(list).toHaveLength(2)
    const removed = removeEntry(list, a.id)
    expect(removed).not.toBe(list)
    expect(list).toHaveLength(2)
    expect(moveEntry(list, a.id, 1)).not.toBe(list)
    expect(list).toHaveLength(2)
    const replaced = replacePaper(list, a.id, c)
    expect(replaced.ok).toBe(true)
    expect(list).toHaveLength(2)
  })
})
