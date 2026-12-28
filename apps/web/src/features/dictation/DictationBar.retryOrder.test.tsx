// M2: a retried piece goes back where its gap was, not after pieces that arrived while the gap was open.
// When the review text before the saved spot changed, the recovered text goes before the next later piece still
// in the text, so spoken order is kept.
// Recorder and client are fakes; invented words only.
import { act, fireEvent, render, screen } from '@testing-library/react'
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

/** The review bar's own textarea, where the advocate edits the dictated text. */
const reviewBox = (): HTMLTextAreaElement =>
  screen.getByRole('textbox', { name: 'Dictated text to check' }) as HTMLTextAreaElement

/** One change in the review textarea: replace [start, end) with insert and leave the caret after it. */
const editAt = async (box: HTMLTextAreaElement, start: number, end: number, insert: string): Promise<void> => {
  const next = box.value.slice(0, start) + insert + box.value.slice(end)
  const caret = start + insert.length
  await act(async () => {
    fireEvent.change(box, { target: { value: next, selectionStart: caret, selectionEnd: caret } })
    await flush()
  })
}

/** Type each character at the caret, one change event per keystroke. */
const typeAt = async (box: HTMLTextAreaElement, caret: number, text: string): Promise<number> => {
  let at = caret
  for (const ch of text) {
    await editAt(box, at, at, ch)
    at += ch.length
  }
  return at
}

/** Select [start, end) and type over it keystroke by keystroke. */
const typeOver = async (box: HTMLTextAreaElement, start: number, end: number, text: string): Promise<void> => {
  const chars = [...text]
  const first = chars[0] ?? ''
  await editAt(box, start, end, first)
  await typeAt(box, start + first.length, chars.slice(1).join(''))
}

/** Backspace the character before the caret, as the key does. */
const backspaceAt = async (box: HTMLTextAreaElement, caret: number): Promise<void> => {
  await editAt(box, caret - 1, caret, '')
}

