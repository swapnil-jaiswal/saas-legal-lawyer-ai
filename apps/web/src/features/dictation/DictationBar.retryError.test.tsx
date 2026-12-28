// After Try again, the bar's error line says what the newest answer said, not what the first failure said.
// Recorder and client are fakes; invented words only.
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation } from './BoxDictation'
import { barNow, clickNamed, emitPiece, focusBox, flush, harnessTree, ok, reply, resetSpeech } from './barTestKit'
import type { DictationErrorKind } from './dictationClient'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Box = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea aria-label="box-Order note" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="diary:1:order" label="Order note" />
    </>
  )
}

const retryGap = async (gapId: number): Promise<void> => {
  await act(async () => {
    barNow().retry(gapId)
    await flush()
  })
}

/** One recording with a failed piece for each kind given, then Stop. */
const failedRecording = async (...kinds: DictationErrorKind[]): Promise<void> => {
  render(harnessTree({ children: <Box /> }))
  focusBox('box-Order note')
  await clickNamed('Dictate')
  for (let i = 0; i < kinds.length; i += 1) await emitPiece()
  for (const [i, error] of kinds.entries()) await reply(i, { ok: false, error })
  // A paused answer has already stopped the recording.
  if (kinds.includes('paused') === false) await clickNamed('Stop')
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('the error line after Try again', () => {
  it('names the new failure', async () => {
    await failedRecording('offline')
    expect(barNow().errorKey).toBe('dictation.error.offline')
    await retryGap(1)
    await reply(1, { ok: false, error: 'service_busy' })
    expect(barNow().errorKey).toBe('dictation.error.service_busy')
  })

  it('names the part still missing once the other is recovered', async () => {
    await failedRecording('offline', 'service_busy')
    await retryGap(1)
    await reply(2, ok('first phrase'))
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])
    expect(barNow().errorKey).toBe('dictation.error.service_busy')
  })

  it('no longer says the time is used up once the retried part has been written', async () => {
    await failedRecording('paused')
    expect(barNow().errorKey).toBe('dictation.error.paused')
    await retryGap(1)
    await reply(1, ok('first phrase'))
    expect(barNow().errorKey).toBeNull()
    expect(barNow().canInsert).toBe(true)
  })

  it('still says the time is used up when the retry is refused for it again', async () => {
    await failedRecording('paused')
    await retryGap(1)
    await reply(1, { ok: false, error: 'paused' })
    expect(barNow().errorKey).toBe('dictation.error.paused')
  })
})
