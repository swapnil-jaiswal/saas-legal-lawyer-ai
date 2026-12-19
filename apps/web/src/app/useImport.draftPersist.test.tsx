// Review 40b item 1: read text that waits for Keep or Discard stays in the browser by draft id, so a workspace that
// mounts again for the same draft (Back or Forward across drafts) finds the same waiting import. Keep clears it,
// and another draft never sees it.
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportResult } from '@arzi/core/export'
import { forgetWaitingImport, useImport } from './useImport'

const read = (text: string): ImportResult => ({ kind: 'txt', text, paragraphCount: 1, annexure: null, messageKey: 'imported' })

// One stable reader and one stable callback, made once: a new reader on every render would restart the hook.
const reader = {
  file: async () => ({ fileName: null, mime: null, bytes: new Uint8Array(1), pasted: null }),
  text: async () => read('First text.'),
}
const onKeep = vi.fn()

afterEach(() => {
  cleanup()
  forgetWaitingImport('d-import')
  onKeep.mockClear()
})

describe('useImport: waiting text is kept by draft id', () => {
  it('finds the waiting text again when the hook mounts again for the same draft, and Keep clears it', async () => {
    const first = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-import' }))
    await act(async () => {
      first.result.current.onPaste('First text.')
    })
    expect(first.result.current.pending).toBe(true)
    first.unmount()

    const second = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-import' }))
    expect(second.result.current.pending).toBe(true)
    act(() => second.result.current.onResolvePending(true))
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(second.result.current.pending).toBe(false)
    second.unmount()

    const third = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-import' }))
    expect(third.result.current.pending).toBe(false)
  })

  it('keeps another draft apart, and Discard clears the waiting text too', async () => {
    const one = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-import' }))
    await act(async () => {
      one.result.current.onPaste('First text.')
    })
    const other = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-other' }))
    expect(other.result.current.pending).toBe(false)
    act(() => one.result.current.onResolvePending(false))
    one.unmount()
    const again = renderHook(() => useImport({ onKeep, read: reader, draftId: 'd-import' }))
    expect(again.result.current.pending).toBe(false)
  })
})
