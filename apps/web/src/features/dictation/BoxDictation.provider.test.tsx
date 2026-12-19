// The draft-scoped side of the single Dictate bar: one language choice and one allowance in the bar, one recorder
// owned by the bar, the target locked from Dictate to Insert or Discard, the bar text kept in review when dictation
// turns off or a box closes, failed-part markers stripped on Insert, maxLength refusal in both languages, the
// caret kept from the start of the recording, and the guards of late replies and account switches.
// The microphone and relay client are fakes (barTestKit); no real sound, no network, invented words only.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { partMarker } from './DictateButton'
import { BoxDictation, insertDictatedText } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'
import {
  barNow,
  emitPiece,
  flush,
  harnessTree,
  reply,
  resetSpeech,
  speech,
} from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())
vi.mock('./dictationClient', async () => (await import('./barTestState')).dictationClientModule())

const ENABLED = { enabled: true, secondsLeftToday: 300 }
const OFF = { enabled: false, secondsLeftToday: 0 }
const PROVIDER = { accountKey: 'acct-1', draftKey: 'draft-1' }

interface MountOptions {
  status?: { enabled: boolean; secondsLeftToday: number }
  lang?: 'en' | 'hi'
  accountKey?: string
  draftKey?: string
  guardRef?: RefObject<DictationDraftGuard | null>
  pendingText?: string
  onPendingTextTaken?: () => void
}

const mount = (ui: React.ReactNode, o: MountOptions = {}) =>
  render(
    harnessTree({
      children: ui,
      status: o.status ?? ENABLED,
      uiLang: o.lang ?? 'en',
      accountKey: o.accountKey ?? PROVIDER.accountKey,
      draftKey: o.draftKey ?? PROVIDER.draftKey,
      ...(o.guardRef === undefined ? {} : { guardRef: o.guardRef }),
      ...(o.pendingText === undefined ? {} : { pendingText: o.pendingText }),
      ...(o.onPendingTextTaken === undefined ? {} : { onPendingTextTaken: o.onPendingTextTaken }),
    }),
  )

const Box = ({
  label = 'One',
  boxKey = label,
  initial = 'Hello world',
  disabled = false,
  maxLength,
  placement,
}: {
  label?: string
  boxKey?: string
  initial?: string
  disabled?: boolean
  maxLength?: number
  placement?: 'under' | 'bar'
}) => {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea
        aria-label={`box-${label}`}
        ref={ref}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
      />
      <BoxDictation
        boxRef={ref}
        value={value}
        onChange={setValue}
        boxKey={boxKey}
        label={label}
        disabled={disabled}
        maxLength={maxLength}
        placement={placement}
      />
      <output data-testid={`value-${label}`}>{value}</output>
    </>
  )
}

/** Focus a box with the caret at start..end, as a click there would. */
const focusBox = (label: string, start?: number, end?: number): HTMLTextAreaElement => {
  const box = screen.getByLabelText(`box-${label}`) as HTMLTextAreaElement
  const at = start ?? box.value.length
  fireEvent.focus(box)
  box.setSelectionRange(at, end ?? at)
  fireEvent.select(box)
  return box
}

const clickHeader = async (name: string): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

