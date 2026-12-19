// The single Dictate bar with the Hindi-by-sound switch on: the inserted text lands unchanged, and a box that
// has closed keeps the spoken words in the review bar with nothing lost. The microphone and relay client are fakes.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemo, useRef, useState } from 'react'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'
import { BoxDictation } from './BoxDictation'
import { harnessTree, resetSpeech, speech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Box = ({ closable = false }: { closable?: boolean }) => {
  const store = useMemo(() => createHindiSoundStore({ getItem: () => 'on', setItem: () => undefined }), [])
  const hindi = useHindiSound(store)
  const [value, setValue] = useState('pehle ')
  const [shown, setShown] = useState(true)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      {closable ? (
        <button type="button" onClick={() => setShown((now) => !now)}>
          {shown ? 'Close box' : 'Show box'}
        </button>
      ) : null}
      <span data-testid="hindi">{hindi.on ? 'on' : 'off'}</span>
      {shown ? (
        <>
          <textarea aria-label="Box" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="hindi-box" label="Box" />
        </>
      ) : null}
    </>
  )
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('the Dictate bar with Hindi by sound on', () => {
  it('inserts the dictated text unchanged while Hindi by sound is on', async () => {
    speech.autoText = 'namaste duniya'
    const view = render(harnessTree({ children: <Box /> }))
    expect(screen.getByTestId('hindi')).toHaveTextContent('on')
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(6, 6)
    fireEvent.select(box)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    const preview = screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement
    expect(preview.value).toBe('namaste duniya')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert into Box' }))
      await flush()
    })
    expect(box.value).toBe('pehle namaste duniya')
    expect(screen.queryByLabelText('Dictated text to check')).not.toBeInTheDocument()
    expect(view.container.textContent).not.toContain('नमस्ते')
  })

  it('keeps the preview when the box has closed meanwhile', async () => {
    speech.autoText = 'namaste duniya'
    render(harnessTree({ children: <Box closable /> }))
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(6, 6)
    fireEvent.select(box)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    const insert = screen.getByRole('button', { name: 'Insert into Box' })
    expect(insert).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Close box' }))
    expect(screen.queryByRole('textbox', { name: 'Box' })).not.toBeInTheDocument()
    // The spoken words stay in the review bar; Insert waits until the box is back on screen.
    expect((screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement).value).toBe('namaste duniya')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Insert into Box' })).toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    await act(async () => {
      await flush()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert into Box' }))
      await flush()
    })
    expect((screen.getByLabelText('Box') as HTMLTextAreaElement).value).toBe('pehle namaste duniya')
  })
})
