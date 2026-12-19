// Draft-scoped recovery with the single Dictate bar on: the guard stays raised while the microphone's last piece
// and its reply are still on their way after Stop, even when the box has left the screen; a failed part is a gap
// in the review bar that holds the guard until it is retried or dropped, and the sound is let go on Discard and on
// an account change. The microphone and relay client are fakes.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { DictationDraftGuard } from './BoxDictation'
import { BoxDictation } from './BoxDictation'
import { emitPiece, flush, harnessTree, reply, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

type GuardRef = RefObject<DictationDraftGuard | null>

const Harness = ({ guardRef }: { guardRef: GuardRef }) => {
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
          const guard = guardRef.current ?? null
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
        <>
          <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" />
        </>
      ) : null}
    </>
  )
}

let view: ReturnType<typeof render> | null = null

const tree = (guardRef: GuardRef, accountKey = 'acct-1') =>
  harnessTree({ guardRef, accountKey, children: <Harness guardRef={guardRef} /> })

const startRecording = async (): Promise<void> => {
  const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
  fireEvent.focus(box)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
}

const stopRecording = async (): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
}

const hideBox = async (): Promise<void> => {
  fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
  await act(async () => {
    await flush()
  })
}

const showBox = async (): Promise<void> => {
  fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
  await act(async () => {
    await flush()
  })
}

beforeEach(() => {
  resetSpeech()
  view = null
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  view?.unmount()
  resetSpeech()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a detached Stop drain holds the draft guard', () => {
  it('reports pending after Stop and unmount until the late reply arrives', async () => {
    let releaseStop: (() => void) | null = null
    speech.stopImpl = () =>
      new Promise<void>((resolve) => {
        releaseStop = resolve
      })
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await stopRecording()

    // The box leaves the screen while the recorder still owes its final piece.
    await hideBox()
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(true)

    // The final piece arrives and its reply is still on its way: the guard stays raised.
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([7, 7, 7, 7]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      releaseStop?.()
      await flush()
    })
    expect(speech.sends).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)

    // An empty late reply delivers nothing and frees the guard.
    await reply(0, { ok: true, text: '   ', secondsLeftToday: 250 })
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('forgets the detached drain on an account change or sign-out', async () => {
    speech.stopImpl = () => new Promise<void>(() => undefined)
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await stopRecording()
    await hideBox()
    expect(guardRef.current?.hasPending()).toBe(true)
    // A new account replaces the bar's inner provider under the new key: nothing of the old drain holds it.
    view.rerender(tree(guardRef as GuardRef, 'acct-2'))
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})

describe('a failed part holds the guard as a gap in the review bar', () => {
  it('keeps the gap across the box leaving and returning, and Retry sends the sound once more', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'offline' })
    await stopRecording()
    const gap = '0:00–0:04 missing'
    expect(await screen.findByText(gap)).toBeTruthy()
    expect(screen.getByLabelText('Dictated text to check')).toBeTruthy()

    // The box leaves the screen: the gap counts as pending and the bar names the box.
    await hideBox()
    expect(guardRef.current?.hasPending()).toBe(true)

    // The box comes back: the gap is still offered for a retry.
    await showBox()
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(returned.value).toBe('Hello world')
    expect(screen.getByText(gap)).toBeTruthy()
    expect(guardRef.current?.hasPending()).toBe(true)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry (counts again)' }))
      await flush()
    })
    expect(speech.sends).toHaveLength(2)
    await reply(1, { ok: true, text: 'second try', secondsLeftToday: 270 })
    await waitFor(() => expect(screen.queryByText(gap)).toBeNull())
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('second try')
    // The transcribed text now waits in the bar, so the draft is pending until it is inserted or discarded.
    expect(guardRef.current?.hasPending()).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Insert into Fact 1' }))
    await act(async () => {
      await flush()
    })
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toMatch(/second try/)
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('lets explicit Discard drop the failed part and frees the guard', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'service_busy' })
    await stopRecording()
    expect(await screen.findByText('0:00–0:04 missing')).toBeTruthy()
    expect(guardRef.current?.hasPending()).toBe(true)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
      await flush()
    })
    expect(screen.queryByText('0:00–0:04 missing')).toBeNull()
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(false)
    // Back in the box, no gap is left to retry.
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry (counts again)' })).toBeNull()
  })

  it('clears the failed part on an account change', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'offline' })
    await stopRecording()
    expect(await screen.findByText('0:00–0:04 missing')).toBeTruthy()
    await hideBox()
    expect(guardRef.current?.hasPending()).toBe(true)
    view.rerender(tree(guardRef as GuardRef, 'acct-2'))
    expect(screen.queryByText('0:00–0:04 missing')).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})

// A failed part inside the review bar is a gap, and a gap alone counts for the draft's guard: Close asks first
// while the box is still on screen, and dropping the gap lets the draft close.
describe('a gap in the review bar holds the guard while the box is on screen', () => {
  it('shows the Close notice and lets the draft go once the gap is dropped', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'service_busy' })
    await stopRecording()
    expect(await screen.findByText('0:00–0:04 missing')).toBeTruthy()
    expect(screen.getByLabelText('box-Fact 1')).toBeTruthy()
    expect(guardRef.current?.hasPending()).toBe(true)

    // Close asks first while the box is still on screen, and the box is not unmounted by the notice.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.getByText('Dictated text has not been put in the draft.')).toBeTruthy()
    expect(screen.getByLabelText('box-Fact 1')).toBeTruthy()

    // Leaving the failed part out lowers the guard.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Type instead' }))
      await flush()
    })
    expect(guardRef.current?.hasPending()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }))
    expect(screen.queryByText('Dictated text has not been put in the draft.')).toBeNull()
  })
})

// The bar owns one recorder: a Stop whose last piece is still owed holds the guard until that reply lands, and
// an empty reply frees it.
describe('a Stop tail still in flight holds the guard on its own', () => {
  it('stays pending until the tail reply lands, then lets the draft go', async () => {
    let releaseStop: (() => void) | null = null
    speech.stopImpl = () =>
      new Promise<void>((resolve) => {
        releaseStop = resolve
      })
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(tree(guardRef as GuardRef))
    await startRecording()
    await stopRecording()
    expect(guardRef.current?.hasPending()).toBe(true)

    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([5, 5, 5, 5]), mime: 'audio/webm;codecs=opus', durationMs: 4_000 })
      releaseStop?.()
      await flush()
    })
    expect(speech.sends).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)
    await act(async () => {
      await flush()
    })
    // Still pending while the reply is on its way.
    expect(guardRef.current?.hasPending()).toBe(true)

    await reply(0, { ok: true, text: '   ', secondsLeftToday: 260 })
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})
