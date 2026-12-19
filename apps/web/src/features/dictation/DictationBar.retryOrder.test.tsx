// M2: a retried piece goes back where its gap was, not after pieces that arrived while the gap was open.
// When the review text before the saved spot changed, the recovered text goes before the next later piece still
// in the text, so spoken order is kept.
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

  it('puts the recovered piece before the next later piece still in the text when the text before the gap changed', async () => {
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
    expect(barNow().text).toBe('changed two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps adjacent gaps in spoken order when the later gap is retried first', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, { ok: false, error: 'offline' })
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1, 2])

    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('two three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1])
    await retryGap(1)
    await reply(4, ok('one'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps adjacent gaps in spoken order when the earlier gap is retried first', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, { ok: false, error: 'offline' })
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')

    await retryGap(1)
    await reply(3, ok('one'))
    expect(barNow().text).toBe('one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])
    await retryGap(2)
    await reply(4, ok('two'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before the first whole match of the next later piece, not the last one anywhere', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('alpha'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('yes'))
    await reply(3, ok('no yes'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('alpha yes no yes')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('beta yes no yes')
      await flush()
    })
    await retryGap(2)
    await reply(4, ok('two'))
    expect(barNow().text).toBe('beta two yes no yes')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before the next later piece when an earlier piece repeats inside it', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('yes'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('no yes'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('yes no yes')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('well yes no yes')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('well yes two no yes')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before the first later piece that follows the earlier pieces in spoken order', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    for (let piece = 0; piece < 5; piece += 1) await emitPiece()
    await reply(0, ok('yes'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('no'))
    await reply(3, ok('yes'))
    await reply(4, ok('no'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('yes no yes no')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('well yes no yes no')
      await flush()
    })
    await retryGap(2)
    await reply(5, ok('two'))
    expect(barNow().text).toBe('well yes two no yes no')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before a repeated earlier piece only at its first occurrence', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('yes'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('no yes'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('yes no yes')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('so yes no yes')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('so yes two no yes')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before a later piece that is followed by a comma', async () => {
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
      barNow().setText('changed three, then')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed three, then two')
    expect(barNow().gaps).toEqual([])
  })

  it('puts a recovered piece before a later piece when an earlier piece repeats inside a contracted later piece', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('it'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok("it's fine"))
    await clickNamed('Stop')
    expect(barNow().text).toBe("it it's fine")
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText("well it's fine")
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe("well two it's fine")
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap before a hyphenated later piece when it is edited', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('accused'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one accused')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('changed co-accused accused')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed co-accused two accused')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap when the edited later piece is a hyphenated prefix of a word', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('no'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one no')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('changed no-objection no')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed no-objection two no')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap when the advocate edits text before it', async () => {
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
      barNow().setText('only three')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('only two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap when the advocate edits text after it', async () => {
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
      barNow().setText('one third')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two third')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap when the advocate deletes the text around it', async () => {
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
      barNow().setText('three')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('two three')
    expect(barNow().gaps).toEqual([])
  })

  it('does not put a space before punctuation that follows the gap', async () => {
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
      barNow().setText('one,three')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two,three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the gap when the advocate edits an emoji after it', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('😀'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one 😀')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('one 😃')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two 😃')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps several gaps in spoken order when they are retried in reverse order', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    for (let piece = 0; piece < 4; piece += 1) await emitPiece()
    await reply(0, { ok: false, error: 'offline' })
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, { ok: false, error: 'offline' })
    await reply(3, ok('four'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('four')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1, 2, 3])

    await retryGap(3)
    await reply(4, ok('three'))
    expect(barNow().text).toBe('three four')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1, 2])
    await retryGap(2)
    await reply(5, ok('two'))
    expect(barNow().text).toBe('two three four')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([1])
    await retryGap(1)
    await reply(6, ok('one'))
    expect(barNow().text).toBe('one two three four')
    expect(barNow().gaps).toEqual([])
  })

  it('does not match a later piece inside a longer word', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('no'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('one no')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await act(async () => {
      barNow().setText('changed notice')
      await flush()
    })
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed notice two')
    expect(barNow().gaps).toEqual([])
  })

  it('anchors a failed piece after a done piece from the same parts update', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    // The day runs out on the first piece: the second is kept as failed in the same parts update.
    await reply(0, ok('one', 0))
    expect(barNow().text).toBe('one')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    await retryGap(2)
    await reply(1, ok('two'))
    expect(barNow().text).toBe('one two')
    expect(barNow().gaps).toEqual([])
  })

  it('orders two pieces failed in the same parts update after the done piece and by piece sequence', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('one', 0))
    expect(barNow().text).toBe('one')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2, 3])

    await retryGap(3)
    await reply(1, ok('three'))
    await retryGap(2)
    await reply(2, ok('two'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
  })
})
