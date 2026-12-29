// A microphone lost mid-recording stops the recording, keeps the words already sent and says plainly that the
// microphone was lost (English and Hindi). The recorder turns a stubbed MediaStreamTrack "ended" event into
// onStop('microphone_lost') (recorder.test.ts), so the bar tests feed that stop reason to the hook. Invented words only.
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useRef, useState } from 'react'
import { translate } from '@arzi/core/i18n'
import { BoxDictation } from './BoxDictation'
import { barNow, clickNamed, emitPiece, flush, focusBox, harnessTree, headerButton, reply, resetSpeech, speech, startFromHeader } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const MIC_LOST = 'The microphone was lost. Check it, then press Dictate again.'

const Box = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea aria-label="box-Facts" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="facts" label="Facts" />
    </>
  )
}

const micLost = async (): Promise<void> => {
  await act(async () => {
    speech.options?.onStop?.('microphone_lost')
    await flush()
  })
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('the bar when the microphone is lost mid-recording', () => {
  it('stops the recording, keeps the words already sent and says the microphone was lost', async () => {
    render(harnessTree({ children: <Box /> }))
    speech.autoText = 'the notice was served'
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    expect(barNow().phase).toBe('listening')
    expect(barNow().text).toBe('the notice was served')

    await micLost()

    expect(barNow().phase).toBe('review')
    expect(barNow().text).toBe('the notice was served')
    expect(barNow().errorKey).toBe('dictation.error.mic_lost')
    expect(barNow().errorText).toBe(MIC_LOST)
    const line = screen.getByText(MIC_LOST, { selector: 'p.dictation-bar__error' })
    expect(screen.getByRole('region', { name: 'Dictate' })).toContainElement(line)
    expect(headerButton('Dictate')).toBeTruthy()
  })

  it('shows the line in Hindi through the catalogue and clears it on Dictate', async () => {
    render(harnessTree({ uiLang: 'hi', children: <Box /> }))
    speech.autoText = 'the hearing is fixed'
    focusBox('box-Facts')
    await clickNamed('बोलकर लिखें')
    await emitPiece(4000)
    await micLost()

    const hindi = translate('hi', 'dictation.error.mic_lost')
    expect(hindi).not.toBe('dictation.error.mic_lost')
    expect(hindi).toMatch(/[\u0900-\u097F]/)
    expect(hindi).toContain('बोलकर लिखें')
    expect(barNow().errorText).toBe(hindi)
    expect(screen.getByText(hindi, { selector: 'p.dictation-bar__error' })).toBeTruthy()

    await clickNamed('बोलकर लिखें')
    expect(barNow().phase).toBe('listening')
    expect(screen.queryByText(hindi)).toBeNull()
  })

  it('says the microphone was lost instead of nothing heard when no words came back', async () => {
    render(harnessTree({ children: <Box /> }))
    speech.autoText = ''
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await micLost()

    expect(barNow().phase).toBe('error')
    expect(barNow().errorKey).toBe('dictation.error.mic_lost')
    expect(barNow().errorText).toBe(MIC_LOST)
  })

  it('shows no microphone line after dictation is switched off and back on', async () => {
    speech.autoText = ''
    const view = render(harnessTree({ children: <Box /> }))
    focusBox('box-Facts')
    await startFromHeader()
    await micLost()
    expect(barNow().phase).toBe('error')
    expect(barNow().errorKey).toBe('dictation.error.mic_lost')

    view.rerender(harnessTree({ status: { enabled: false, secondsLeftToday: 300 }, children: <Box /> }))
    await act(async () => {
      await flush()
    })
    expect(barNow().phase).toBe('idle')

    view.rerender(harnessTree({ children: <Box /> }))
    await act(async () => {
      await flush()
    })
    expect(barNow().phase).toBe('idle')
    expect(barNow().errorKey).toBeNull()
    expect(barNow().errorText).toBeNull()
    expect(screen.queryByText(MIC_LOST)).toBeNull()
  })

  it('shows the microphone-lost line as well when a piece failed', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'failed', secondsLeft: 290 })
    await micLost()

    expect(barNow().phase).toBe('review')
    expect(barNow().gaps).toHaveLength(1)
    expect(barNow().errorKey).toBe('dictation.error.mic_lost')
    expect(barNow().errorText).toBe(MIC_LOST)
    expect(screen.getByText(MIC_LOST, { selector: 'p.dictation-bar__error' })).toBeTruthy()
  })

  it('says the microphone was lost when a piece failed offline, and still offers Retry for that piece', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'offline', secondsLeft: 290 })
    await micLost()

    expect(barNow().phase).toBe('review')
    expect(barNow().gaps).toHaveLength(1)
    expect(barNow().gaps[0]!.retryable).toBe(true)
    expect(barNow().errorKey).toBe('dictation.error.mic_lost')
    expect(barNow().errorText).toBe(MIC_LOST)
    expect(screen.getByText(MIC_LOST, { selector: 'p.dictation-bar__error' })).toBeTruthy()
    expect(screen.queryByText(translate('en', 'dictation.error.offline'))).toBeNull()
    expect(screen.getByText('0:00–0:04 missing')).toBeTruthy()
    const retry = screen.getByRole('button', { name: 'Retry (counts again)' }) as HTMLButtonElement
    expect(retry.disabled).toBe(false)
  })

  it('keeps the register refusal sentence when the microphone is lost before it arrives', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await micLost()
    await reply(0, { ok: false, error: 'case_blocked', blockedMessage: 'Answer the first question.', secondsLeft: 290 })

    expect(barNow().errorText).toBe('Answer the first question.')
    expect(screen.getByText('Answer the first question.', { selector: 'p.dictation-bar__error' })).toBeTruthy()
  })

  it.each([
    ['signed_out', 'dictation.error.signed_out'],
    ['not_allowed', 'dictation.error.not_allowed'],
    ['paused', 'dictation.error.paused'],
    ['too_long', 'dictation.error.too_long'],
    ['not_configured', 'dictation.error.unavailable'],
  ] as const)('keeps the %s refusal sentence when the microphone is lost before it arrives', async (error, key) => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await micLost()
    await reply(0, { ok: false, error, secondsLeft: error === 'paused' ? 0 : 9 })

    expect(barNow().errorKey).toBe(key)
    expect(barNow().errorText).toBe(translate('en', key))
    expect(screen.getByText(translate('en', key), { selector: 'p.dictation-bar__error' })).toBeTruthy()
  })

  it.each(['offline', 'service_busy'] as const)(
    'still says the microphone was lost when a part failed %s before the loss',
    async (error) => {
      render(harnessTree({ children: <Box /> }))
      focusBox('box-Facts')
      await startFromHeader()
      await emitPiece(4000)
      await micLost()
      await reply(0, { ok: false, error, secondsLeft: 290 })

      expect(barNow().errorKey).toBe('dictation.error.mic_lost')
      expect(barNow().errorText).toBe(MIC_LOST)
    },
  )

  it('has the line in English and Hindi under dictation.error.mic_lost', () => {
    expect(translate('en', 'dictation.error.mic_lost')).toBe(MIC_LOST)
    const hindi = translate('hi', 'dictation.error.mic_lost')
    expect(hindi).not.toBe('dictation.error.mic_lost')
    expect(hindi).toMatch(/[\u0900-\u097F]/)
    expect(hindi).toContain('बोलकर लिखें')
  })
})