/** Start from the header and send one made-up piece; the reply waits in speech.sends[0]. */
const startAndEmit = async (): Promise<void> => {
  await clickHeader('Dictate')
  await emitPiece()
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  resetSpeech()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the language choice and the allowance live in the bar', () => {
  it('is one labelled select in the review bar, persisted, shared by every box and disabled while recording', async () => {
    const view = mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    // Not shown while idle: the bar shows it once dictation starts.
    expect(screen.queryByLabelText('Language')).toBeNull()
    focusBox('One', 11)
    speech.autoText = 'received words'
    await startAndEmit()
    const select = screen.getByLabelText('Language') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['English', 'Hindi (beta)', 'Mixed'])
    expect(select.disabled).toBe(true)
    await clickHeader('Stop')
    const enabled = screen.getByLabelText('Language') as HTMLSelectElement
    expect(enabled.disabled).toBe(false)
    expect(enabled.value).toBe('en')
    await act(async () => {
      fireEvent.change(enabled, { target: { value: 'hi' } })
      await flush()
    })
    expect(window.localStorage.getItem('arzi.dictation.language')).toBe('hi')
    expect(barNow().language).toBe('hi')
    expect(speech.clientLanguage).toBe('hi')
    // One select for the whole draft, whichever box is the target.
    expect(screen.getAllByLabelText('Language')).toHaveLength(1)
    focusBox('One')
    expect(barNow().target?.label).toBe('One')
    view.unmount()
  })

  it('draws no language select when dictation is off, and speaks Hindi in the Hindi interface', async () => {
    const off = mount(<Box label="One" />, { status: OFF })
    expect(off.container.querySelector('select')).toBeNull()
    off.unmount()

    mount(<Box label="One" />, { lang: 'hi' })
    focusBox('One', 11)
    speech.autoText = 'received words'
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'बोलकर लिखें' }))
      await flush()
    })
    await emitPiece()
    const select = screen.getByLabelText('भाषा') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['अंग्रेज़ी', 'हिंदी (बीटा)', 'मिली-जुली'])
  })

  it('shows the one allowance in the header, lowered by a relay answer and set again by /v1/me', async () => {
    const view = mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    expect(screen.getByText('Dictation: 5 min left today')).toBeTruthy()
    focusBox('Two', 11)
    await clickHeader('Dictate')
    await emitPiece()
    await reply(0, { ok: true, text: 'received words', secondsLeftToday: 45 })
    await clickHeader('Stop')
    expect(screen.getByText('Dictation: less than a minute left today')).toBeTruthy()

    view.rerender(
      harnessTree({
        status: { enabled: true, secondsLeftToday: 200 },
        children: (
          <>
            <Box label="One" />
            <Box label="Two" />
          </>
        ),
      }),
    )
    expect(screen.getByText('Dictation: 3 min left today')).toBeTruthy()
  })
})

