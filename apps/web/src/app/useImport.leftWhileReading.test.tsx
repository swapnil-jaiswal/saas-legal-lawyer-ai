// The advocate may go to another draft while a file is still being read, and come back before the read ends. The panel
// he comes back to must know the read is running and take its result: otherwise it looks idle, nothing holds the
// download, and a second paste can take the place of the text the first read brings. Invented text only.
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportResult } from '@arzi/core/export'
import { forgetWaitingImport, useImport } from './useImport'

const read = (text: string): ImportResult => ({ kind: 'txt', text, paragraphCount: 1, annexure: null, messageKey: 'imported' })
const onKeep = vi.fn()

const slowReader = () => {
  let finish: (result: ImportResult) => void = () => undefined
  let fail: (error: Error) => void = () => undefined
  const text = vi.fn(() => new Promise<ImportResult>((resolve, reject) => { finish = resolve; fail = reject }))
  return {
    reader: { file: async () => ({ fileName: null, mime: null, bytes: new Uint8Array(1), pasted: null }), text },
    text,
    finish: (result: ImportResult) => finish(result),
    fail: () => fail(new Error('x')),
  }
}

afterEach(() => {
  cleanup()
  forgetWaitingImport('d-slow')
  onKeep.mockClear()
})

describe('useImport: a read that is still running when the advocate comes back', () => {
  it('is shown as running, refuses a second read, and then waits for Keep or Discard', async () => {
    const slow = slowReader()
    const mount = () => renderHook(() => useImport({ onKeep, read: slow.reader, draftId: 'd-slow' }))
    const first = mount()
    await act(async () => { first.result.current.onPaste('First text.') })
    first.unmount()

    const second = mount()
    expect(second.result.current.busy).toBe(true)
    expect(second.result.current.open).toBe(true)
    await act(async () => { second.result.current.onPaste('Second text.') })
    expect(slow.text).toHaveBeenCalledTimes(1)

    await act(async () => { slow.finish(read('First text.')) })
    expect(second.result.current.busy).toBe(false)
    expect(second.result.current.pending).toBe(true)
    expect(second.result.current.lastResult?.text).toBe('First text.')
    act(() => second.result.current.onResolvePending(true))
    expect(onKeep).toHaveBeenCalledWith(read('First text.'))
  })

  it('says so when that read then fails', async () => {
    const slow = slowReader()
    const mount = () => renderHook(() => useImport({ onKeep, read: slow.reader, draftId: 'd-slow' }))
    const first = mount()
    await act(async () => { first.result.current.onPaste('First text.') })
    first.unmount()
    const second = mount()
    await act(async () => { slow.fail() })
    expect(second.result.current.busy).toBe(false)
    expect(second.result.current.error).not.toBeNull()
  })

  it('does not stay busy when the read ends while the panel is just being opened', async () => {
    const slow = slowReader()
    const first = renderHook(() => useImport({ onKeep, read: slow.reader, draftId: 'd-slow' }))
    await act(async () => { first.result.current.onPaste('First text.') })
    first.unmount()
    // The first state is taken, then the draft's entry is gone before the panel's effect runs.
    const second = renderHook(() => {
      const state = useImport({ onKeep, read: slow.reader, draftId: 'd-slow' })
      forgetWaitingImport('d-slow')
      return state
    })
    await act(async () => { slow.finish(read('First text.')) })
    expect(second.result.current.busy).toBe(false)
  })
})
