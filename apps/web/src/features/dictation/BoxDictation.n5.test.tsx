// When the focused box is disabled, the review bar's Insert is disabled until the box is enabled again; the box's
// own disabled state is React's, never restored later by the bar. The microphone and relay client are fakes.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation } from './BoxDictation'
import { harnessTree, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const Box = ({ disabled }: { disabled: boolean }) => {
  const [value, setValue] = useState('Hello world')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea
        aria-label="box-One"
        ref={ref}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
      />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="one" label="One" disabled={disabled} />
    </>
  )
}

const Harness = () => {
  const [disabled, setDisabled] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setDisabled((now) => !now)}>
        {disabled ? 'Enable box' : 'Disable box'}
      </button>
      <Box disabled={disabled} />
    </>
  )
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Insert on a disabled box', () => {
  it('holds Insert back while the focused box is disabled and lets it go when the box is enabled again', async () => {
    speech.autoText = 'kept words'
    render(harnessTree({ children: <Harness /> }))

    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(box.value.length, box.value.length)
    fireEvent.select(box)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 })
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    const insert = screen.getByRole('button', { name: 'Insert into One' }) as HTMLButtonElement
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('kept words')
    expect(insert.disabled).toBe(false)

    // The target box becomes disabled: Insert is held back with the words still in the bar.
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    await act(async () => {
      await flush()
    })
    expect(insert.disabled).toBe(true)
    expect(box.disabled).toBe(true)

    // The box is enabled again: the box and Insert follow React's own state, nothing is left disabled behind.
    fireEvent.click(screen.getByRole('button', { name: 'Enable box' }))
    await act(async () => {
      await flush()
    })
    expect(box.disabled).toBe(false)
    expect(insert.disabled).toBe(false)
    fireEvent.click(insert)
    await act(async () => {
      await flush()
    })
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world kept words')
  })
})