describe('one recorder owned by the bar', () => {
  it('asks the first-use notice once from the header, then locks the target, and frees it once stopped', async () => {
    window.localStorage.clear()
    mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    focusBox('One')
    await clickHeader('Dictate')
    // The first press on a device asks the first-use notice; no microphone before Continue.
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy()
    expect(speech.startCount).toBe(0)
    await clickHeader('Continue')
    expect(speech.startCount).toBe(1)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()

    // Focusing the second box does not move the target while the recording runs.
    focusBox('Two')
    await act(async () => {
      await flush()
    })
    expect(barNow().target?.label).toBe('One')
    expect(speech.startCount).toBe(1)
    expect(screen.getAllByRole('button', { name: 'Stop' })).toHaveLength(1)

    // Stop ends the recording; with no text the target is free and the second box records next.
    await clickHeader('Stop')
    focusBox('Two')
    await act(async () => {
      await flush()
    })
    expect(barNow().target?.label).toBe('Two')
    await clickHeader('Dictate')
    expect(speech.startCount).toBe(2)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('refuses a start at zero seconds, and lets another box start once seconds are back', async () => {
    const tree = (status: { enabled: boolean; secondsLeftToday: number }) =>
      harnessTree({
        status,
        children: (
          <>
            <Box label="One" />
            <Box label="Two" />
          </>
        ),
      })
    const view = render(tree({ enabled: true, secondsLeftToday: 0 }))
    focusBox('One')
    await clickHeader('Dictate')
    expect(speech.startCount).toBe(0)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()

    view.rerender(tree({ enabled: true, secondsLeftToday: 60 }))
    focusBox('Two')
    await clickHeader('Dictate')
    expect(speech.startCount).toBe(1)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('lets the advocate stop from the header when the box becomes disabled, keeping the words in review', async () => {
    const Wrapper = () => {
      const [disabled, setDisabled] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable box
          </button>
          <Box label="One" disabled={disabled} />
        </>
      )
    }
    mount(<Wrapper />)
    focusBox('One')
    await startAndEmit()
    await reply(0, { ok: true, text: 'kept words', secondsLeftToday: 290 })
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    await clickHeader('Stop')
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('kept words')
    expect(barNow().phase).toBe('review')
  })

  it('holds Insert back on a disabled box and keeps Discard usable', async () => {
    const Wrapper = () => {
      const [disabled, setDisabled] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setDisabled(true)}>
            Disable box
          </button>
          <Box label="One" disabled={disabled} />
        </>
      )
    }
    mount(<Wrapper />)
    focusBox('One')
    await startAndEmit()
    await reply(0, { ok: true, text: 'kept words', secondsLeftToday: 290 })
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    await clickHeader('Stop')
    const insert = screen.getByRole('button', { name: 'Insert into One' }) as HTMLButtonElement
    expect(insert.disabled).toBe(true)
    const discard = screen.getByRole('button', { name: 'Discard' }) as HTMLButtonElement
    expect(discard.disabled).toBe(false)
    await clickHeader('Discard')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
  })
})

describe('the text in the bar is kept and never lost', () => {
  it('keeps the bar text in review when dictation turns off, and Insert still works', async () => {
    const view = mount(<Box label="One" />)
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, { ok: true, text: 'बात 1', secondsLeftToday: 290 })
    await clickHeader('Stop')
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('बात 1')

    view.rerender(harnessTree({ status: OFF, children: <Box label="One" /> }))
    await act(async () => {
      await flush()
    })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('बात 1')
    expect(screen.getByRole('button', { name: 'Insert into One' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy()
    await clickHeader('Insert into One')
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world बात 1')
  })

  it('keeps the edited text in the bar when the box is hidden and puts it in the box when it returns', async () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      const [value, setValue] = useState('Hello world')
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <button type="button" onClick={() => setShown((now) => !now)}>
            Toggle box
          </button>
          {shown ? (
            <>
              <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
              <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" />
            </>
          ) : null}
          <output data-testid="value-Fact 1">{value}</output>
        </>
      )
    }
    mount(<Harness />)
    focusBox('Fact 1', 5)
    await startAndEmit()
    await reply(0, { ok: true, text: 'there', secondsLeftToday: 290 })
    await clickHeader('Stop')
    fireEvent.change(screen.getByLabelText('Dictated text to check'), { target: { value: 'edited words' } })

    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    // The bar keeps the edited words with Insert held back while the box is gone; no per-box kept card appears.
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('edited words')
    expect(screen.queryByRole('heading', { name: 'Dictated text not yet inserted' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Insert into Fact 1' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    await act(async () => {
      await flush()
    })
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Hello world')
    await clickHeader('Insert into Fact 1')
    expect((screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement).value).toBe('Hello edited words world')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
  })

  it('clears the bar text and target when the account changes', async () => {
    const view = mount(<Box label="One" />)
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, { ok: true, text: 'kept across', secondsLeftToday: 290 })
    await clickHeader('Stop')
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('kept across')
    expect(barNow().target?.boxKey).toBe('One')

    view.rerender(harnessTree({ accountKey: 'acct-2', children: <Box label="One" /> }))
    await act(async () => {
      await flush()
    })
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(barNow().target).toBeNull()
  })

  it('keys the bar text by the focused box, so a deleted row is neither inherited by a same-label sibling nor insertable there', async () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      const [first, setFirst] = useState('Alpha')
      const [second, setSecond] = useState('Beta')
      const firstRef = useRef<HTMLTextAreaElement | null>(null)
      const secondRef = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Delete first
          </button>
          {shown ? (
            <>
              <textarea aria-label="first-box" ref={firstRef} value={first} onChange={(event) => setFirst(event.target.value)} />
              <BoxDictation boxRef={firstRef} value={first} onChange={setFirst} boxKey="fact:f1:text" label="Fact 1" />
            </>
          ) : null}
          <textarea aria-label="second-box" ref={secondRef} value={second} onChange={(event) => setSecond(event.target.value)} />
          <BoxDictation boxRef={secondRef} value={second} onChange={setSecond} boxKey="fact:f2:text" label="Fact 1" />
        </>
      )
    }
    mount(<Harness />)
    const first = screen.getByLabelText('first-box') as HTMLTextAreaElement
    fireEvent.focus(first)
    first.setSelectionRange(5, 5)
    fireEvent.select(first)
    await startAndEmit()
    await reply(0, { ok: true, text: 'first words', secondsLeftToday: 290 })
    await clickHeader('Stop')
    fireEvent.click(screen.getByRole('button', { name: 'Delete first' }))
    await act(async () => {
      await flush()
    })

    // The text belongs to the deleted boxKey: the sibling that happens to share the label is never its target.
    const second = screen.getByLabelText('second-box') as HTMLTextAreaElement
    expect(barNow().target?.boxKey).toBe('fact:f1:text')
    expect(screen.getByRole('button', { name: 'Insert into Fact 1' })).toBeDisabled()
    expect(second.value).toBe('Beta')
    await clickHeader('Discard')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(second.value).toBe('Beta')
  })

  it('strips failed-part markers on Insert and keeps the advocate\'s own brackets', async () => {
    mount(<Box label="One" />)
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, {
      ok: true,
      text: `See [Exhibit #4] ${partMarker(1, 'not transcribed')} ${partMarker(2, 'पाठ नहीं बना')} now`,
      secondsLeftToday: 290,
    })
    await clickHeader('Stop')
    expect((screen.getByLabelText('Dictated text to check') as HTMLTextAreaElement).value).toContain('[Exhibit #4]')
    await clickHeader('Insert into One')
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world See [Exhibit #4] now')
  })

  it('refuses Insert when the bar text is only a failed-part marker, and counts it as pending for the guard', async () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    mount(<Box label="One" />, { guardRef: guardRef as RefObject<DictationDraftGuard | null> })
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, { ok: true, text: partMarker(2, 'not transcribed'), secondsLeftToday: 290 })
    await clickHeader('Stop')
    expect((screen.getByRole('button', { name: 'Insert into One' }) as HTMLButtonElement).disabled).toBe(true)
    expect(guardRef.current?.hasPending()).toBe(true)
  })

  it('keeps Insert held back on a disabled box while dictation is off, and Discard still clears the bar', async () => {
    const view = mount(<Box label="One" />)
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, { ok: true, text: 'kept words', secondsLeftToday: 290 })
    await clickHeader('Stop')
    view.rerender(harnessTree({ status: OFF, children: <Box label="One" disabled /> }))
    await act(async () => {
      await flush()
    })
    const insert = screen.getByRole('button', { name: 'Insert into One' }) as HTMLButtonElement
    expect(insert.disabled).toBe(true)
    const discard = screen.getByRole('button', { name: 'Discard' }) as HTMLButtonElement
    expect(discard.disabled).toBe(false)
    await clickHeader('Discard')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
  })
})

