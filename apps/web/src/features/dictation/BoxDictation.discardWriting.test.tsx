// Discard pressed while earlier words are still being written must not leave the next recording without a Stop.
import { act, cleanup, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoxDictation } from './BoxDictation'
import { barNow, clickNamed, emitPiece, focusBox, harnessTree, ok, reply, resetSpeech, speech } from './barTestKit'
import { DICTATION_NOTICE_KEY } from './dictationText'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Box = () => {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState('')
  return (
    <>
      <textarea aria-label="Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact:1" label="Fact 1" />
    </>
  )
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
})
afterEach(cleanup)

describe('Discard while the last words are still being written', () => {
  it('keeps Stop working for the next recording, and an old late answer does not end its screen', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('Fact 1')
    await clickNamed('Dictate')
    await emitPiece()
    await clickNamed('Stop')
    expect(barNow().phase).toBe('writing')
    await act(async () => barNow().discard())
    await clickNamed('Dictate')
    expect(barNow().phase).toBe('listening')

    await reply(0, ok('old words'))
    expect(barNow().phase).toBe('listening')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

    const stops = speech.stopCount
    await clickNamed('Stop')
    expect(speech.stopCount).toBe(stops + 1)
    expect(barNow().phase).not.toBe('listening')
  })

  it('stops the next recording even while the old answer has not come', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('Fact 1')
    await clickNamed('Dictate')
    await emitPiece()
    await clickNamed('Stop')
    await act(async () => barNow().discard())
    await clickNamed('Dictate')
    const stops = speech.stopCount
    await clickNamed('Stop')
    expect(speech.stopCount).toBe(stops + 1)
    expect(barNow().phase).not.toBe('listening')
  })
})

describe('Insert after dictation is switched off with words still on their way', () => {
  it('waits for them instead of writing without them', async () => {
    const view = render(harnessTree({ children: <Box /> }))
    focusBox('Fact 1')
    await clickNamed('Dictate')
    await emitPiece()
    await reply(0, ok('first words'))
    await emitPiece()
    await act(async () => {
      view.rerender(harnessTree({ status: { enabled: false, secondsLeftToday: 0 }, children: <Box /> }))
    })
    expect(barNow().phase).toBe('review')
    expect(barNow().canInsert).toBe(false)
    await act(async () => barNow().insert())
    await reply(1, ok('last words'))
    expect(barNow().canInsert).toBe(true)
    await act(async () => barNow().insert())
    expect((screen.getByLabelText('Fact 1') as HTMLTextAreaElement).value).toBe('first words last words')
  })
})

describe('Discard while a missing part is being tried again', () => {
  it('leaves the next recording on screen when the old retry answers', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('Fact 1')
    await clickNamed('Dictate')
    await emitPiece()
    await clickNamed('Stop')
    await reply(0, { ok: false, error: 'timed_out' })
    const gap = barNow().gaps[0]!
    await act(async () => barNow().retry(gap.id))
    await act(async () => barNow().discard())
    await clickNamed('Dictate')
    await reply(1, ok('old words'))
    expect(barNow().phase).toBe('listening')
    const stops = speech.stopCount
    await clickNamed('Stop')
    expect(speech.stopCount).toBe(stops + 1)
  })
})
