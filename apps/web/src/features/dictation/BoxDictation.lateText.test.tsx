// The single Dictate bar: a reply that arrives after the box left the screen stays in the review bar under the
// focused box's name and Insert waits until that same box returns. The microphone and relay client are fakes.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation } from './BoxDictation'
import { barNow, emitPiece, flush, harnessTree, reply, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Harness = ({ second }: { second?: boolean }) => {
  const [shown, setShown] = useState(true)
  const [value, setValue] = useState('Hello world')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  const otherRef = useRef<HTMLTextAreaElement | null>(null)
  const [other, setOther] = useState('Beta')
  return (
    <>
      <button type="button" onClick={() => setShown((now) => !now)}>
        {shown ? 'Hide box' : 'Show box'}
      </button>
      {shown ? (
        <>
          <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" />
        </>
      ) : null}
      {second === true ? (
        <>
          <textarea aria-label="box-Fact 2" ref={otherRef} value={other} onChange={(event) => setOther(event.target.value)} />
          <BoxDictation boxRef={otherRef} value={other} onChange={setOther} boxKey="fact-2" label="Fact 2" />
        </>
      ) : null}
    </>
  )
}

let view: ReturnType<typeof render> | null = null

/** Focus Fact 1 with the caret after 'Hello', press the header's Dictate and send one made-up piece. */
const startWithPendingReply = async (): Promise<void> => {
  const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
  fireEvent.focus(box)
  box.setSelectionRange(5, 5)
  fireEvent.select(box)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
  await emitPiece(5000)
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

describe('a late reply after the box left the screen', () => {
  it('shows up as the kept preview with Insert and Discard when the same boxKey returns', async () => {
    view = render(harnessTree({ children: <Harness /> }))
    await startWithPendingReply()
    await hideBox()
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    expect(speech.sends).toHaveLength(1)

    await reply(0, { ok: true, text: 'late words', secondsLeftToday: 280 })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    // The words wait in the review bar, named for Fact 1; Insert waits while the box is gone.
    const check = screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement
    expect(check.value).toBe('late words')
    await act(async () => {
      await flush()
    })
    expect(screen.getByRole('button', { name: 'Insert into Fact 1' })).toBeDisabled()

    await showBox()
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const insert = screen.getByRole('button', { name: 'Insert into Fact 1' })
    expect(insert).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy()
    fireEvent.click(insert)
    await act(async () => {
      await flush()
    })
    expect(returned.value).toBe('Hello late words world')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
  })

  it('shows the reply when the box returns and keeps the advocate\'s edit made after it lands (PR 47)', async () => {
    view = render(harnessTree({ children: <Harness /> }))

    // The box leaves the screen while the recording goes on (the bar owns the one recorder) and returns.
    await startWithPendingReply()
    expect(speech.sends).toHaveLength(1)
    await hideBox()
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    await showBox()
    // The piece is answered only now that the box is back: its words arrive after the return.
    await reply(0, { ok: true, text: 'late words', secondsLeftToday: 280 })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('late words')

    // The advocate edits the words in the bar; a newer piece arriving after the edit must not overwrite it.
    const preview = screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement
    fireEvent.change(preview, { target: { value: 'late words, checked by hand' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('late words, checked by hand')

    // Insert puts the advocate's edited text into the box, never the raw reply.
    fireEvent.click(screen.getByRole('button', { name: 'Insert into Fact 1' }))
    await act(async () => {
      await flush()
    })
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(box.value).toBe('Hello late words, checked by hand world')
  })

  it('keeps nothing when the late reply is empty', async () => {
    view = render(harnessTree({ children: <Harness /> }))
    await startWithPendingReply()
    await hideBox()

    await reply(0, { ok: true, text: '   ', secondsLeftToday: 280 })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    await showBox()
    expect(screen.getByLabelText('box-Fact 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()
  })

  it('never shows the late reply in another box key', async () => {
    view = render(harnessTree({ children: <Harness second /> }))
    await startWithPendingReply()
    await hideBox()

    await reply(0, { ok: true, text: 'late words', secondsLeftToday: 280 })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    // The reply belongs to Fact 1: the bar names Fact 1, and Fact 2 is never its target.
    expect(barNow().target?.label).toBe('Fact 1')
    const other = screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement
    expect(other.value).toBe('Beta')
    expect(screen.getByRole('button', { name: 'Insert into Fact 1' })).toBeDisabled()

    await showBox()
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('late words')
    fireEvent.click(screen.getByRole('button', { name: 'Insert into Fact 1' }))
    await act(async () => {
      await flush()
    })
    expect(returned.value).toBe('Hello late words world')
    expect(other.value).toBe('Beta')
  })
})
