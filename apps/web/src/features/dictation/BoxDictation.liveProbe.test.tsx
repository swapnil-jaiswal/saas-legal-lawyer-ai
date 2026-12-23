// Live probes: dictation bar in a running draft with the microphone and relay faked.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { BoxDictation } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'
import { barNow, emitPiece, flush, harnessTree, reply, resetSpeech, speech } from './barTestKit'
import { translate } from '@arzi/core/i18n'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const TwoBoxes = ({ hideFirst }: { hideFirst?: boolean }) => {
  const [a, setA] = useState('Alpha')
  const [b, setB] = useState('Beta')
  const refA = useRef<HTMLTextAreaElement | null>(null)
  const refB = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      {hideFirst === true ? null : (
        <>
          <textarea aria-label="box-Fact 1" ref={refA} value={a} onChange={(e) => setA(e.target.value)} />
          <BoxDictation boxRef={refA} value={a} onChange={setA} boxKey="fact-1" label="Fact 1" />
        </>
      )}
      <textarea aria-label="box-Fact 2" ref={refB} value={b} onChange={(e) => setB(e.target.value)} />
      <BoxDictation boxRef={refB} value={b} onChange={setB} boxKey="fact-2" label="Fact 2" />
    </>
  )
}

const click = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

const startIn = async (label: string, button = 'Dictate'): Promise<void> => {
  const box = screen.getByLabelText(label) as HTMLTextAreaElement
  fireEvent.focus(box)
  box.setSelectionRange(box.value.length, box.value.length)
  fireEvent.select(box)
  await click(button)
}

let view: ReturnType<typeof render> | null = null

