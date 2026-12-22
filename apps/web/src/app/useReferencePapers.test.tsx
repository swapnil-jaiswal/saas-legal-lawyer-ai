// P1-4 HOOK. Every case is it.fails until the piece is built; the piece takes each `.fails` away (docs/REFERENCE_PAPERS.md).
// Every option is made once, outside the render (worker rule 13).
import { useCallback, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PaperEntry } from '@arzi/core/referencePapers/contract'
import { AT, entry, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { PaperFileOutcome, ReadPaperFile } from '../contractReferencePapers'
import { useReferencePapers } from './useReferencePapers'

const limits = { maxPages: 150, maxBytes: 1000 }
const now = (): string => AT
const file = (name: string): File => new File(['invented'], name)
const outcome = (letter: string, id: string, name: string): PaperFileOutcome => ({ ok: true, texts: new Map([[1, 'Invented words.']]),
  paper: paper({ id, name, fingerprint: print(letter), unitCount: 1, unread: [] }) })
// The first letter of the file name stands for the file's bytes; a name that starts with x can't be read.
const readByName: ReadPaperFile = async (one, _limits, own) => (one.name.startsWith('x')
  ? { ok: false, reason: 'damaged' } : outcome(one.name[0]!, own.id, one.name))

const setUp = (start: PaperEntry[], readPaperFile: ReadPaperFile = readByName, enabled = true) => {
  let next = 100
  const newUuid = (): string => uuid(next++)
  const writes = vi.fn()
  return { writes, ...renderHook(({ draftId }: { draftId: string }) => {
    const [entries, setEntries] = useState(start)
    const onEntries = useCallback((change: (entries: PaperEntry[]) => PaperEntry[]) => { writes(); setEntries(change) }, [])
    const [stored, setStored] = useState<{ entries: PaperEntry[]; raw: unknown[] }>({ entries: start, raw: start.map(rawOf) })
    if (stored.entries !== entries) setStored({ entries, raw: entries.map(rawOf) })
    return useReferencePapers({ enabled, draftId, stored: stored.raw, onEntries, limits, readPaperFile, now, newUuid })
  }, { initialProps: { draftId: 'one' } }) }
}
const rawOf = (one: PaperEntry): unknown => (one.kind === 'paper' ? one.paper : one.raw)
const names = (entries: readonly PaperEntry[]): (string | null)[] => entries.map((one) => (one.kind === 'paper' ? one.paper.name : one.name))

describe('useReferencePapers', () => {
  it.fails('adds files in the order chosen, and says which was refused and why', async () => {
    const { result } = setUp([])
    await act(() => result.current.add([file('b.pdf'), file('x.pdf'), file('a.pdf'), file('b-copy.pdf')]))
    expect(names(result.current.entries)).toEqual(['b.pdf', 'a.pdf'])
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'x.pdf', reason: 'damaged' },
      { kind: 'same_file', name: 'b-copy.pdf', existing: 'b.pdf' }])
    expect(result.current.loaded).toEqual(new Set(result.current.entries.map((one) => one.key)))
    expect(result.current.reading).toEqual([])
  })

  it.fails('after a reload the text is not there until the same file is chosen again, and nothing is written', async () => {
    const stored = paper({ fingerprint: print('a'), unitCount: 1, unread: [], name: 'a.pdf' })
    const { result, writes } = setUp([entry(stored)])
    expect(result.current.loaded.size).toBe(0)
    await act(() => result.current.chooseAgain(stored.id, file('b.pdf')))
    expect(result.current.notices).toEqual([{ kind: 'other_file', name: 'b.pdf' }])
    expect(result.current.loaded.size).toBe(0)
    await act(() => result.current.chooseAgain(stored.id, file('a.pdf')))
    expect(result.current.loaded).toEqual(new Set([stored.id]))
    expect(writes).not.toHaveBeenCalled()
  })

  it.fails('a reading that ends after another draft was opened adds nothing', async () => {
    let finish: (value: PaperFileOutcome) => void = () => {}
    const slow: ReadPaperFile = () => new Promise((resolve) => { finish = resolve })
    const { result, rerender, writes } = setUp([], slow)
    let adding: Promise<void> = Promise.resolve()
    await act(async () => { adding = result.current.add([file('a.pdf')]); await Promise.resolve() })
    expect(result.current.reading).toEqual(['a.pdf'])
    rerender({ draftId: 'two' })
    await vi.waitFor(() => expect(result.current.reading).toEqual([]))
    await act(async () => { finish(outcome('a', uuid(5), 'a.pdf')); await adding })
    expect(writes).not.toHaveBeenCalled()
  })

  it.fails('with the switch off reads nothing and writes nothing', async () => {
    const reader = vi.fn(readByName)
    const { result, writes } = setUp([entry(paper())], reader, false)
    expect(result.current.entries).toEqual([])
    await act(() => result.current.add([file('a.pdf')]))
    expect(reader).not.toHaveBeenCalled()
    expect(writes).not.toHaveBeenCalled()
  })
})
