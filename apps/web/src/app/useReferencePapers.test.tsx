// P1-4 HOOK. The hook's cases: a reading that ends late adds nothing, the switch off reads nothing, the list keeps its order.
// Every option is made once, outside the render (worker rule 13).
import { StrictMode, useCallback, useState } from 'react'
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

const setUp = (start: PaperEntry[], readPaperFile: ReadPaperFile = readByName, enabled = true, strict = false) => {
  let next = 100
  const newUuid = (): string => uuid(next++)
  const writes = vi.fn()
  return { writes, ...renderHook(({ draftId, enabled: on }: { draftId: string; enabled: boolean }) => {
    const [entries, setEntries] = useState(start)
    const onEntries = useCallback((change: (entries: PaperEntry[]) => PaperEntry[]) => { writes(); setEntries(change) }, [])
    const [stored, setStored] = useState<{ entries: PaperEntry[]; raw: unknown[] }>({ entries: start, raw: start.map(rawOf) })
    if (stored.entries !== entries) setStored({ entries, raw: entries.map(rawOf) })
    return useReferencePapers({ enabled: on, draftId, stored: stored.raw, onEntries, limits, readPaperFile, now, newUuid })
  }, { initialProps: { draftId: 'one', enabled }, wrapper: strict ? StrictMode : undefined }) }
}
const rawOf = (one: PaperEntry): unknown => (one.kind === 'paper' ? one.paper : one.raw)
const names = (entries: readonly PaperEntry[]): (string | null)[] => entries.map((one) => (one.kind === 'paper' ? one.paper.name : one.name))
// Each read waits until the test answers it, so an answer can come after the paper was changed. `units` is the page count read.
const held = () => {
  const answer: Record<string, (units: number) => void> = {}
  const refuse: Record<string, () => void> = {}
  const reader: ReadPaperFile = (one, _limits, own) => new Promise((resolve) => {
    refuse[one.name] = () => resolve({ ok: false, reason: 'damaged' })
    answer[one.name] = (units) => resolve({ ok: true, texts: new Map([[1, 'Invented words.']]),
      paper: paper({ id: own.id, name: one.name, fingerprint: print(one.name[0]!), unitCount: units, unread: [] }) })
  })
  const ready = (name: string): Promise<void> => vi.waitFor(() => expect(answer[name]).toBeDefined())
  const send = (name: string, units = 1): void => { answer[name]!(units); delete answer[name] }
  return { reader, ready, send, refuse: (name: string): void => refuse[name]!() }
}

