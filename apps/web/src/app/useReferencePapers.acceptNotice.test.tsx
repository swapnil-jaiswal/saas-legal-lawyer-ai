// P1-4 HOOK. Accepting a new reading removes the notice that asked for it, and no other notice.
// Every option is made once, outside the render (worker rule 13).
import { useCallback, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PaperEntry } from '@arzi/core/referencePapers/contract'
import { entry, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReadPaperFile } from '../contractReferencePapers'
import { useReferencePapers } from './useReferencePapers'

const limits = { maxPages: 150, maxBytes: 1000 }
const now = (): string => '2026-12-01T10:00:00.000Z'
const file = (name: string): File => new File(['invented'], name)
const rawOf = (one: PaperEntry): unknown => (one.kind === 'paper' ? one.paper : one.raw)
// Each read waits until the test answers it. `units` is the page count read.
const held = () => {
  const answer: Record<string, (units: number) => void> = {}
  const reader: ReadPaperFile = (one, _limits, own) => new Promise((resolve) => {
    answer[one.name] = (units) => resolve({ ok: true, texts: new Map([[1, 'Invented words.']]),
      paper: paper({ id: own.id, name: one.name, fingerprint: print(one.name[0]!), unitCount: units, unread: [] }) })
  })
  const ready = (name: string): Promise<void> => vi.waitFor(() => expect(answer[name]).toBeDefined())
  const send = (name: string, units = 1): void => { answer[name]!(units); delete answer[name] }
  return { reader, ready, send }
}

const setUp = (start: PaperEntry[], readPaperFile: ReadPaperFile) => {
  let next = 100
  const newUuid = (): string => uuid(next++)
  const writes = vi.fn()
  return { writes, ...renderHook(({ draftId }: { draftId: string }) => {
    const [entries, setEntries] = useState(start)
    const onEntries = useCallback((change: (entries: PaperEntry[]) => PaperEntry[]) => { writes(); setEntries(change) }, [])
    const [stored, setStored] = useState<{ entries: PaperEntry[]; raw: unknown[] }>({ entries: start, raw: start.map(rawOf) })
    if (stored.entries !== entries) setStored({ entries, raw: entries.map(rawOf) })
    return useReferencePapers({ enabled: true, draftId, stored: stored.raw, onEntries, limits, readPaperFile, now, newUuid })
  }, { initialProps: { draftId: 'one' } }) }
}

describe('useReferencePapers: accepting a new reading', () => {
  it('removes the notice of that paper and keeps the notice of the other paper', async () => {
    const { reader, ready, send } = held()
    const a = paper({ id: uuid(1), name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const b = paper({ id: uuid(2), name: 'b.pdf', fingerprint: print('b'), unitCount: 1, unread: [] })
    const { result } = setUp([entry(a), entry(b)], reader)
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(b.id, file('b.pdf')) })
    await ready('b.pdf')
    await act(async () => { send('b.pdf', 2); await choosing })
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    await act(async () => { send('a.pdf', 2); await choosing })
    expect(result.current.notices).toEqual([{ kind: 'read_differently', name: 'b.pdf', key: b.id },
      { kind: 'read_differently', name: 'a.pdf', key: a.id }])
    act(() => result.current.acceptNewReading(a.id))
    expect(result.current.notices).toEqual([{ kind: 'read_differently', name: 'b.pdf', key: b.id }])
    expect(result.current.entries).toMatchObject([{ kind: 'paper', paper: { name: 'a.pdf', unitCount: 2 } },
      { kind: 'paper', paper: { name: 'b.pdf', unitCount: 1 } }])
  })
  it('drops the notice of a paper when it is replaced or removed, so no button is left doing nothing', async () => {
    const { reader, ready, send } = held()
    const a = paper({ id: uuid(1), name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result } = setUp([entry(a)], reader)
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    await act(async () => { send('a.pdf', 2); await choosing })
    expect(result.current.notices).toEqual([{ kind: 'read_differently', name: 'a.pdf', key: a.id }])
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('c.pdf')) })
    await ready('c.pdf')
    await act(async () => { send('c.pdf', 1); await replacing })
    expect(result.current.notices).toEqual([])
    act(() => { choosing = result.current.chooseAgain(a.id, file('c.pdf')) })
    await ready('c.pdf')
    await act(async () => { send('c.pdf', 2); await choosing })
    expect(result.current.notices).toEqual([{ kind: 'read_differently', name: 'c.pdf', key: a.id }])
    act(() => result.current.remove(a.id))
    expect(result.current.notices).toEqual([])
  })
})
