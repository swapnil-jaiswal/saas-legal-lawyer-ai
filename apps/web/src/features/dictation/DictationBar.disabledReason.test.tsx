// Opus M3: when Insert is held back because the target box is disabled, the review bar says why
// ("This box is unavailable right now."). The microphone and relay client are fakes; invented words only.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation } from './BoxDictation'
import { barNow, harnessTree, resetSpeech, speech } from './barTestKit'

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
      <button
        type="button"
        onClick={() => setDisabled((now) => !now)}
      >
        {disabled ? 'Enable box' : 'Disable box'}
      </button>
      <Box disabled={disabled} />
    </>
  )
}

const clickInAct = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('Insert held back on a disabled box', () => {
  it('says in the review bar why Insert is held back, and drops the reason when the box is enabled again', async () => {
    speech.autoText = 'kept words'
    render(harnessTree({ children: <Harness /> }))
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(box.value.length, box.value.length)
    fireEvent.select(box)
    await clickInAct('Dictate')
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 })
      await flush()
    })
    await clickInAct('Stop')

    const insert = screen.getByRole('button', { name: 'Insert into One' }) as HTMLButtonElement
    expect(insert.disabled).toBe(false)
    expect(screen.queryByText('This box is unavailable right now.')).toBeNull()

    await clickInAct('Disable box')
    expect(insert.disabled).toBe(true)
    expect(
      screen.getByText('This box is unavailable right now.', { selector: 'p.dictation-bar__error' }),
    ).toBeInTheDocument()
    expect(barNow().errorText).toBe('This box is unavailable right now.')

    await clickInAct('Enable box')
    expect(insert.disabled).toBe(false)
    expect(screen.queryByText('This box is unavailable right now.')).toBeNull()
  })

  it('speaks the reason in Hindi', async () => {
    speech.autoText = 'kept words'
    render(<UiLangProvider value="hi">{harnessTree({ uiLang: 'hi', children: <Harness /> })}</UiLangProvider>)
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(box.value.length, box.value.length)
    fireEvent.select(box)
    await clickInAct(/बोलकर लिखें/)
    await act(async () => {
      speech.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 })
      await flush()
    })
    await clickInAct(/रोकें/)
    await clickInAct('Disable box')
    expect(
      screen.getByText('यह बॉक्स अभी उपलब्ध नहीं है।', { selector: 'p.dictation-bar__error' }),
    ).toBeInTheDocument()
  })
})
