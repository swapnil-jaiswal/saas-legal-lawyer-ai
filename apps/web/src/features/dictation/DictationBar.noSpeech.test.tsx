// A recording that heard nothing keeps the bar up with a visible error line, instead of going back to idle with no
// text, no review bar and no message (Firefox for Android). Recorder and client are fakes; invented words only.
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { translate } from '@arzi/core/i18n'
import { BoxDictation } from './BoxDictation'
import { barNow, emitPiece, focusBox, harnessTree, headerButton, resetSpeech, speech, startFromHeader, stopFromHeader } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const NO_SPEECH =
  'Nothing was heard. Check that the microphone is not muted or used by another app, then press Dictate to try again.'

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

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('the bar when a recording heard nothing', () => {
  it('shows the no-speech line where the other error lines go, and Dictate clears it', async () => {
    render(harnessTree({ children: <Box /> }))
    // Every piece comes back from the speech service with empty text.
    speech.autoText = ''
    focusBox('box-Facts')
    await startFromHeader()
    await emitPiece(4000)
    await emitPiece(4000)
    await stopFromHeader()

    expect(barNow().phase).toBe('error')
    expect(barNow().errorText).toBe(NO_SPEECH)
    // The same visible error line as the other failures, inside the bar, and the bar's polite status says it too.
    const line = screen.getByText(NO_SPEECH, { selector: 'p.dictation-bar__error' })
    expect(screen.getByRole('region', { name: 'Dictate' })).toContainElement(line)
    expect(screen.getAllByRole('status').some((node) => node.textContent === NO_SPEECH)).toBe(true)
    // Nothing to check or insert: no empty words' box under the line.
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()

    // Dictate starts a new recording as usual and the line goes.
    await startFromHeader()
    expect(barNow().phase).toBe('listening')
    expect(screen.queryByText(NO_SPEECH)).toBeNull()
    expect(headerButton('Stop')).toBeTruthy()
  })

  it('has the line in English and Hindi under dictation.error.no_speech', () => {
    expect(translate('en', 'dictation.error.no_speech')).toBe(NO_SPEECH)
    const hindi = translate('hi', 'dictation.error.no_speech')
    expect(hindi).not.toBe('dictation.error.no_speech')
    expect(hindi).toMatch(/[\u0900-\u097F]/)
    expect(hindi).toContain('बोलकर लिखें')
  })
})