describe('the recorder, the screen and the account', () => {
  it('keeps the recorder on when the box leaves the screen, and stops it on visibilitychange hidden and pagehide', async () => {
    const Hiding = () => {
      const [shown, setShown] = useState(true)
      const [value, setValue] = useState('Hello world')
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <button type="button" onClick={() => setShown((now) => !now)}>
            {shown ? 'Hide box' : 'Show box'}
          </button>
          {shown ? (
            <>
              <textarea aria-label="box-One" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
              <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="One" label="One" />
            </>
          ) : null}
        </>
      )
    }
    mount(<Hiding />)
    focusBox('One', 11)
    await clickHeader('Dictate')
    await emitPiece()
    await reply(0, { ok: true, text: 'still here', secondsLeftToday: 290 })
    // The box leaves the screen: the bar owns the recorder, so it keeps going and the text stays.
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    await act(async () => {
      await flush()
    })
    expect(speech.stopCount).toBe(0)
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('still here')

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await flush()
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(speech.stopCount).toBeGreaterThanOrEqual(1)
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
    expect(barNow().text).toBe('still here')

    await clickHeader('Dictate')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
    const stops = speech.stopCount
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
      await flush()
    })
    expect(speech.stopCount).toBeGreaterThan(stops)
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('still here')
  })

  it('draws no per-box class or button whatever the placement, and the header names the focused box', async () => {
    mount(
      <>
        <button type="button" onClick={() => undefined}>
          Hide box
        </button>
        <Box label="Fact 1" />
        <Box label="Fact 2" placement="bar" />
      </>,
    )
    expect(document.querySelectorAll('.box-dictation')).toHaveLength(0)
    expect(document.querySelectorAll('.box-dictation--bar')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Dictate: Fact 1' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Dictate' })).toHaveLength(1)
    focusBox('Fact 1')
    expect(screen.getByText('Dictate into Fact 1', { exact: true })).toBeTruthy()
    focusBox('Fact 2')
    expect(screen.getByText('Dictate into Fact 2', { exact: true })).toBeTruthy()
  })
})