describe('useReferencePapers', () => {
  it('adds files in the order chosen, and says which was refused and why', async () => {
    const { result } = setUp([])
    await act(() => result.current.add([file('b.pdf'), file('x.pdf'), file('a.pdf'), file('b-copy.pdf')]))
    expect(names(result.current.entries)).toEqual(['b.pdf', 'a.pdf'])
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'x.pdf', reason: 'damaged' },
      { kind: 'same_file', name: 'b-copy.pdf', existing: 'b.pdf' }])
    expect(result.current.loaded).toEqual(new Set(result.current.entries.map((one) => one.key)))
    expect(result.current.reading).toEqual([])
  })

  it('after a reload the text is not there until the same file is chosen again, and nothing is written', async () => {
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

  it('a reading that ends after another draft was opened adds nothing', async () => {
    let finish: (value: PaperFileOutcome) => void = () => {}
    const slow: ReadPaperFile = () => new Promise((resolve) => { finish = resolve })
    const { result, rerender, writes } = setUp([], slow)
    let adding: Promise<void> = Promise.resolve()
    await act(async () => { adding = result.current.add([file('a.pdf')]); await Promise.resolve() })
    expect(result.current.reading).toEqual(['a.pdf'])
    rerender({ draftId: 'two', enabled: true })
    await vi.waitFor(() => expect(result.current.reading).toEqual([]))
    await act(async () => { finish(outcome('a', uuid(5), 'a.pdf')); await adding })
    expect(writes).not.toHaveBeenCalled()
  })

  it('with the switch off reads nothing and writes nothing', async () => {
    const reader = vi.fn(readByName)
    const a = paper()
    const { result, writes } = setUp([entry(a)], reader, false)
    expect(result.current.entries).toEqual([])
    await act(() => result.current.add([file('a.pdf')]))
    await act(() => result.current.replace(a.id, file('a.pdf')))
    await act(() => result.current.chooseAgain(a.id, file('a.pdf')))
    act(() => result.current.remove(a.id))
    act(() => result.current.move(a.id, 1))
    act(() => result.current.acceptNewReading(a.id))
    expect(result.current.change(a.id, () => ({ ok: true, paper: a }))).toBeNull()
    expect(reader).not.toHaveBeenCalled()
    expect(writes).not.toHaveBeenCalled()
  })

  it('a late choice again for a paper removed meanwhile notices nothing and writes nothing', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result, writes } = setUp([entry(a)], reader)
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    act(() => result.current.remove(a.id))
    await act(async () => { send('a.pdf', 2); await choosing })
    expect(result.current.notices).toEqual([])
    expect(result.current.reading).toEqual([])
    expect(result.current.entries).toEqual([])
    expect(writes).toHaveBeenCalledTimes(1)
  })

  it('a late choice again after the paper was replaced notices nothing and keeps the new file loaded', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result } = setUp([entry(a)], reader)
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    await act(async () => { send('b.pdf'); await replacing })
    await act(async () => { send('a.pdf', 2); await choosing })
    expect(names(result.current.entries)).toEqual(['b.pdf'])
    expect(result.current.notices).toEqual([])
    expect(result.current.loaded).toEqual(new Set([a.id]))
  })

  it('of two replacements the one chosen last wins, though the earlier file is read after it', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result } = setUp([entry(a)], reader)
    let first: Promise<void> = Promise.resolve()
    act(() => { first = result.current.replace(a.id, file('c.pdf')) })
    await ready('c.pdf')
    let second: Promise<void> = Promise.resolve()
    act(() => { second = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    await act(async () => { send('b.pdf'); await second })
    await act(async () => { send('c.pdf'); await first })
    expect(names(result.current.entries)).toEqual(['b.pdf'])
    expect(result.current.reading).toEqual([])
  })

  it.each([['damaged file', true], ['good file', false]])('a good replacement is kept when a later one is refused, whichever is read first: the %s', async (_name, badFirst) => {
    const { reader, ready, send, refuse } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result } = setUp([entry(a)], reader)
    let good: Promise<void> = Promise.resolve()
    act(() => { good = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    let bad: Promise<void> = Promise.resolve()
    act(() => { bad = result.current.replace(a.id, file('x.pdf')) })
    await ready('x.pdf')
    const sendBad = async (): Promise<void> => { await act(async () => { refuse('x.pdf'); await bad }) }
    const sendGood = async (): Promise<void> => { await act(async () => { send('b.pdf'); await good }) }
    if (badFirst) { await sendBad(); await sendGood() } else { await sendGood(); await sendBad() }
    expect(names(result.current.entries)).toEqual(['b.pdf'])
    expect(result.current.notices).toMatchObject([{ kind: 'refused', name: 'x.pdf' }])
  })

  it('a waiting new reading is dropped when its paper was replaced, even if the old file comes back', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result, writes } = setUp([entry(a)], reader)
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    await act(async () => { send('a.pdf', 2); await choosing })
    expect(result.current.notices).toEqual([{ kind: 'read_differently', name: 'a.pdf', key: a.id }])
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    await act(async () => { send('b.pdf'); await replacing })
    act(() => { replacing = result.current.replace(a.id, file('a.pdf')) })
    await ready('a.pdf')
    await act(async () => { send('a.pdf'); await replacing })
    const before = writes.mock.calls.length
    act(() => result.current.acceptNewReading(a.id))
    expect(writes).toHaveBeenCalledTimes(before)
    expect(result.current.entries).toMatchObject([{ kind: 'paper', paper: { name: 'a.pdf', unitCount: 1 } }])
  })

  it('a paper counts as loaded only with the text of its present fingerprint', async () => {
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    let stored: unknown[] = [a]
    const h = renderHook(() => useReferencePapers({ enabled: true, draftId: 'one', stored, onEntries: () => {}, limits,
      readPaperFile: readByName, now, newUuid: () => uuid(9) }))
    await act(() => h.result.current.chooseAgain(a.id, file('a.pdf')))
    expect(h.result.current.loaded).toEqual(new Set([a.id]))
    stored = [{ ...a, fingerprint: print('b') }]
    h.rerender()
    expect(h.result.current.loaded.has(a.id)).toBe(false)
  })

  it('a reading that ends after the hook is unmounted writes nothing', async () => {
    const { reader, ready, send } = held()
    const { result, unmount, writes } = setUp([], reader)
    let adding: Promise<void> = Promise.resolve()
    act(() => { adding = result.current.add([file('a.pdf')]) })
    await ready('a.pdf')
    unmount()
    await act(async () => { send('a.pdf'); await adding })
    expect(writes).not.toHaveBeenCalled()
  })

  it('under StrictMode, where effects run twice, a reading still adds its paper', async () => {
    const { result, writes } = setUp([], readByName, true, true)
    await act(() => result.current.add([file('a.pdf')]))
    expect(names(result.current.entries)).toEqual(['a.pdf'])
    expect(writes).toHaveBeenCalledTimes(1)
  })

  // M2 repair (fable): a file being read when only the switch flips is not dropped without a word: every chosen
  // file not added is named in a notice, which goes when the switch is back on (see useReferencePapers.switchOn.test.tsx).
  it('names every chosen file dropped when the switch flips off during the read, and keeps them once the switch is on', async () => {
    const { reader, ready, send } = held()
    const { result, rerender, writes } = setUp([], reader)
    let adding: Promise<void> = Promise.resolve()
    act(() => { adding = result.current.add([file('a.pdf'), file('b.pdf'), file('c.pdf')]) })
    await ready('a.pdf')
    rerender({ draftId: 'one', enabled: false })
    expect(result.current.reading).toEqual([])
    await act(async () => { send('a.pdf'); await adding })
    expect(writes).not.toHaveBeenCalled()
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual([{ kind: 'switched_off', name: 'a.pdf' }, { kind: 'switched_off', name: 'b.pdf' },
      { kind: 'switched_off', name: 'c.pdf' }])
  })

  it('keeps the names of a replacement or a choice again dropped when the switch flips off during the read', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result, rerender, writes } = setUp([entry(a)], reader)
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    rerender({ draftId: 'one', enabled: false })
    await act(async () => { send('b.pdf'); await replacing })
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual([{ kind: 'switched_off', name: 'b.pdf' }])
    rerender({ draftId: 'one', enabled: false })
    rerender({ draftId: 'one', enabled: true })
    let choosing: Promise<void> = Promise.resolve()
    act(() => { choosing = result.current.chooseAgain(a.id, file('a.pdf')) })
    await ready('a.pdf')
    rerender({ draftId: 'one', enabled: false })
    await act(async () => { send('a.pdf'); await choosing })
    rerender({ draftId: 'one', enabled: true })
    expect(result.current.notices).toEqual([{ kind: 'switched_off', name: 'b.pdf' }, { kind: 'switched_off', name: 'a.pdf' }])
    expect(writes).not.toHaveBeenCalled()
  })

  // L4: a Replace whose paper was removed while the file was read says so instead of ending silently.
  it('names a replacement whose paper was removed meanwhile', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result, writes } = setUp([entry(a)], reader)
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    act(() => result.current.remove(a.id))
    await act(async () => { send('b.pdf'); await replacing })
    expect(result.current.notices).toEqual([{ kind: 'paper_removed', name: 'b.pdf' }])
    expect(result.current.entries).toEqual([])
    expect(writes).toHaveBeenCalledTimes(1)
  })

  it('an entry removed while its replacement is read is left alone, and the reading leaves the list', async () => {
    const { reader, ready, send } = held()
    const a = paper({ name: 'a.pdf', fingerprint: print('a'), unitCount: 1, unread: [] })
    const { result, writes } = setUp([entry(a)], reader)
    let replacing: Promise<void> = Promise.resolve()
    act(() => { replacing = result.current.replace(a.id, file('b.pdf')) })
    await ready('b.pdf')
    act(() => result.current.remove(a.id))
    await act(async () => { send('b.pdf'); await replacing })
    expect(result.current.entries).toEqual([])
    expect(result.current.reading).toEqual([])
    // L4 repair: the removed paper is named instead of the chosen file being dropped in silence.
    expect(result.current.notices).toEqual([{ kind: 'paper_removed', name: 'b.pdf' }])
    expect(writes).toHaveBeenCalledTimes(1)
  })
})
