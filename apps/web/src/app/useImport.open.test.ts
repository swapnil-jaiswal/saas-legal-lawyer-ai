import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ImportResult } from '@arzi/core/export'
import { useImport } from './useImport'

const read = (text: string): ImportResult => ({ kind: 'txt', text, paragraphCount: 1, annexure: null, messageKey: 'imported' })
const file = (name: string): File => new File(['made-up'], name)

const setup = () => {
  const waiting: { resolve(r: ImportResult): void; reject(e: Error): void }[] = []
  const onKeep = vi.fn()
  const reader = {
    file: async () => ({ fileName: null, mime: null, bytes: new Uint8Array(1), pasted: null }),
    text: vi.fn(() => new Promise<ImportResult>((resolve, reject) => { waiting.push({ resolve, reject }) })),
  }
  return { ...renderHook(() => useImport({ onKeep, read: reader })), waiting, onKeep, reader }
}

describe('useImport: from the start of a read to the decision', () => {
  it('is open while a file is read, while it waits, and closed after Keep', async () => {
    const t = setup()
    expect(t.result.current.open).toBe(false)
    await act(async () => { t.result.current.onPick(file('a.txt')) })
    expect(t.result.current).toMatchObject({ open: true, pending: false, busy: true })
    await act(async () => { t.waiting[0]?.resolve(read('First text.')) })
    expect(t.result.current).toMatchObject({ open: true, pending: true, busy: false })
    act(() => t.result.current.onResolvePending(true))
    expect(t.result.current.open).toBe(false)
    expect(t.onKeep).toHaveBeenCalledTimes(1)
  })

  it('reads nothing else before the decision, and says why; the first text stays', async () => {
    const t = setup()
    await act(async () => { t.result.current.onPaste('First text.') })
    await act(async () => { t.waiting[0]?.resolve(read('First text.')) })
    await act(async () => { t.result.current.onPick(file('damaged.docx')) })
    await act(async () => { t.result.current.onPaste('Second text.') })
    expect(t.reader.text).toHaveBeenCalledTimes(1)
    expect(t.result.current.pending).toBe(true)
    expect(t.result.current.error).toMatch(/Keep or discard/)
    act(() => t.result.current.onResolvePending(true))
    expect(t.onKeep.mock.calls[0]?.[0]).toMatchObject({ text: 'First text.' })
    expect(t.result.current.error).toBeNull()
  })

  it('a read that fails leaves nothing open and can be tried again', async () => {
    const t = setup()
    await act(async () => { t.result.current.onPaste('One.') })
    await act(async () => { t.waiting[0]?.reject(new Error('made-up')) })
    expect(t.result.current).toMatchObject({ open: false, pending: false, busy: false })
    expect(t.result.current.error).not.toBeNull()
    await act(async () => { t.result.current.onPaste('Two.') })
    expect(t.reader.text).toHaveBeenCalledTimes(2)
  })
})
