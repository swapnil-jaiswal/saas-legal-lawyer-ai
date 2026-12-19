import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { RecorderStartError } from './recorder'
import type { DictationRecorder, RecorderOptions } from './recorder'
import { DICTATION_LANGUAGE_KEY, DICTATION_NOTICE_KEY, DictateButton, stripFailedMarkers } from './DictateButton'

const marker = (id: number, label = 'not transcribed'): string => `\uE000${label} #${id}\uE001`

const host = vi.hoisted(() => ({
  options: null as RecorderOptions | null,
  startImpl: (() => Promise.resolve()) as () => Promise<void>,
  stopImpl: (() => Promise.resolve()) as () => Promise<void>,
  startCalls: 0,
  stopCalls: 0,
}))

vi.mock('./browserRecorder', () => ({
  createBrowserRecorder: (options: RecorderOptions): DictationRecorder => {
    host.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: () => {
        host.startCalls += 1
        return host.startImpl()
      },
      stop: () => {
        host.stopCalls += 1
        return host.stopImpl()
      },
    }
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const okAnswer = (text: string, secondsLeftToday = 300) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
})

const refusal = (status: number, code: string, extra: Record<string, unknown> = {}) => ({
  ok: false,
  status,
  statusText: 'refused',
  text: async () => JSON.stringify({ error: { code, message: 'invented' }, ...extra }),
})

const makeProps = (fetchImpl: ReturnType<typeof vi.fn> = vi.fn(async () => okAnswer('first part'))) => ({
  status: { enabled: true, secondsLeftToday: 600 },
  onInsert: vi.fn(),
  getIdToken: () => 'made-up-token',
  relayBaseUrl: 'https://relay.example.test',
  fetchImpl: fetchImpl as unknown as typeof fetch,
})

const emitPiece = async (): Promise<void> => {
  await act(async () => {
    host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
    await flush()
  })
}

const stopRecording = async (): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    await flush()
  })
}

const startRecording = async (): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await flush()
  })
}

