// "Try again" must open a register store that failed to open, not only read one that is open.
import { expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useCaseRegister } from './useCaseRegister'
it('Try again reopens a register store that failed to open', async () => {
  const openStore = vi.fn().mockRejectedValue(new Error('no'))
  const input = { deps: { openStore } as never, accountKey: 'a', email: null, caseId: 'c', drafts: [], now: () => '2026-01-01T00:00:00.000Z' }
  const { result } = renderHook(() => useCaseRegister(input))
  await waitFor(() => expect(result.current.error).not.toBeNull())
  await act(async () => { result.current.reload() })
  expect(openStore).toHaveBeenCalledTimes(2)
})
it('Try again shows the register once its store opens, and closes nothing twice', async () => {
  const store = { get: vi.fn().mockResolvedValue(null), all: vi.fn().mockResolvedValue([]), close: vi.fn() }
  const openStore = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(store)
  const input = { deps: { openStore } as never, accountKey: 'a', email: null, caseId: 'c', drafts: [], now: () => '2026-01-01T00:00:00.000Z' }
  const { result } = renderHook(() => useCaseRegister(input))
  await waitFor(() => expect(result.current.error).not.toBeNull())
  await act(async () => { result.current.reload() })
  await waitFor(() => expect(result.current.record).toBe('missing'))
  expect(result.current.error).toBeNull()
  await act(async () => { result.current.reload() })
  expect(openStore).toHaveBeenCalledTimes(2)
  expect(store.close).not.toHaveBeenCalled()
})