describe('maxLength, the insertion point and Hindi joining', () => {
  it('refuses an Insert past maxLength, keeps both texts and says how many characters to remove', async () => {
    mount(<Box label="One" initial="Hello" maxLength={10} />)
    focusBox('One', 5)
    await startAndEmit()
    await reply(0, { ok: true, text: 'world', secondsLeftToday: 290 })
    await clickHeader('Stop')
    await clickHeader('Insert into One')
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    expect(box.value).toBe('Hello')
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('world')
    expect(document.querySelector('.dictation-bar__error')?.textContent).toBe(
      'This text is 1 character too long for this box. Remove 1 character to insert it.',
    )
    fireEvent.change(screen.getByLabelText('Dictated text to check'), { target: { value: 'word' } })
    await clickHeader('Insert into One')
    expect(box.value).toBe('Hello word')
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
  })

  it('says in Hindi how many characters to remove', async () => {
    mount(<Box label="One" initial="Hello" maxLength={10} />, { lang: 'hi' })
    focusBox('One', 5)
    await clickHeader('बोलकर लिखें')
    await emitPiece()
    await reply(0, { ok: true, text: 'world', secondsLeftToday: 290 })
    await clickHeader('रोकें')
    await clickHeader('One में जोड़ें')
    expect(document.querySelector('.dictation-bar__error')?.textContent).toBe(
      'यह पाठ इस बॉक्स के लिए 1 अक्षर लंबा है। जोड़ने के लिए 1 अक्षर हटाएँ।',
    )
  })

  it('inserts at the caret captured when recording starts, and at the end once the box has changed since', async () => {
    mount(<Box label="One" initial="Hello world" />)
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    focusBox('One', 5, 5)
    await startAndEmit()
    await reply(0, { ok: true, text: 'there', secondsLeftToday: 290 })
    // The advocate types in the box while the words wait: the kept caret belonged to the old value, so Insert goes
    // at the end (DDEC 2, Fable 7) and never over the intended cursor of a different text.
    fireEvent.change(box, { target: { value: 'HeXllo world' } })
    await clickHeader('Stop')
    await clickHeader('Insert into One')
    expect(box.value).toBe('HeXllo world there')
  })

  it('keeps a combining mark inside its word and treats danda and double danda as closing punctuation', () => {
    expect(insertDictatedText('धारा', 4, 4, 'की')).toEqual({ value: 'धारा की', caret: 7 })
    expect(insertDictatedText('धारा', 0, 0, 'की')).toEqual({ value: 'की धारा', caret: 3 })
    expect(insertDictatedText('धारा', 0, 0, 'है')).toEqual({ value: 'है धारा', caret: 3 })
    expect(insertDictatedText('।', 0, 0, 'बात')).toEqual({ value: 'बात।', caret: 3 })
    expect(insertDictatedText('॥', 0, 0, 'बात')).toEqual({ value: 'बात॥', caret: 3 })
    expect(insertDictatedText('धारा', 4, 4, 'IPC')).toEqual({ value: 'धारा IPC', caret: 8 })
    expect(insertDictatedText('IPC', 3, 3, 'की')).toEqual({ value: 'IPC की', caret: 6 })
  })
})

describe('late replies and the account', () => {
  it('appends a late reply after the advocate\'s edit, never over it', async () => {
    mount(<Box label="One" />)
    focusBox('One', 11)
    await startAndEmit()
    await reply(0, { ok: true, text: 'first words', secondsLeftToday: 290 })
    // The advocate corrects the words in the bar while the recording is still on; a second piece then answers.
    fireEvent.change(screen.getByLabelText('Dictated text to check'), { target: { value: 'first words edited' } })
    await emitPiece()
    await reply(1, { ok: true, text: 'second part', secondsLeftToday: 280 })
    expect(screen.getByLabelText('Dictated text to check')).toHaveValue('first words edited second part')
    await clickHeader('Stop')
    await clickHeader('Insert into One')
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world first words edited second part')
  })

  it('refuses a reply from the previous account and shows nothing after an account switch', async () => {
    const tree = (accountKey: string) => harnessTree({ accountKey, children: <Box label="One" /> })
    const view = render(tree('acct-1'))
    focusBox('One', 11)
    await startAndEmit()
    await clickHeader('Stop')
    view.rerender(tree('acct-2'))
    await act(async () => {
      await flush()
    })
    // The old account's inner provider is gone; its late reply has nowhere to show.
    await reply(0, { ok: true, text: 'old account words', secondsLeftToday: 290 })
    expect(screen.queryByLabelText('Dictated text to check')).toBeNull()
    expect(screen.queryByText('old account words')).toBeNull()
    expect(within(document.body).queryByRole('region', { name: 'Dictate' })).toBeNull()
  })
})
