// The Dictate row with the real button and the Hindi-by-sound switch on: the inserted text lands unchanged, and a
// box that has closed keeps the preview where it is with nothing lost.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemo, useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'
import { DICTATION_NOTICE_KEY } from './DictateButton'
import type { DictationRecorder, RecorderOptions } from './recorder'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'

const host = vi.hoisted(() => ({
  options: null as RecorderOptions | null,
}))

vi.mock('./browserRecorder', () => ({
  createBrowserRecorder: (options: RecorderOptions): DictationRecorder => {
    host.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: () => Promise.resolve(),
      stop: () => Promise.resolve(),
    }
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const okAnswer = (text: string) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday: 300 }),
})

const fetchImpl = vi.fn(async () => okAnswer('namaste duniya')) as unknown as typeof fetch

const emitPiece = async (): Promise<void> => {
  await act(async () => {
    host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
    await flush()
  })
}

const Harness = ({ closable = false }: { closable?: boolean }) => {
  const store = useMemo(() => createHindiSoundStore({ getItem: () => 'on', setItem: () => undefined }), [])
  const hindi = useHindiSound(store)
  const [value, setValue] = useState('pehle ')
  const [shown, setShown] = useState(true)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <UiLangProvider value="en">
      <BoxDictationProvider
        status={{ enabled: true, secondsLeftToday: 300 }}
        language="en"
        getIdToken={() => 'made-up-token'}
        relayBaseUrl="https://relay.example.test"
        accountKey="acct-1"
        fetchImpl={fetchImpl}
      >
        <button type="button" onClick={() => setShown(false)} hidden={!closable}>
          Close box
        </button>
        <span data-testid="hindi">{hindi.on ? 'on' : 'off'}</span>
        {shown ? (
          <textarea aria-label="Box" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
        ) : null}
        <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="hindi-box" />
      </BoxDictationProvider>
    </UiLangProvider>
  )
}

beforeEach(() => {
  host.options = null
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
})

describe('BoxDictation with the real button', () => {
  it('inserts the dictated text unchanged while Hindi by sound is on', async () => {
    const view = render(<Harness />)
    expect(screen.getByTestId('hindi')).toHaveTextContent('on')
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(6, 6)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    const preview = (await screen.findByLabelText('Text to check')) as HTMLTextAreaElement
    expect(preview.value).toBe('namaste duniya')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect(box.value).toBe('pehle namaste duniya')
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
    expect(view.container.textContent).not.toContain('नमस्ते')
  })

  it('keeps the preview when the box has closed meanwhile', async () => {
    render(<Harness closable />)
    const box = screen.getByRole('textbox', { name: 'Box' }) as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(6, 6)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    await emitPiece()
    const preview = (await screen.findByLabelText('Text to check')) as HTMLTextAreaElement
    expect(preview.value).toBe('namaste duniya')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      await flush()
    })
    expect(screen.getByRole('button', { name: 'Insert' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Close box' }))
    expect(screen.queryByRole('textbox', { name: 'Box' })).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect((screen.getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('namaste duniya')
  })
})