beforeEach(() => {
  host.options = null
  host.startImpl = () => Promise.resolve()
  host.stopImpl = () => Promise.resolve()
  host.startCalls = 0
  host.stopCalls = 0
  window.localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('DictateButton', () => {
  it('is hidden while dictation is off', () => {
    const props = makeProps()
    const { container } = render(<DictateButton {...props} status={{ enabled: false, secondsLeftToday: 0 }} />)
    expect(container.firstChild).toBeNull()
  })

  it('shows the first-use notice before the microphone is asked for and remembers it on this device', async () => {
    const props = makeProps()
    const first = render(<DictateButton {...props} />)
    await startRecording()
    expect(screen.getByText(/Your speech is sent in short parts through Arzi's server to Cloudflare's speech service/))
      .toBeInTheDocument()
    expect(host.options).toBeNull()
    expect(host.startCalls).toBe(0)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await flush()
    })
    expect(window.localStorage.getItem(DICTATION_NOTICE_KEY)).toBe('seen')
    expect(host.startCalls).toBe(1)
    expect(await screen.findByText('Recording')).toBeInTheDocument()
    first.unmount()

    const second = render(<DictateButton {...props} />)
    await startRecording()
    expect(screen.queryByRole('group', { name: 'Before you start' })).not.toBeInTheDocument()
    expect(host.startCalls).toBe(2)
    second.unmount()
  })

  it('shows the minutes left beside the button before and while recording, with Recording, a timer and Stop', async () => {
    vi.useFakeTimers()
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    render(<DictateButton {...makeProps()} />)
    // Decision: the minutes left today now stand beside the Dictate button, not in the home-page usage meter.
    expect(screen.getByText('Dictation: 10 min left today')).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    const stop = screen.getByRole('button', { name: 'Stop' })
    expect(stop).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Recording')
    expect(screen.getByRole('status')).not.toHaveTextContent('0:00')
    expect(screen.getByText('Dictation: 10 min left today')).toBeInTheDocument()
    expect(screen.getByText('0:00')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(3_000)
      await flush()
    })
    expect(screen.getByText('0:03')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(stop)
      await flush()
    })
    expect(host.stopCalls).toBe(1)
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('starts with the stored language, remembers the choice and sends it', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('part'))
    const props = makeProps(fetchImpl)
    const first = render(<DictateButton {...props} />)
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked()

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Mixed' }))
    })
    expect(window.localStorage.getItem(DICTATION_LANGUAGE_KEY)).toBe('mix')
    first.unmount()

    render(<DictateButton {...props} />)
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeChecked()
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalled())
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(call[1].body)) as { language: string; audio: string }
    expect(body.language).toBe('mix')
  })

  it('uses a controlled language and draws no per-button language fieldset', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('part'))
    render(<DictateButton {...makeProps(fetchImpl)} language="hi" />)
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalled())
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(call[1].body)) as { language: string }
    expect(body.language).toBe('hi')
  })

  it('shares the first-use notice through controlled props', async () => {
    const onNoticeAccepted = vi.fn()
    const props = makeProps()
    const view = render(
      <DictateButton {...props} noticeAccepted={false} onNoticeAccepted={onNoticeAccepted} />,
    )
    await startRecording()
    expect(screen.getByRole('group', { name: 'Before you start' })).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await flush()
    })
    expect(onNoticeAccepted).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem(DICTATION_NOTICE_KEY)).toBeNull()
    expect(host.startCalls).toBe(1)

    view.unmount()
    render(<DictateButton {...makeProps()} noticeAccepted />)
    await startRecording()
    expect(screen.queryByRole('group', { name: 'Before you start' })).not.toBeInTheDocument()
    expect(host.startCalls).toBe(2)
  })

  it('names the box in the button and the preview heading', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    window.localStorage.setItem(DICTATION_LANGUAGE_KEY, 'en')
    render(<DictateButton {...makeProps()} language="en" label="Fact 3" />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate: Fact 3' }))
      await flush()
    })
    await emitPiece()
    expect(screen.getByRole('button', { name: 'Stop: Fact 3' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Preview for Fact 3' })).toBeInTheDocument()
  })

  it('asks canStart before the microphone and after Continue, and does nothing when false', async () => {
    const canStart = vi.fn(() => false)
    const props = makeProps()
    const view = render(<DictateButton {...props} canStart={canStart} />)
    await startRecording()
    expect(screen.getByRole('group', { name: 'Before you start' })).toBeInTheDocument()
    expect(host.startCalls).toBe(0)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await flush()
    })
    expect(canStart).toHaveBeenCalledTimes(1)
    expect(host.startCalls).toBe(0)
    expect(screen.getByRole('group', { name: 'Before you start' })).toBeInTheDocument()
    view.unmount()

    canStart.mockImplementation(() => true)
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    render(<DictateButton {...props} canStart={canStart} />)
    await startRecording()
    expect(canStart).toHaveBeenCalledTimes(2)
    expect(host.startCalls).toBe(1)
  })

  it('tells the caller while a recording holds the microphone and while text waits', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const onRecordingChange = vi.fn()
    const onPendingChange = vi.fn()
    render(<DictateButton {...makeProps()} onRecordingChange={onRecordingChange} onPendingChange={onPendingChange} />)
    await startRecording()
    expect(onRecordingChange).toHaveBeenLastCalledWith(true)
    expect(onPendingChange).not.toHaveBeenCalledWith(true)

    await emitPiece()
    expect(onPendingChange).toHaveBeenLastCalledWith(true)
    await stopRecording()
    expect(onRecordingChange).toHaveBeenLastCalledWith(false)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
      await flush()
    })
    expect(onPendingChange).toHaveBeenLastCalledWith(false)
  })

  it('treats text typed into the preview before any transcription as pending and keeps it', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const onPendingChange = vi.fn()
    render(<DictateButton {...makeProps()} onPendingChange={onPendingChange} />)
    await startRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'typed note' } })
    await stopRecording()
    expect(screen.getByLabelText('Text to check')).toHaveValue('typed note')
    expect(onPendingChange).toHaveBeenLastCalledWith(true)
  })

  it('says one minute in the singular and under a minute in words beside the button', () => {
    // Decision: whole minutes rounded down, matching the meter before it moved here; under sixty seconds is said
    // in words with no number in them.
    const one = render(<DictateButton {...makeProps()} secondsLeft={60} />)
    expect(screen.getByText('Dictation: 1 min left today')).toBeInTheDocument()
    one.unmount()
    render(<DictateButton {...makeProps()} secondsLeft={59} />)
    const line = screen.getByText('Dictation: less than a minute left today')
    expect(line).toBeInTheDocument()
    expect(line.textContent).not.toMatch(/\d/)
  })

  it('says the minutes left beside the button in Hindi', () => {
    const many = render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps()} secondsLeft={185} />
      </UiLangProvider>,
    )
    expect(screen.getByText('बोलकर लिखना: आज 3 मिनट शेष')).toBeInTheDocument()
    many.unmount()
    const one = render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps()} secondsLeft={60} />
      </UiLangProvider>,
    )
    expect(screen.getByText('बोलकर लिखना: आज 1 मिनट शेष')).toBeInTheDocument()
    one.unmount()
    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps()} secondsLeft={59} />
      </UiLangProvider>,
    )
    expect(screen.getByText('बोलकर लिखना: आज एक मिनट से कम शेष')).toBeInTheDocument()
  })

  it('uses a shared balance and reports every relay answer', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('first part', 75))
    const onSecondsLeft = vi.fn()
    render(<DictateButton {...makeProps(fetchImpl)} secondsLeft={125} onSecondsLeft={onSecondsLeft} />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    await startRecording()
    // Decision: the line reads whole minutes rounded down (125 seconds is 2 minutes, not 3).
    expect(screen.getByText('Dictation: 2 min left today')).toBeInTheDocument()
    await emitPiece()
    expect(onSecondsLeft).toHaveBeenCalledWith(75)
  })

  it('stops recording at once when a relay answer says no time is left', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('first part', 0))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(host.stopCalls).toBe(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Your time for dictation today is used up. Come back tomorrow.')
  })

  it('stops recording at once on a new stopSignal and keeps the preview', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const props = makeProps()
    const view = render(<DictateButton {...props} stopSignal={0} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')
    await act(async () => {
      view.rerender(<DictateButton {...props} stopSignal={1} />)
      await flush()
    })
    expect(host.stopCalls).toBe(1)
    expect(screen.getByLabelText('Text to check')).toHaveValue('first part')
  })

  it('announces text ready and stopped in the status line without reading the dictated text', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    render(<DictateButton {...makeProps()} />)
    await startRecording()
    expect(screen.getByRole('status')).toHaveTextContent('Recording')
    await emitPiece()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Text ready to check')
    expect(status).not.toHaveTextContent('first part')
    await stopRecording()
    expect(screen.getByRole('status')).toHaveTextContent('Recording stopped')
  })

  it('shows the text as it comes, lets it be edited, and inserts nothing by itself', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const props = makeProps()
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()

    const box = (await screen.findByLabelText('Text to check')) as HTMLTextAreaElement
    expect(box.value).toBe('first part')
    expect(screen.getByText('Check numbers, dates, sections and names.')).toBeInTheDocument()
    expect(props.onInsert).not.toHaveBeenCalled()

    await stopRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'first part, checked' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect(props.onInsert).toHaveBeenCalledWith('first part, checked')
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
  })

  it('disables Insert, Discard and the language choice while recording', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const props = makeProps()
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')
    expect(screen.getByRole('button', { name: 'Insert' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'English' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Hindi (beta)' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
    expect(props.onInsert).not.toHaveBeenCalled()

    await stopRecording()
    expect(screen.getByRole('button', { name: 'Insert' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeEnabled()
  })

  it('shows Stop and says it is waiting while the microphone is asked for, and cancels at once', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    let resolveStart: () => void = () => undefined
    host.startImpl = () => new Promise<void>((resolve) => {
      resolveStart = resolve
    })
    render(<DictateButton {...makeProps()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    const stop = screen.getByRole('button', { name: 'Stop' })
    expect(stop).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for the microphone')
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeDisabled()

    await act(async () => {
      fireEvent.click(stop)
      await flush()
    })
    // The pending request is cancelled at once, without waiting for the permission prompt to answer.
    expect(host.stopCalls).toBe(1)
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled()
    await act(async () => {
      resolveStart()
      await flush()
    })
    expect(host.stopCalls).toBe(1)
  })

  it('says it is waiting for the microphone in Hindi', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    let resolveStart: () => void = () => undefined
    host.startImpl = () => new Promise<void>((resolve) => {
      resolveStart = resolve
    })
    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps()} />
      </UiLangProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
      await flush()
    })
    expect(screen.getByRole('button', { name: 'रोकें' })).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent('माइक्रोफ़ोन की प्रतीक्षा हो रही है')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'रोकें' }))
      await flush()
    })
    await act(async () => {
      resolveStart()
      await flush()
    })
    expect(host.stopCalls).toBe(1)
  })

  it('marks a failed middle part where it belongs and puts the retry into its marker', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(okAnswer('last part', 280))
      .mockResolvedValueOnce(okAnswer('middle part', 275))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('good part')
    await emitPiece()
    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    expect(screen.getByLabelText('Text to check')).toHaveValue(`good part ${marker(2)}`)
    await emitPiece()
    await screen.findByDisplayValue(`good part ${marker(2)} last part`)
    await stopRecording()

    fireEvent.change(screen.getByLabelText('Text to check'), {
      target: { value: `good part CHECKED ${marker(2)} last part` },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue('good part CHECKED middle part last part'),
    )
    // A deliberate retry after the relay answered is sent as a new piece with a new id.
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = call[1] as RequestInit
      return (JSON.parse(String(init.body)) as { pieceId: string }).pieceId
    })
    expect(ids[1]).not.toBe(ids[3])
    expect(props.onInsert).not.toHaveBeenCalled()
  })

  it('puts a retried middle part after text typed at the front of the preview', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(okAnswer('last part', 280))
      .mockResolvedValueOnce(okAnswer('middle part', 275))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('good part')
    await emitPiece()
    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    await emitPiece()
    await screen.findByDisplayValue(`good part ${marker(2)} last part`)
    await stopRecording()

    fireEvent.change(screen.getByLabelText('Text to check'), {
      target: { value: `NOTE good part ${marker(2)} last part` },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue('NOTE good part middle part last part'),
    )
  })

  it('tracks two failed pieces separately and leaves out only the one asked', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findAllByText('One part could not be transcribed')).toHaveLength(1)
    await emitPiece()
    await waitFor(() => expect(screen.getAllByText('One part could not be transcribed')).toHaveLength(2))
    await stopRecording()
    expect(screen.getByLabelText('Text to check')).toHaveValue(`${marker(1)} ${marker(2)}`)

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Leave it out' })[0] as HTMLElement)
      await flush()
    })
    expect(screen.getAllByText('One part could not be transcribed')).toHaveLength(1)
    expect(screen.getByLabelText('Text to check')).toHaveValue(marker(2))
  })

  it('stops the recording when dictation is turned off under the mounted button and keeps the text to check', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('first part'))
    const props = makeProps(fetchImpl)
    const view = render(<DictateButton {...props} accountKey="advocate-1" />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')

    await act(async () => {
      view.rerender(
        <DictateButton {...props} accountKey="advocate-1" status={{ enabled: false, secondsLeftToday: 0 }} />,
      )
      await flush()
    })
    expect(view.container.firstChild).not.toBeNull()
    expect(host.stopCalls).toBe(1)
    expect(screen.queryByRole('button', { name: 'Dictate' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()

    const box = screen.getByLabelText('Text to check') as HTMLTextAreaElement
    expect(box.value).toBe('first part')
    fireEvent.change(box, { target: { value: 'first part typed by the advocate' } })

    // A late piece takes no new sound and changes nothing.
    await emitPiece()
    expect(screen.getByLabelText('Text to check')).toHaveValue('first part typed by the advocate')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Insert' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeEnabled()

    // Dictation comes back: the edited text is still there, nothing typed was lost.
    await act(async () => {
      view.rerender(<DictateButton {...props} accountKey="advocate-1" />)
      await flush()
    })
    expect(screen.getByLabelText('Text to check')).toHaveValue('first part typed by the advocate')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect(props.onInsert).toHaveBeenCalledWith('first part typed by the advocate')
  })

  it('keeps the edited preview and continues after it when a new recording starts', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('first part', 290))
      .mockResolvedValueOnce(okAnswer('second part', 280))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')
    await stopRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'first part edited' } })

    await startRecording()
    await emitPiece()
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue('first part edited second part'),
    )
  })

  it('wipes the kept text only when the account changes or the advocate signs out', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('first part'))
    const props = makeProps(fetchImpl)
    const view = render(<DictateButton {...props} accountKey="advocate-1" />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')
    await stopRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'first part edited' } })

    await act(async () => {
      view.rerender(<DictateButton {...props} accountKey="advocate-2" />)
      await flush()
    })
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()

    // Kept while dictation is off, then dropped when the advocate signs out.
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('first part')
    await stopRecording()
    await act(async () => {
      view.rerender(
        <DictateButton {...props} accountKey="advocate-2" status={{ enabled: false, secondsLeftToday: 0 }} />,
      )
      await flush()
    })
    expect(screen.getByLabelText('Text to check')).toHaveValue('first part')
    await act(async () => {
      view.rerender(
        <DictateButton {...props} accountKey={null} status={{ enabled: false, secondsLeftToday: 0 }} />,
      )
      await flush()
    })
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
  })

  it('moves focus to Stop after Continue on the notice as soon as Stop is there', async () => {
    const props = makeProps()
    render(<DictateButton {...props} />)
    await startRecording()
    expect(screen.getByRole('group', { name: 'Before you start' })).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await flush()
    })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stop' }))
  })

  it('puts the notice in a labelled group, moves focus to its heading and back to Dictate on Cancel', async () => {
    const props = makeProps()
    render(<DictateButton {...props} />)
    const dictate = screen.getByRole('button', { name: 'Dictate' })
    await act(async () => {
      dictate.focus()
      fireEvent.click(dictate)
      await flush()
    })
    const notice = screen.getByRole('group', { name: 'Before you start' })
    expect(notice).toBeInTheDocument()
    const title = screen.getByText('Before you start')
    expect(document.activeElement).toBe(title)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      await flush()
    })
    expect(screen.queryByRole('group', { name: 'Before you start' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dictate' }))
  })

  it('shows no empty preview after a refused microphone', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    host.startImpl = () => Promise.reject(new RecorderStartError('mic_denied', 'no'))
    render(<DictateButton {...makeProps()} />)
    await startRecording()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The microphone is not allowed. Allow it for this page and try again.',
    )
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Discard' })).not.toBeInTheDocument()
  })

  it('discards the preview without inserting anything', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const props = makeProps()
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByLabelText('Text to check')
    await stopRecording()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
      await flush()
    })
    expect(props.onInsert).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
  })

  it('keeps the rest of the text and offers Try again and Leave it out for a failed part', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValue(refusal(500, 'internal'))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('good part')
    await emitPiece()

    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave it out' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled()

    await stopRecording()
    fetchImpl.mockResolvedValueOnce(okAnswer('second try', 285))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() => expect(screen.getByLabelText('Text to check')).toHaveValue('good part second try'))
    expect(screen.queryByText('One part could not be transcribed')).not.toBeInTheDocument()
  })

  it('leaves a failed part out and keeps the rest', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByText('One part could not be transcribed')).toBeInTheDocument()
    await stopRecording()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Leave it out' }))
      await flush()
    })
    expect(screen.queryByText('One part could not be transcribed')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
  })

  it('says a piece longer than what is left is not a spent day, in both languages', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(429, 'dictation_too_long', { secondsLeft: 12 }))
    const props = makeProps(fetchImpl)
    const view = render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent('That part was longer than the time left today.')
    expect(screen.queryByText('Your time for dictation today is used up. Come back tomorrow.')).not.toBeInTheDocument()
    view.unmount()

    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps(fetchImpl)} />
      </UiLangProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
      await flush()
    })
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent('वह हिस्सा आज बचे समय से लंबा था।')
  })

  it('says the speech service is busy in its own words, retryable and never paused, in both languages', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(refusal(503, 'dictation_service_busy', { retryable: true }))
      .mockResolvedValueOnce(okAnswer('second try', 295))
    const view = render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(
      await screen.findByText('The speech service is busy. Try again in a little while.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Your time for dictation today is used up. Come back tomorrow.')).not.toBeInTheDocument()
    await stopRecording()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() => expect(screen.getByLabelText('Text to check')).toHaveValue('second try'))
    view.unmount()

    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps(vi.fn(async () => refusal(503, 'dictation_service_busy')))} />
      </UiLangProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
      await flush()
    })
    await emitPiece()
    expect(await screen.findByText('बोलकर लिखने की सेवा अभी व्यस्त है। थोड़ी देर बाद दोबारा कोशिश करें।')).toBeInTheDocument()
  })

  it('says the account is not allowed when the relay refuses with 403', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(403, 'not_allowed'))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent('Dictation is not allowed for this account.')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('uses plain words for a refused microphone, no microphone, time used up and no connection', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')

    host.startImpl = () => Promise.reject(new RecorderStartError('mic_denied', 'no'))
    const first = render(<DictateButton {...makeProps()} />)
    await startRecording()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The microphone is not allowed. Allow it for this page and try again.',
    )
    first.unmount()

    host.startImpl = () => Promise.reject(new RecorderStartError('no_microphone', 'none'))
    const second = render(<DictateButton {...makeProps()} />)
    await startRecording()
    expect(await screen.findByRole('alert')).toHaveTextContent('No microphone was found on this device.')
    second.unmount()

    host.startImpl = () => Promise.resolve()
    const pausedFetch = vi.fn(async () => refusal(429, 'dictation_paused'))
    const third = render(<DictateButton {...makeProps(pausedFetch)} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your time for dictation today is used up. Come back tomorrow.',
    )
    third.unmount()

    const offlineFetch = vi.fn(async () => {
      throw new Error('no network')
    })
    const fourth = render(<DictateButton {...makeProps(offlineFetch)} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There is no connection. Check the internet and try again.',
    )
    fourth.unmount()
  })

  it('shows a charged part cannot be retried, keeps Leave it out and uses plain words', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(409, 'dictation_piece_charged'))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(
      await screen.findByText('This part was already charged, but its text could not be kept. Dictate it again.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave it out' })).toBeInTheDocument()
    await stopRecording()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Leave it out' }))
      await flush()
    })
    expect(screen.queryByLabelText('Text to check')).not.toBeInTheDocument()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('ties each failed marker to its part id, so deleting one marker never redirects another retry', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(refusal(500, 'internal'))
      .mockResolvedValueOnce(okAnswer('first fixed', 290))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(screen.getByLabelText('Text to check')).toHaveValue(marker(1)))
    await emitPiece()
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue(`${marker(1)} ${marker(2)}`),
    )
    await stopRecording()
    // The advocate deletes the first marker by hand.
    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: marker(2) } })
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0] as HTMLElement)
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue(`${marker(2)} first fixed`),
    )
    expect(screen.getAllByText('One part could not be transcribed')).toHaveLength(1)
  })

  it('removes markers on Insert without joining lines or touching other spacing', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(screen.getByLabelText('Text to check')).toHaveValue(marker(1)))
    await stopRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), {
      target: { value: `first line\nsecond ${marker(1)} part\nthird  spaced` },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect(props.onInsert).toHaveBeenCalledWith('first line\nsecond part\nthird  spaced')
  })

  it('writes the failed marker in Hindi when the interface is Hindi', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'))
    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps(fetchImpl)} />
      </UiLangProvider>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
      await flush()
    })
    await emitPiece()
    await waitFor(() => expect(screen.getByLabelText('जाँचने के लिए पाठ')).toHaveValue(marker(1, 'पाठ नहीं बना')))
  })

  it('reaches onPendingChange with every change of the preview text, including each new transcript', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('part', 290))
    const onPendingChange = vi.fn()
    render(<DictateButton {...makeProps(fetchImpl)} onPendingChange={onPendingChange} />)
    await startRecording()
    await emitPiece()
    await screen.findByDisplayValue('part')
    expect(onPendingChange).toHaveBeenLastCalledWith(true)
    onPendingChange.mockClear()
    await emitPiece()
    await screen.findByDisplayValue('part part')
    expect(onPendingChange).toHaveBeenCalledWith(true)
  })

  it('lets replies still on their way finish after unmount and hands their text on', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    let resolveFetch: (value: unknown) => void = () => undefined
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const onPendingChange = vi.fn()
    const view = render(
      <DictateButton {...makeProps(fetchImpl)} onPendingChange={onPendingChange} />,
    )
    await startRecording()
    await act(async () => {
      host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    expect(onPendingChange).not.toHaveBeenCalledWith(true)
    view.unmount()
    await act(async () => {
      resolveFetch(okAnswer('late text', 280))
      await flush()
    })
    expect(onPendingChange).toHaveBeenLastCalledWith(true, 'late text')
  })

  it('hands each late part on by itself, never the whole joined transcript', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const resolvers: ((value: unknown) => void)[] = []
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve)
        }),
    )
    const onPendingChange = vi.fn()
    const view = render(<DictateButton {...makeProps(fetchImpl)} onPendingChange={onPendingChange} />)
    await startRecording()
    await act(async () => {
      host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      host.options?.onPiece({ bytes: new Uint8Array([5, 6, 7, 8]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    view.unmount()
    await act(async () => {
      resolvers[0]?.(okAnswer('late one', 280))
      await flush()
    })
    expect(onPendingChange).toHaveBeenLastCalledWith(true, 'late one')
    await act(async () => {
      resolvers[1]?.(okAnswer('late two', 270))
      await flush()
    })
    expect(onPendingChange).toHaveBeenLastCalledWith(true, 'late two')
    expect(onPendingChange).not.toHaveBeenCalledWith(true, 'late one late two')
    expect(onPendingChange).toHaveBeenCalledTimes(2)
  })

  it('hands an empty late reply on as not pending with no text', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    let resolveFetch: (value: unknown) => void = () => undefined
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        }),
    )
    const onPendingChange = vi.fn()
    const view = render(
      <DictateButton {...makeProps(fetchImpl)} onPendingChange={onPendingChange} />,
    )
    await startRecording()
    await act(async () => {
      host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    view.unmount()
    await act(async () => {
      resolveFetch(okAnswer('   ', 280))
      await flush()
    })
    expect(onPendingChange).toHaveBeenLastCalledWith(false, '')
  })

  it('refuses a start with no seconds left before taking a slot and gives the slot back', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const canStart = vi.fn(() => true)
    const onRecordingChange = vi.fn()
    const props = makeProps()
    render(
      <DictateButton
        {...props}
        status={{ enabled: true, secondsLeftToday: 0 }}
        canStart={canStart}
        onRecordingChange={onRecordingChange}
      />,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    expect(canStart).not.toHaveBeenCalled()
    expect(host.startCalls).toBe(0)
    expect(onRecordingChange).toHaveBeenCalledWith(false)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your time for dictation today is used up. Come back tomorrow.',
    )
  })

  it('keeps the same piece id when a network failure is tried again', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn().mockRejectedValue(new Error('down'))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There is no connection. Check the internet and try again.',
    )
    await stopRecording()
    fetchImpl.mockResolvedValueOnce(okAnswer('back', 295))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await screen.findByDisplayValue('back')
    const ids = fetchImpl.mock.calls.map((call) => {
      const init = call[1] as RequestInit
      return (JSON.parse(String(init.body)) as { pieceId: string }).pieceId
    })
    expect(ids).toHaveLength(3)
    expect(ids[0]).toBe(ids[1])
    expect(ids[2]).toBe(ids[0])
  })

  it('keeps a waiting part as failed when the relay says signed out', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(401, 'unauthenticated'))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await act(async () => {
      host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      host.options?.onPiece({ bytes: new Uint8Array([5, 6, 7, 8]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
      await flush()
    })
    await waitFor(() => expect(screen.getAllByText('One part could not be transcribed')).toHaveLength(2))
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Leave it out' })).toHaveLength(2)
    expect(screen.getByLabelText('Text to check')).toHaveValue(`${marker(1)} ${marker(2)}`)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('speaks Hindi through the interface language', () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    render(
      <UiLangProvider value="hi">
        <DictateButton {...makeProps()} />
      </UiLangProvider>,
    )
    expect(screen.getByRole('button', { name: 'बोलकर लिखें' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'हिंदी (बीटा)' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'मिली-जुली' })).toBeInTheDocument()
  })

  it('strips only private-use failed markers, never the advocate\'s own bracketed text', () => {
    expect(stripFailedMarkers(`a ${marker(3)} b`)).toBe('a b')
    expect(stripFailedMarkers('a [Exhibit #4] b')).toBe('a [Exhibit #4] b')
    expect(stripFailedMarkers(`[Exhibit #4] ${marker(2, 'पाठ नहीं बना')} seen`)).toBe('[Exhibit #4] seen')
    expect(stripFailedMarkers('😀 [Exhibit #4]')).toBe('😀 [Exhibit #4]')
    expect(stripFailedMarkers('first line\nsecond [Exhibit #4]\nthird')).toBe('first line\nsecond [Exhibit #4]\nthird')
  })

  it('keeps the advocate\'s bracketed text on Insert while removing a failed marker', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(500, 'internal'))
    const props = makeProps(fetchImpl)
    render(<DictateButton {...props} />)
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(screen.getByLabelText('Text to check')).toHaveValue(marker(1)))
    await stopRecording()
    fireEvent.change(screen.getByLabelText('Text to check'), {
      target: { value: `See [Exhibit #4] ${marker(1)} now` },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
      await flush()
    })
    expect(props.onInsert).toHaveBeenCalledWith('See [Exhibit #4] now')
  })

  it('says a 200 with an unreadable body may have used its seconds and keeps Try again', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '{"text":"cut',
    }))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(
      await screen.findByText('Text did not arrive; this part may have used its seconds. Try again uses more.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave it out' })).toBeInTheDocument()
    expect(screen.queryByText('One part could not be transcribed')).not.toBeInTheDocument()
  })

  // SG4: BoxDictation clears its late list to [] when the box key changes (another draft or account) while the
  // same DictateButton stays mounted. The next late chunk must still be shown, after the earlier one, in its own preview.
  it('shows the next late chunk after the late list was cleared for a key change, keeping both in the right preview', () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const firstProps = makeProps()
    const secondProps = makeProps()
    const late = (first: readonly string[], second: readonly string[]) =>
      render(
        <>
          <DictateButton {...firstProps} label="Fact 1" lateTexts={first} />
          <DictateButton {...secondProps} label="Fact 2" lateTexts={second} />
        </>,
      )
    const view = late(['first late chunk'], ['other late chunk'])
    const previews = () => screen.getAllByLabelText('Text to check') as HTMLTextAreaElement[]
    expect(previews()[0]?.value).toBe('first late chunk')
    expect(previews()[1]?.value).toBe('other late chunk')

    // The box key changes: BoxDictation resets its late list to [] and the same child stays mounted.
    view.rerender(
      <>
        <DictateButton {...firstProps} label="Fact 1" lateTexts={[]} />
        <DictateButton {...secondProps} label="Fact 2" lateTexts={[]} />
      </>,
    )
    // Another late chunk arrives for each box under the new key.
    view.rerender(
      <>
        <DictateButton {...firstProps} label="Fact 1" lateTexts={['second late chunk']} />
        <DictateButton {...secondProps} label="Fact 2" lateTexts={['another late chunk']} />
      </>,
    )
    expect(previews()[0]?.value).toBe('first late chunk second late chunk')
    expect(previews()[1]?.value).toBe('other late chunk another late chunk')

    fireEvent.click(screen.getAllByRole('button', { name: 'Insert' })[0] as HTMLElement)
    expect(firstProps.onInsert).toHaveBeenCalledWith('first late chunk second late chunk')
    expect(secondProps.onInsert).not.toHaveBeenCalled()
  })

  it('says a part refused as too long cannot be tried again', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => refusal(400, 'bad_request'))
    render(<DictateButton {...makeProps(fetchImpl)} />)
    await startRecording()
    await emitPiece()
    expect(await screen.findByText('This part was too long to send. Dictate it again.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave it out' })).toBeInTheDocument()
  })
})