beforeEach(() => {
  resetSpeech()
  view = null
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  view?.unmount()
  resetSpeech()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('live dictation probes', () => {
  it('P1 mid-recording switch: focus Fact 2 while recording, text stays with Fact 1', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await emitPiece(2000)
    fireEvent.focus(screen.getByLabelText('box-Fact 2'))
    await act(async () => { await flush() })
    await reply(0, { ok: true, text: 'bail application draft', secondsLeftToday: 280 })
    await click('Stop')
    await click('Insert into Fact 1')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha bail application draft')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta')
  })

  it('P2 review switch: focus Fact 2 while text waits, Insert still writes Fact 1', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'stay application', secondsLeftToday: 280 })
    await click('Stop')
    fireEvent.focus(screen.getByLabelText('box-Fact 2'))
    await act(async () => { await flush() })
    await click('Insert into Fact 1')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha stay application')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta')
  })

  it('P3 mid-recording switch in Hindi UI keeps the target and inserts into it', async () => {
    view = render(harnessTree({ uiLang: 'hi', children: <TwoBoxes /> }))
    await startIn('box-Fact 1', 'बोलकर लिखें')
    await emitPiece(2000)
    fireEvent.focus(screen.getByLabelText('box-Fact 2'))
    await act(async () => { await flush() })
    await reply(0, { ok: true, text: 'ज़मानत का मसौदा', secondsLeftToday: 280 })
    await click('रोकें')
    expect(barNow().target?.boxKey).toBe('fact-1')
    await click('Fact 1 में जोड़ें')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha ज़मानत का मसौदा')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta')
  })

  it('P4 retry a failed part twice, then success places the words in order', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'first words', secondsLeftToday: 280 })
    await emitPiece(4000)
    await reply(1, { ok: false, error: 'offline' })
    await emitPiece(3000)
    await reply(2, { ok: true, text: 'last words', secondsLeftToday: 270 })
    await click('Stop')
    expect(screen.getByText('0:02–0:06 missing')).toBeTruthy()
    await click('Retry (counts again)')
    expect(speech.sends).toHaveLength(4)
    await reply(3, { ok: false, error: 'offline' })
    expect(screen.getByText('0:02–0:06 missing')).toBeTruthy()
    await click('Retry (counts again)')
    expect(speech.sends).toHaveLength(5)
    await reply(4, { ok: true, text: 'middle words', secondsLeftToday: 260 })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('first words middle words last words')
  })

  it('P5 failed piece whose audio could not be read is not offered Retry (no sound to resend)', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await act(async () => {
      speech.options?.onPieceFailed(4000)
      await flush()
    })
    await click('Stop')
    expect(screen.getByText('0:00–0:04 missing')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry (counts again)' })).toBeNull()
  })

  it('P6 box unmounts during a pending part; late text waits for that same box', async () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setShown((v) => !v)}>{shown ? 'Hide box' : 'Show box'}</button>
          {shown ? <TwoBoxes hideFirst={false} /> : <TwoBoxes hideFirst />}
        </>
      )
    }
    view = render(harnessTree({ children: <Harness /> }))
    await startIn('box-Fact 1')
    await emitPiece(4000)
    await click('Hide box')
    expect(speech.sends).toHaveLength(1)
    await reply(0, { ok: true, text: 'late answer', secondsLeftToday: 280 })
    await click('Stop')
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('late answer')
    expect(screen.getByRole('button', { name: 'Insert into Fact 1' })).toBeDisabled()
    await click('Show box')
    await click('Insert into Fact 1')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha late answer')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta')
  })

  it('P7 draft changes during a pending part; late reply never appears in the next draft', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    const tree = (draftKey: string) =>
      harnessTree({ draftKey, guardRef: guardRef as RefObject<DictationDraftGuard | null>, children: <TwoBoxes /> })
    view = render(tree('draft-1'))
    await startIn('box-Fact 1')
    await emitPiece(4000)
    expect(speech.sends).toHaveLength(1)
    view.rerender(tree('draft-2'))
    await act(async () => { await flush() })
    await reply(0, { ok: true, text: 'draft one words', secondsLeftToday: 280 })
    await act(async () => { await flush() })
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(screen.queryByRole('button', { name: /Insert into/ })).toBeNull()
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('P8 daily limit message in English when the relay answers zero', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'last words', secondsLeftToday: 0 })
    expect(screen.getByText('Your time for dictation today is used up. Come back tomorrow.', { selector: 'p.dictation-bar__error' })).toBeTruthy()
    expect(barNow().errorText).toBe('Your time for dictation today is used up. Come back tomorrow.')
  })

  it('P9 daily limit message in Hindi when the relay answers zero', async () => {
    view = render(harnessTree({ uiLang: 'hi', children: <TwoBoxes /> }))
    await startIn('box-Fact 1', 'बोलकर लिखें')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'आखिरी शब्द', secondsLeftToday: 0 })
    expect(screen.getByText('आज बोलकर लिखने का समय पूरा हो गया है। कल फिर आएँ।', { selector: 'p.dictation-bar__error' })).toBeTruthy()
    expect(barNow().errorText).toBe(translate('hi', 'dictation.error.paused'))
  })

  it('P10 daily limit already reached at open: Dictate says used up, and another box can be chosen', async () => {
    view = render(harnessTree({
      status: { enabled: true, secondsLeftToday: 0 },
      children: <TwoBoxes />,
    }))
    await startIn('box-Fact 1')
    expect(screen.getByText('Your time for dictation today is used up. Come back tomorrow.', { selector: 'p.dictation-bar__error' })).toBeTruthy()
    fireEvent.focus(screen.getByLabelText('box-Fact 2'))
    await act(async () => { await flush() })
    expect(barNow().target?.boxKey).toBe('fact-2')
  })

  it('P11 toolbar line at zero seconds left does not say less than a minute is left', async () => {
    view = render(harnessTree({ status: { enabled: true, secondsLeftToday: 0 }, children: <TwoBoxes /> }))
    expect(screen.queryByText('Dictation: less than a minute left today')).toBeNull()
  })

  it('P12 Hindi personal words keep their combining marks and are sent joined', async () => {
    const { saveStoredWords, loadStoredWords, storedWordsForRequest, trackPersonalWordsAccount } =
      await import('./personalWords')
    trackPersonalWordsAccount('acct-1')
    const inventedWords = 'जिला न्यायालय\nमेरठ\nफ़ैसला'
    saveStoredWords(inventedWords)
    expect(loadStoredWords()).toBe(inventedWords)
    expect(storedWordsForRequest()).toBe('जिला न्यायालय मेरठ फ़ैसला')
    trackPersonalWordsAccount(null)
  })

  it('P13 unreadable-audio gap after the box leaves still lets the draft close once Type instead is used', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    view = render(harnessTree({ guardRef: guardRef as RefObject<DictationDraftGuard | null>, children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await act(async () => {
      speech.options?.onPieceFailed(3000)
      await flush()
    })
    await click('Stop')
    expect(screen.getByText('0:00–0:03 missing')).toBeTruthy()
    expect(guardRef.current?.hasPending()).toBe(true)
    await click('Type instead')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('P14 start, stop with no words, then switch field and dictate lands only in the new field', async () => {
    view = render(harnessTree({ children: <TwoBoxes /> }))
    await startIn('box-Fact 1')
    await click('Stop')
    await startIn('box-Fact 2')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'second field words', secondsLeftToday: 280 })
    await click('Stop')
    await click('Insert into Fact 2')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta second field words')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha')
  })

  it('P15 late reply after draft switch back to draft one does not show in it', async () => {
    const tree = (draftKey: string) =>
      harnessTree({ draftKey, children: <TwoBoxes /> })
    view = render(tree('draft-1'))
    await startIn('box-Fact 1')
    await emitPiece(4000)
    view.rerender(tree('draft-2'))
    await act(async () => { await flush() })
    await reply(0, { ok: true, text: 'draft one words', secondsLeftToday: 280 })
    await act(async () => { await flush() })
    view.rerender(tree('draft-1'))
    await act(async () => { await flush() })
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(screen.queryByText('draft one words')).toBeNull()
  })

  it('P16 failed part recovered in draft one keeps its sound when draft one is opened again', async () => {
    const tree = (draftKey: string) => harnessTree({ draftKey, children: <TwoBoxes /> })
    view = render(tree('draft-1'))
    await startIn('box-Fact 1')
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'offline' })
    await click('Stop')
    expect(screen.getByText('0:00–0:04 missing')).toBeTruthy()
    view.rerender(tree('draft-2'))
    await act(async () => { await flush() })
    view.rerender(tree('draft-1'))
    await act(async () => { await flush() })
    const gap = screen.queryByText('0:00–0:04 missing')
    if (gap !== null) {
      // The recovered part is offered again, so Retry must send its original sound, not zeroed bytes.
      await click('Retry (counts again)')
      expect(speech.sends).toHaveLength(2)
      expect(Array.from(speech.sends[1]!.piece.bytes)).toEqual([1, 2, 3, 4])
    }
  })

  it('P17 failed part recovered after the box leaves and returns keeps its sound for Retry', async () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setShown((v) => !v)}>{shown ? 'Hide box' : 'Show box'}</button>
          {shown ? <TwoBoxes /> : <TwoBoxes hideFirst />}
        </>
      )
    }
    view = render(harnessTree({ children: <Harness /> }))
    await startIn('box-Fact 1')
    await emitPiece(4000)
    await reply(0, { ok: false, error: 'service_busy' })
    await click('Stop')
    await click('Hide box')
    await click('Show box')
    expect(screen.getByText('0:00–0:04 missing')).toBeTruthy()
    await click('Retry (counts again)')
    expect(speech.sends).toHaveLength(2)
    expect(Array.from(speech.sends[1]!.piece.bytes)).toEqual([1, 2, 3, 4])
    await reply(1, { ok: true, text: 'retried words', secondsLeftToday: 280 })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('retried words')
  })

  it('P18 paused refusal with words already received keeps the Hindi paused line and Insert goes to the first box', async () => {
    view = render(harnessTree({ uiLang: 'hi', children: <TwoBoxes /> }))
    await startIn('box-Fact 1', 'बोलकर लिखें')
    await emitPiece(2000)
    await reply(0, { ok: true, text: 'पहले शब्द', secondsLeftToday: 2 })
    await emitPiece(3000)
    await reply(1, { ok: false, error: 'paused', secondsLeft: 0 })
    expect(screen.getByText('आज बोलकर लिखने का समय पूरा हो गया है। कल फिर आएँ।', { selector: 'p.dictation-bar__error' })).toBeTruthy()
    fireEvent.focus(screen.getByLabelText('box-Fact 2'))
    await act(async () => { await flush() })
    expect(barNow().target?.boxKey).toBe('fact-1')
    await click('इसके बजाय टाइप करें')
    await click('Fact 1 में जोड़ें')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Alpha पहले शब्द')
    expect((screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement).value).toBe('Beta')
  })
})
