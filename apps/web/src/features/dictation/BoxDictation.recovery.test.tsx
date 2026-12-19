// Draft-scoped recovery for dictation that left the screen while still in flight or refused with its sound:
// the guard stays raised during a detached Stop drain until the late reply arrives or fails, and failed parts
// with their sound survive unmount and remount so Try again still works.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'
import { DICTATION_NOTICE_KEY } from './DictateButton'
import type { DictationRecorder, RecorderOptions } from './recorder'

const host = vi.hoisted(() => ({
  options: null as RecorderOptions | null,
  stopImpl: (() => Promise.resolve()) as () => Promise<void>,
}))

vi.mock('./browserRecorder', () => ({
  createBrowserRecorder: (options: RecorderOptions): DictationRecorder => {
    host.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: () => Promise.resolve(),
      stop: () => host.stopImpl(),
    }
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const okAnswer = (text: string, secondsLeftToday = 280) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
})

const refusal = (status: number, code: string) => ({
  ok: false,
  status,
  statusText: 'refused',
  text: async () => JSON.stringify({ error: { code } }),
})

const getIdToken = (): string => 'made-up-token'

const Harness = ({ guardRef }: { guardRef?: { current: DictationDraftGuard | null } }) => {
  const [shown, setShown] = useState(true)
  const [value, setValue] = useState('Hello world')
  const [notice, setNotice] = useState(false)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <button type="button" onClick={() => setShown((now) => !now)}>
        {shown ? 'Hide box' : 'Show box'}
      </button>
      <button
        type="button"
        onClick={() => {
          // As the workspace's Close does: ask the draft's guard before leaving, without unmounting the box.
          const guard = guardRef?.current ?? null
          if (guard !== null && guard.hasPending()) {
            guard.stopRecording()
            setNotice(true)
            return
          }
          setNotice(false)
        }}
      >
        Back to drafts
      </button>
      {notice ? <p role="alert">Dictated text has not been put in the draft.</p> : null}
      {shown ? (
        <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      ) : null}
      {shown ? <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" /> : null}
    </>
  )
}

const provider = (
  guardRef: { current: DictationDraftGuard | null },
  fetchImpl: ReturnType<typeof vi.fn>,
  accountKey = 'acct-1',
) => (
  <UiLangProvider value="en">
    <BoxDictationProvider
      status={{ enabled: true, secondsLeftToday: 600 }}
      language="en"
      getIdToken={getIdToken}
      relayBaseUrl="https://relay.example.test"
      accountKey={accountKey}
      draftKey="draft-1"
      fetchImpl={fetchImpl as unknown as typeof fetch}
      guardRef={guardRef}
    >
      <Harness guardRef={guardRef} />
    </BoxDictationProvider>
  </UiLangProvider>
)

const rowOf = (box: HTMLTextAreaElement): HTMLElement => {
  const row = box.nextElementSibling
  if (row === null || !row.classList.contains('box-dictation')) throw new Error('no Dictate row after the box')
  return row as HTMLElement
}

const startRecording = async (): Promise<void> => {
  const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
  await act(async () => {
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    await flush()
  })
}

beforeEach(() => {
  host.options = null
  host.stopImpl = () => Promise.resolve()
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a detached Stop drain holds the draft guard', () => {
  it('reports pending after Stop and unmount until the late reply arrives', async () => {
    let releaseStop: (() => void) | null = null
    host.stopImpl = () =>
      new Promise<void>((resolve) => {
        releaseStop = resolve
      })
    let resolveFetch: (value: unknown) => void = () => undefined
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    render(provider(guardRef, fetchImpl))
    await startRecording()

    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    // The box leaves the screen while the recorder still owes its final piece.
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(true)

    // The final piece arrives and its reply is still on its way: the guard stays raised.
    await act(async () => {
      host.options?.onPiece({ bytes: new Uint8Array([7, 7, 7, 7]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      releaseStop?.()
      await flush()
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(guardRef.current?.hasPending()).toBe(true)

    // An empty late reply delivers nothing and frees the guard.
    await act(async () => {
      resolveFetch(okAnswer('   ', 250))
      await flush()
    })
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('forgets the detached drain on an account change or sign-out', async () => {
    host.stopImpl = () => new Promise<void>(() => undefined)
    const fetchImpl = vi.fn(() => new Promise(() => undefined))
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    const view = render(provider(guardRef, fetchImpl))
    await startRecording()
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(guardRef.current?.hasPending()).toBe(true)
    view.rerender(provider(guardRef, fetchImpl, 'acct-2'))
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})

describe('a failed part with its sound survives unmount and remount', () => {
  it('keeps the sound and Try again sends it once', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(okAnswer('second try', 270))
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    render(provider(guardRef, fetchImpl))
    await startRecording()
    const piece = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 }
    await act(async () => {
      host.options?.onPiece(piece)
      await flush()
    })
    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })

    // The box leaves the screen: the sound is kept by the provider and counts as pending.
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(Array.from(piece.bytes)).toEqual([1, 2, 3, 4])
    expect(guardRef.current?.hasPending()).toBe(true)

    // The box comes back: Try again is offered again, with the failed part shown in the preview.
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const row = rowOf(returned)
    expect(await within(row).findByText('One part could not be transcribed')).toBeTruthy()
    // The sound now lives only in the mounted box again, so the draft still counts as pending (third-review decision).
    expect(guardRef.current?.hasPending()).toBe(true)
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Try again' }))
      await flush()
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(within(row).getByLabelText('Text to check')).toHaveValue('second try')
    expect(Array.from(piece.bytes)).toEqual([0, 0, 0, 0])
    // The transcribed text now waits in the preview, so the draft is pending until it is inserted or discarded.
    expect(guardRef.current?.hasPending()).toBe(true)
  })

  it('lets explicit Discard drop the kept failed sound', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(refusal(503, 'dictation_service_busy'))
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    render(provider(guardRef, fetchImpl))
    await startRecording()
    const piece = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 }
    await act(async () => {
      host.options?.onPiece(piece)
      await flush()
    })
    expect(await screen.findByText('The speech service is busy. Try again in a little while.')).toBeInTheDocument()
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    fireEvent.click(within(card).getByRole('button', { name: 'Discard' }))
    expect(Array.from(piece.bytes)).toEqual([0, 0, 0, 0])
    expect(guardRef.current?.hasPending()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(within(rowOf(returned)).queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('clears the kept failed sound on an account change', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(refusal(500, 'internal'))
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    const view = render(provider(guardRef, fetchImpl))
    await startRecording()
    const piece = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 }
    await act(async () => {
      host.options?.onPiece(piece)
      await flush()
    })
    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(guardRef.current?.hasPending()).toBe(true)
    view.rerender(provider(guardRef, fetchImpl, 'acct-2'))
    expect(Array.from(piece.bytes)).toEqual([0, 0, 0, 0])
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})

// A retryable failed part holds its sound inside the mounted box until it is retried or left out. Its marker alone
// is not preview text, so the draft's guard must count it on its own or Close and opening another draft lose it.
describe('a retryable failed part still inside the mounted box holds the guard', () => {
  it('reports pending after Stop and shows the Close notice without unmounting the box', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(refusal(503, 'dictation_service_busy'))
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    render(provider(guardRef, fetchImpl))
    await startRecording()
    const piece = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 }
    await act(async () => {
      host.options?.onPiece(piece)
      await flush()
    })
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const row = rowOf(box)
    expect(await within(row).findByText('The speech service is busy. Try again in a little while.')).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })

    // The box stays mounted and its preview holds only the failed marker; the sound is still kept in the hook.
    expect(screen.getByLabelText('box-Fact 1')).toBeTruthy()
    expect(Array.from(piece.bytes)).toEqual([1, 2, 3, 4])
    expect(guardRef.current?.hasPending()).toBe(true)

    // Close asks first while the box is still on screen, and the box is not unmounted by the notice.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.getByLabelText('box-Fact 1')).toBeTruthy()

    // Leaving the failed part out lets its sound go and lowers the guard.
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Leave it out' }))
      await flush()
    })
    expect(Array.from(piece.bytes)).toEqual([0, 0, 0, 0])
    expect(guardRef.current?.hasPending()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })
})

// Old and new hook instances of the same box key can overlap while a detached drain is in flight; each mounted
// button owns its own drain token, so the old hook's "drained" never clears the new hook's debt.
describe('overlapping detached drains for one box key', () => {
  it('stays pending after the old reply lands until the new tail lands', async () => {
    const stops: Array<() => void> = []
    host.stopImpl = () =>
      new Promise<void>((resolve) => {
        stops.push(resolve)
      })
    let resolveOld: (value: unknown) => void = () => undefined
    let resolveNew: (value: unknown) => void = () => undefined
    let calls = 0
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          calls += 1
          if (calls === 1) resolveOld = resolve
          else resolveNew = resolve
        }),
    )
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    render(provider(guardRef, fetchImpl))
    await startRecording()
    const first = host.options
    const boxOne = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(boxOne)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    expect(stops).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)

    // The box unmounts while its final piece is still in flight.
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(guardRef.current?.hasPending()).toBe(true)

    // The box mounts again and stops a new recording before the old reply lands.
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    await startRecording()
    const second = host.options
    const boxTwo = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.click(within(rowOf(boxTwo)).getByRole('button', { name: 'Stop: Fact 1' }))
      await flush()
    })
    expect(stops).toHaveLength(2)
    // The second box leaves the screen too, so only the provider's drain entry holds the guard from here on.
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(true)

    // The old tail arrives and its empty reply ends the old hook's drain.
    await act(async () => {
      first?.onPiece({ bytes: new Uint8Array([5, 5, 5, 5]), mime: 'audio/webm;codecs=opus', durationMs: 4_000 })
      stops[0]?.()
      await flush()
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveOld(okAnswer('   ', 280))
      await flush()
    })
    // The old hook is done, but the new hook still owes its own tail: the key stays pending.
    expect(guardRef.current?.hasPending()).toBe(true)

    // The new tail arrives and its empty reply lets the guard go.
    await act(async () => {
      second?.onPiece({ bytes: new Uint8Array([6, 6, 6, 6]), mime: 'audio/webm;codecs=opus', durationMs: 4_000 })
      stops[1]?.()
      await flush()
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(guardRef.current?.hasPending()).toBe(true)
    await act(async () => {
      resolveNew(okAnswer('   ', 270))
      await flush()
    })
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})
