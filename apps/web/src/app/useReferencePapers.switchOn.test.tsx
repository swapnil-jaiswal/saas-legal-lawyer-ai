// P1-4 HOOK. When the switch comes back on, the alert for a file dropped by the switch stays until it is cleared.
// Every option is made once, outside the render (worker rule 13).
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AT, paper, print, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReadPaperFile } from '../contractReferencePapers'
import { useReferencePapers } from './useReferencePapers'

const limits = { maxPages: 150, maxBytes: 1000 }
const now = (): string => AT
const stored: unknown[] = []
const file = (name: string): File => new File(['invented'], name)
// Each read waits until the test answers it. A name that starts with x can't be read, and is answered at once.
const held = () => {
  const answer: Record<string, () => void> = {}
  const reader: ReadPaperFile = (one, _limits, own) => new Promise((resolve) => {
    answer[one.name] = () => resolve({ ok: true, texts: new Map([[1, 'Invented words.']]),
      paper: paper({ id: own.id, name: one.name, fingerprint: print(one.name[0]!), unitCount: 1, unread: [] }) })
  })
  const readPaperFile: ReadPaperFile = (one, lim, own) => (one.name.startsWith('x')
    ? Promise.resolve({ ok: false as const, reason: 'damaged' as const }) : reader(one, lim, own))
  const ready = (name: string): Promise<void> => vi.waitFor(() => expect(answer[name]).toBeDefined())
  const send = (name: string): void => { answer[name]!(); delete answer[name] }
  return { readPaperFile, ready, send }
}

describe('useReferencePapers switch back on', () => {
  it('keeps the switched-off alert when the switch is back on, with the other alerts', async () => {
    const { readPaperFile, ready, send } = held()
    let next = 900
    const newUuid = (): string => uuid(next++)
    const onEntries = vi.fn()
    const { result, rerender } = renderHook(({ enabled }: { enabled: boolean }) =>
      useReferencePapers({ enabled, draftId: 'one', stored, onEntries, limits, readPaperFile, now, newUuid }),
    { initialProps: { enabled: true } })
    await act(() => result.current.add([file('x.pdf')]))
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'x.pdf', reason: 'damaged' }])
    let adding: Promise<void> = Promise.resolve()
    act(() => { adding = result.current.add([file('a.pdf')]) })
    await ready('a.pdf')
    rerender({ enabled: false })
    await act(async () => { send('a.pdf'); await adding })
    rerender({ enabled: true })
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'x.pdf', reason: 'damaged' },
      { kind: 'switched_off', name: 'a.pdf' }])
    expect(onEntries).not.toHaveBeenCalled()
  })
})