/** Compose text by IME: each composition event is dispatched and flushed on its own, as a browser does. */
const composeSteps = async (
  box: HTMLTextAreaElement,
  steps: readonly { value: string; caret: number }[],
): Promise<void> => {
  await act(async () => {
    fireEvent.compositionStart(box)
    await flush()
  })
  for (const step of steps) {
    await act(async () => {
      fireEvent.change(box, { target: { value: step.value, selectionStart: step.caret, selectionEnd: step.caret } })
      await flush()
    })
  }
  const last = steps[steps.length - 1] ?? { value: '', caret: 0 }
  await act(async () => {
    fireEvent.compositionEnd(box, { target: { value: last.value, selectionStart: last.caret, selectionEnd: last.caret } })
    await flush()
  })
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

describe('retry keeps the order of the dictated pieces', () => {
  it('puts no space before a full stop spoken after a pause, in Hindi as in English', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('वह आया'))
    await reply(1, ok('। फिर गया'))
    await reply(2, ok('॥'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('वह आया। फिर गया॥')
  })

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

    const box = reviewBox()
    await typeOver(box, 0, 3, 'changed')
    await typeAt(box, box.value.length, ', then')
    expect(box.value).toBe('changed three, then')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('changed two three, then')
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

  it('places the recovered piece after a word retyped over the gap, keystroke by keystroke (R4)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('a one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('a one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await typeOver(box, 2, 5, 'won')
    expect(box.value).toBe('a won three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('a won two three')
    expect(barNow().gaps).toEqual([])
  })

  it('places the recovered piece after a word deleted and retyped before the gap (R1)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('a one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('a one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await backspaceAt(box, 5)
    await backspaceAt(box, 4)
    await backspaceAt(box, 3)
    expect(box.value).toBe('a  three')
    await typeAt(box, 2, 'won')
    expect(box.value).toBe('a won three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('a won two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the recovered piece after a word deleted and retyped when the gap is at the end (R2)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await reply(0, ok('a one'))
    await reply(1, { ok: false, error: 'offline' })
    await clickNamed('Stop')
    expect(barNow().text).toBe('a one')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await backspaceAt(box, 5)
    await backspaceAt(box, 4)
    await backspaceAt(box, 3)
    expect(box.value).toBe('a ')
    await typeAt(box, 2, 'won')
    expect(box.value).toBe('a won')
    await retryGap(2)
    await reply(2, ok('two'))
    expect(barNow().text).toBe('a won two')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the recovered piece after a one-word piece deleted and retyped before the gap', async () => {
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

    const box = reviewBox()
    await backspaceAt(box, 3)
    await backspaceAt(box, 2)
    await backspaceAt(box, 1)
    expect(box.value).toBe(' three')
    await typeAt(box, 0, 'xy')
    expect(box.value).toBe('xy three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('xy two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the recovered piece after a letter typed at the gap that extends the earlier word', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('on'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('on three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await editAt(box, 2, 2, 'e')
    expect(box.value).toBe('one three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps the recovered piece after letters appended to the earlier word at the gap', async () => {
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

    const box = reviewBox()
    await typeAt(box, 3, 's')
    expect(box.value).toBe('ones three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('ones two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps a space before a recovered phrase that starts with an opening bracket', async () => {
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

    await retryGap(2)
    await reply(3, ok('(a) two'))
    expect(barNow().text).toBe('one (a) two three')
    expect(barNow().gaps).toEqual([])
  })

  it('keeps a space before a recovered phrase that starts with a quote', async () => {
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

    await retryGap(2)
    await reply(3, ok('"two"'))
    expect(barNow().text).toBe('one "two" three')
    expect(barNow().gaps).toEqual([])
  })

  it('places the recovered piece before the restored later text after undoing a selection delete in the middle (M1)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('alpha'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('beta gamma'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('alpha beta gamma')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    // Select 'beta' and delete it: the caret stays where the deleted word started.
    await editAt(box, 6, 10, '')
    expect(box.value).toBe('alpha  gamma')
    // Undo: the browser puts the restored text back selected, so selectionEnd is the true end of the edit.
    await act(async () => {
      fireEvent.change(box, { target: { value: 'alpha beta gamma', selectionStart: 6, selectionEnd: 10 } })
      await flush()
    })
    expect(box.value).toBe('alpha beta gamma')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('alpha two beta gamma')
    expect(barNow().gaps).toEqual([])
  })

  it('places the recovered piece after the restored first word after undoing its selection delete (M1)', async () => {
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

    const box = reviewBox()
    await editAt(box, 0, 3, '')
    expect(box.value).toBe(' three')
    // Undo restores 'one' selected, so selectionStart is 0 and selectionEnd is 3.
    await act(async () => {
      fireEvent.change(box, { target: { value: 'one three', selectionStart: 0, selectionEnd: 3 } })
      await flush()
    })
    expect(box.value).toBe('one three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('one two three')
    expect(barNow().gaps).toEqual([])
  })

  it('places the recovered piece after a word entered by IME composition in place of a backspaced word (R1 with IME)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await emitPiece()
    await reply(0, ok('a one'))
    await reply(1, { ok: false, error: 'offline' })
    await reply(2, ok('three'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('a one three')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await backspaceAt(box, 5)
    await backspaceAt(box, 4)
    await backspaceAt(box, 3)
    expect(box.value).toBe('a  three')
    await composeSteps(box, [
      { value: 'a w three', caret: 3 },
      { value: 'a won three', caret: 5 },
    ])
    expect(box.value).toBe('a won three')
    await retryGap(2)
    await reply(3, ok('two'))
    expect(barNow().text).toBe('a won two three')
    expect(barNow().gaps).toEqual([])
  })

  it('places the recovered piece after a word entered by IME composition when the gap is at the end (R2 with IME)', async () => {
    render(harnessTree({ children: <Box /> }))
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await emitPiece()
    await reply(0, ok('a one'))
    await reply(1, { ok: false, error: 'offline' })
    await clickNamed('Stop')
    expect(barNow().text).toBe('a one')
    expect(barNow().gaps.map((gap) => gap.id)).toEqual([2])

    const box = reviewBox()
    await backspaceAt(box, 5)
    await backspaceAt(box, 4)
    await backspaceAt(box, 3)
    expect(box.value).toBe('a ')
    await composeSteps(box, [
      { value: 'a w', caret: 3 },
      { value: 'a won', caret: 5 },
    ])
    expect(box.value).toBe('a won')
    await retryGap(2)
    await reply(2, ok('two'))
    expect(barNow().text).toBe('a won two')
    expect(barNow().gaps).toEqual([])
  })

  it('holds a retried piece that arrives during IME composition and places it after the composed text (M3)', async () => {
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

    const box = reviewBox()
    await retryGap(2)
    await act(async () => {
      fireEvent.compositionStart(box)
      await flush()
    })
    await act(async () => {
      fireEvent.change(box, { target: { value: 'one three m', selectionStart: 11, selectionEnd: 11 } })
      await flush()
    })
    await reply(3, ok('two'))
    // Held while the composition is open: the provider text does not take the piece under the composition.
    expect(barNow().text).toBe('one three')
    await act(async () => {
      fireEvent.change(box, { target: { value: 'one three more', selectionStart: 14, selectionEnd: 14 } })
      await flush()
    })
    await act(async () => {
      fireEvent.compositionEnd(box, { target: { value: 'one three more', selectionStart: 14, selectionEnd: 14 } })
      await flush()
    })
    expect(barNow().text).toBe('one two three more')
    expect(barNow().gaps).toEqual([])
  })

  /** 'one' / gap / 'three' in review, retry started, composition open with ' m' typed, reply 'two' held. */
  const heldPieceWhileComposing = async (): Promise<HTMLTextAreaElement> => {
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

    const box = reviewBox()
    await retryGap(2)
    await act(async () => {
      fireEvent.compositionStart(box)
      await flush()
    })
    await act(async () => {
      fireEvent.change(box, { target: { value: 'one three m', selectionStart: 11, selectionEnd: 11 } })
      await flush()
    })
    await reply(3, ok('two'))
    // Held while the composition is open: the provider text does not take the piece under the composition.
    expect(barNow().text).toBe('one three')
    return box
  }

  it('places a held piece when Insert runs before compositionend (H1)', async () => {
    await heldPieceWhileComposing()
    // Safari does not focus a button on click, and removing the textarea never fires compositionend.
    await clickNamed('Insert into Order note')
    expect(screen.getByLabelText('box-Order note')).toHaveValue('one two three')
  })

  it('keeps a held piece when Dictate starts a run before compositionend', async () => {
    const box = await heldPieceWhileComposing()
    // On a phone the bar's own Dictate is pressed without the textarea losing focus first.
    await clickNamed('Dictate')
    await act(async () => {
      fireEvent.compositionEnd(box, { target: { value: 'one three more', selectionStart: 14, selectionEnd: 14 } })
      await flush()
    })
    expect(barNow().text).toBe('one two three more')
  })

  it('places the next session reply after Insert ran before compositionend (H2)', async () => {
    await heldPieceWhileComposing()
    await clickNamed('Insert into Order note')
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await reply(4, ok('fresh'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('fresh')
  })

  it('shows the next session text, not a stale composition draft, in the review box', async () => {
    await heldPieceWhileComposing()
    await clickNamed('Insert into Order note')
    focusBox('box-Order note')
    await clickNamed('Dictate')
    await emitPiece()
    await reply(4, ok('fresh'))
    await clickNamed('Stop')
    expect(barNow().text).toBe('fresh')
    expect(reviewBox().value).toBe('fresh')
  })
})
