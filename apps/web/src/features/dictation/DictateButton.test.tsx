import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { RecorderStartError } from './recorder'
import type { DictationRecorder, RecorderOptions } from './recorder'
import { DICTATION_LANGUAGE_KEY, DICTATION_NOTICE_KEY, DictateButton } from './DictateButton'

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

const refusal = (status: number, code: string) => ({
  ok: false,
  status,
  statusText: 'refused',
  text: async () => JSON.stringify({ error: { code, message: 'invented' } }),
})

const makeProps = (fetchImpl: ReturnType<typeof vi.fn> = vi.fn(async () => okAnswer('first part'))) => ({
  status: { enabled: true, secondsLeftToday: 600 },
  language: 'en' as const,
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

  it('shows Recording, a timer, the minutes left today and Stop while recording', async () => {
    vi.useFakeTimers()
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    render(<DictateButton {...makeProps()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
      await flush()
    })
    const stop = screen.getByRole('button', { name: 'Stop' })
    expect(stop).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Recording')).toBeInTheDocument()
    expect(screen.getByText('10 minutes left today')).toBeInTheDocument()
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

  it('starts with the language of the draft, remembers the choice and sends it', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi.fn(async () => okAnswer('part'))
    const props = makeProps(fetchImpl)
    const first = render(<DictateButton {...props} language="hi" />)
    expect(screen.getByRole('radio', { name: 'Hindi (beta)' })).toBeChecked()

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Mixed' }))
    })
    expect(window.localStorage.getItem(DICTATION_LANGUAGE_KEY)).toBe('mix')
    first.unmount()

    render(<DictateButton {...props} language="en" />)
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeChecked()
    await startRecording()
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalled())
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(call[1].body)) as { language: string; audio: string }
    expect(body.language).toBe('mix')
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

  it('shows Stop and says it is waiting while the microphone is asked for, and can cancel', async () => {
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
    expect(stop).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for the microphone')
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeDisabled()

    await act(async () => {
      fireEvent.click(stop)
      await flush()
    })
    await act(async () => {
      resolveStart()
      await flush()
    })
    expect(host.stopCalls).toBe(1)
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')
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

  it('puts a retried middle part in its place and keeps the edits around it', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValueOnce(refusal(500, 'internal'))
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
    await screen.findByDisplayValue('good part last part')
    await stopRecording()

    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'good part CHECKED last part' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue('good part middle part CHECKED last part'),
    )
    expect(props.onInsert).not.toHaveBeenCalled()
  })

  it('puts a retried middle part after text typed at the front of the preview', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValueOnce(refusal(500, 'internal'))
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
    await screen.findByDisplayValue('good part last part')
    await stopRecording()

    fireEvent.change(screen.getByLabelText('Text to check'), { target: { value: 'NOTE good part last part' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue('NOTE good part middle part last part'),
    )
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

  it('puts a retried part in the nearest place when the words around it occur more than once', async () => {
    window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(okAnswer('good part', 290))
      .mockResolvedValueOnce(refusal(500, 'internal'))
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
    await screen.findByDisplayValue('good part last part')
    await stopRecording()

    fireEvent.change(screen.getByLabelText('Text to check'), {
      target: { value: 'first good part middle section; good part last part' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await flush()
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Text to check')).toHaveValue(
        'first good part middle section; good part middle part last part',
      ),
    )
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
})
