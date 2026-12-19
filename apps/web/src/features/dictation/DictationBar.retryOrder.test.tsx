// M2: a retried piece goes back where its gap was, not after pieces that arrived while the gap was open.
// When the review text before the saved spot changed, the recovered text is added at the end instead.
// Recorder and client are fakes; invented words only.
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { BoxDictation } from './BoxDictation'
import { barNow, clickNamed, emitPiece, focusBox, flush, harnessTree, ok, reply, resetSpeech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const Box = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea
        aria-label="box-Order note"
        ref={ref}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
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

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('retry keeps the order of the dictated pieces', () => {
  it('puts a retried first piece back before a later piece that arrived while its gap was open', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await reply(0, { ok: false, error: 'offline' })
    await reply(1, ok('second phrase'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('second phrase')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1])

    await retryGap(1)
    await reply(2, ok('first phrase'))
    expect(barNow().gaps).toEqual([])
    expect(barNow().text).toBe('first phrase second phrase')
    expect(barNow().phase).toBe('review')
    expect(barNow().canInsert).toBe(true)
  })

  it('re-inserts a retried middle piece between the text that came before and after it', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
    expect(screen.getByLabelText('box-Order note')).toBeInTheDocument()
  })

  it('adds the recovered piece at the end when the review text before the gap changed', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('changed three')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed three two')
    expect(barNow().gaps).toEqual([])
  })
})
