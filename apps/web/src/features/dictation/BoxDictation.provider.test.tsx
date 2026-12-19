// The provider side of the dictation contract: one language and one notice state shared, one recording owner,
// one shared allowance, pending previews kept when dictation turns off or the box unmounts, stop on leaving the
// screen, maxLength refusal with both texts kept, Hebrew/Devanagari joining, and the insertion point captured only
// at start. A fake DictateButton honours the contract props.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { partMarker } from './DictateButton'
import { BoxDictation, BoxDictationProvider, DictationLanguageSelect, insertDictatedText } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'

/** The real marker builder's output, as DictateButton writes a failed part into the preview. */
const marker = (id: number, label = 'not transcribed'): string => partMarker(id, label)

const fake = vi.hoisted(() => ({
  nextText: 'received words',
  observer: null as ((entries: { isIntersecting: boolean }[]) => void) | null,
  observed: null as Element | null,
  observerOptions: null as IntersectionObserverInit | null,
  pending: {} as Record<string, ((hasText: boolean, lateText?: string) => void) | undefined>,
}))

vi.mock('./DictateButton', async () => {
  const React = await import('react')
  const actual = await vi.importActual<typeof import('./DictateButton')>('./DictateButton')
  type Props = {
    status: { enabled: boolean; secondsLeftToday: number }
    language?: string
    noticeAccepted?: boolean
    onNoticeAccepted?(): void
    secondsLeft?: number
    onSecondsLeft?(seconds: number): void
    label?: string
    canStart?(): boolean
    onRecordingChange?(recording: boolean): void
    onPendingChange?(hasText: boolean, lateText?: string): void
    stopSignal?: number
    onInsert(text: string): void
  }
  const Fake = (props: Props) => {
    fake.pending[props.label ?? ''] = props.onPendingChange
    const [recording, setRecording] = React.useState(false)
    const [notice, setNotice] = React.useState(false)
    const [text, setText] = React.useState('')
    const stopRef = React.useRef(props.stopSignal ?? 0)
    React.useEffect(() => {
      const next = props.stopSignal ?? 0
      if (next === stopRef.current) return
      stopRef.current = next
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [props.stopSignal, recording])
    React.useEffect(() => {
      props.onPendingChange?.(text.trim() !== '')
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text])
    React.useEffect(
      () => () => {
        if (recording) props.onRecordingChange?.(false)
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    )
    if (!props.status.enabled) return null
    const start = (): void => {
      if (props.canStart !== undefined && !props.canStart()) return
      if ((props.secondsLeft ?? 0) <= 0) return
      props.onRecordingChange?.(true)
      setRecording(true)
    }
    const toggle = (): void => {
      if (recording) {
        setRecording(false)
        props.onRecordingChange?.(false)
        return
      }
      if (props.noticeAccepted !== true) {
        setNotice(true)
        return
      }
      start()
    }
    const name = props.label === undefined || props.label === '' ? 'Dictate' : `Dictate: ${props.label}`
    return React.createElement(
      'div',
      {
        className: 'dictate',
        'data-language': props.language ?? '',
        'data-seconds': String(props.secondsLeft),
      },
      React.createElement('button', { type: 'button', className: 'dictate__button', onClick: toggle }, recording ? 'Stop' : name),
      recording ? React.createElement('button', { type: 'button', onClick: () => setText(fake.nextText) }, 'Receive text') : null,
      recording ? React.createElement('p', null, 'Recording') : null,
      notice
        ? React.createElement(
            'div',
            { className: 'dictate__notice' },
            React.createElement(
              'button',
              {
                type: 'button',
                onClick: () => {
                  props.onNoticeAccepted?.()
                  setNotice(false)
                  start()
                },
              },
              'Continue',
            ),
            React.createElement('button', { type: 'button', onClick: () => setNotice(false) }, 'Cancel'),
          )
        : null,
      React.createElement(
        'button',
        { type: 'button', onClick: () => props.onSecondsLeft?.(45) },
        'Relay answer',
      ),
      text === ''
        ? null
        : React.createElement(
            'div',
            { className: 'dictate-preview' },
            React.createElement('textarea', {
              'aria-label': 'Text to check',
              value: text,
              onChange: (event: { currentTarget: { value: string } }) => setText(event.currentTarget.value),
            }),
            React.createElement(
              'div',
              { className: 'dictate-preview__actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    const sent = text
                    setText('')
                    props.onInsert(sent)
                  },
                },
                'Insert',
              ),
              React.createElement('button', { type: 'button', onClick: () => setText('') }, 'Discard'),
            ),
          ),
    )
  }
  return {
    DictateButton: Fake,
    FAILED_PART_MARKER: actual.FAILED_PART_MARKER,
    stripFailedMarkers: actual.stripFailedMarkers,
    partMarker: actual.partMarker,
  }
})

const ENABLED = { enabled: true, secondsLeftToday: 300 }
const OFF = { enabled: false, secondsLeftToday: 0 }
const getIdToken = (): string => 'made-up-token'

const PROVIDER = {
  relayBaseUrl: 'https://relay.example.test',
  accountKey: 'acct-1',
  draftKey: 'draft-1',
}

const mount = (
  ui: ReactNode,
  o: { status?: { enabled: boolean; secondsLeftToday: number }; lang?: 'en' | 'hi'; accountKey?: string; draftKey?: string } = {},
) =>
  render(
    <UiLangProvider value={o.lang ?? 'en'}>
      <BoxDictationProvider
        status={o.status ?? ENABLED}
        language="en"
        getIdToken={getIdToken}
        relayBaseUrl={PROVIDER.relayBaseUrl}
        accountKey={o.accountKey ?? PROVIDER.accountKey}
        draftKey={o.draftKey ?? PROVIDER.draftKey}
      >
        {ui}
      </BoxDictationProvider>
    </UiLangProvider>,
  )

const Box = ({ label, boxKey, initial = 'Hello world', disabled = false, maxLength, placement }: {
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
      <textarea aria-label={`box-${label ?? 'plain'}`} ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation
        boxRef={ref}
        value={value}
        onChange={setValue}
        boxKey={boxKey ?? label ?? 'plain'}
        label={label}
        disabled={disabled}
        maxLength={maxLength}
        placement={placement}
      />
      <output data-testid={`value-${label ?? 'plain'}`}>{value}</output>
    </>
  )
}

const rowOf = (box: HTMLTextAreaElement): HTMLElement => {
  const row = box.nextElementSibling
  if (row === null || !row.classList.contains('box-dictation')) throw new Error('no Dictate row after the box')
  return row as HTMLElement
}

const startIn = (label: string): HTMLTextAreaElement => {
  const box = screen.getByLabelText(`box-${label}`) as HTMLTextAreaElement
  fireEvent.click(within(rowOf(box)).getByRole('button', { name: `Dictate: ${label}` }))
  return box
}

const stubPhone = (matches: boolean): void => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('max-width: 639px'),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }))
}

const receive = (box: HTMLTextAreaElement, text?: string): void => {
  if (text !== undefined) fake.nextText = text
  fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Receive text' }))
}

beforeEach(() => {
  fake.nextText = 'received words'
  fake.observer = null
  fake.observed = null
  fake.observerOptions = null
  fake.pending = {}
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('DictationLanguageSelect and shared state', () => {
  it('is one labelled select for the workspace, persisted, shared by every box and disabled while recording', () => {
    mount(
      <>
        <DictationLanguageSelect />
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    const select = screen.getByLabelText('Dictation language') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['English', 'Hindi (beta)', 'Mixed'])
    expect(select.value).toBe('en')
    fireEvent.change(select, { target: { value: 'hi' } })
    expect(window.localStorage.getItem('arzi.dictation.language')).toBe('hi')
    for (const label of ['One', 'Two']) {
      const row = rowOf(screen.getByLabelText(`box-${label}`) as HTMLTextAreaElement)
      expect(row.querySelector('.dictate')?.getAttribute('data-language')).toBe('hi')
    }
    expect(select.disabled).toBe(false)
    const box = startIn('One')
    expect((screen.getByLabelText('Dictation language') as HTMLSelectElement).disabled).toBe(true)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop' }))
    expect((screen.getByLabelText('Dictation language') as HTMLSelectElement).disabled).toBe(false)
  })

  it('draws nothing when dictation is off and speaks Hindi in the Hindi interface', () => {
    const off = mount(<DictationLanguageSelect />, { status: OFF })
    expect(off.container.querySelector('select')).toBeNull()
    off.unmount()

    mount(<DictationLanguageSelect />, { lang: 'hi' })
    const select = screen.getByLabelText('बोलकर लिखने की भाषा') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['अंग्रेज़ी', 'हिंदी (बीटा)', 'मिली-जुली'])
  })

  it('shares one first-use notice: Continue in one box is remembered and the other box is not asked again', () => {
    window.localStorage.clear()
    mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    expect(within(rowOf(one)).getByRole('button', { name: 'Continue' })).toBeTruthy()
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Continue' }))
    expect(window.localStorage.getItem('arzi.dictation.notice')).toBe('seen')
    expect(within(rowOf(one)).getByText('Recording', { selector: 'p' })).toBeTruthy()
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))

    const two = screen.getByLabelText('box-Two') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Dictate: Two' }))
    expect(within(rowOf(two)).queryByRole('button', { name: 'Continue' })).toBeNull()
    expect(within(rowOf(two)).getByText('Recording', { selector: 'p' })).toBeTruthy()
  })

  it('shares one allowance: a relay answer in one box shows in the other, and /v1/me sets it again', () => {
    const view = mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    const two = screen.getByLabelText('box-Two') as HTMLTextAreaElement
    expect(rowOf(one).querySelector('.dictate')?.getAttribute('data-seconds')).toBe('300')
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Relay answer' }))
    expect(rowOf(one).querySelector('.dictate')?.getAttribute('data-seconds')).toBe('45')
    expect(rowOf(two).querySelector('.dictate')?.getAttribute('data-seconds')).toBe('45')

    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={{ enabled: true, secondsLeftToday: 200 }}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
          <Box label="Two" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const oneAgain = screen.getByLabelText('box-One') as HTMLTextAreaElement
    expect(rowOf(oneAgain).querySelector('.dictate')?.getAttribute('data-seconds')).toBe('200')
  })
})

describe('one recording owner', () => {
  it('gives the slot in canStart before the microphone, refuses the second box, and frees it on stop', () => {
    mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    const one = startIn('One')
    expect(within(rowOf(one)).getByText('Recording', { selector: 'p' })).toBeTruthy()
    const two = screen.getByLabelText('box-Two') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Dictate: Two' }))
    expect(within(rowOf(two)).queryByText('Recording', { selector: 'p' })).toBeNull()
    expect(within(rowOf(two)).getByRole('alert')).toHaveTextContent('Stop the dictation in the other box first.')

    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Dictate: Two' }))
    expect(within(rowOf(two)).getByText('Recording', { selector: 'p' })).toBeTruthy()
  })

  it('lets only one of two open first-use notices continue', () => {
    window.localStorage.clear()
    mount(
      <>
        <Box label="One" />
        <Box label="Two" />
      </>,
    )
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    const two = screen.getByLabelText('box-Two') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Dictate: Two' }))
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Continue' }))
    expect(within(rowOf(one)).getByText('Recording', { selector: 'p' })).toBeTruthy()
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Continue' }))
    expect(within(rowOf(two)).queryByText('Recording', { selector: 'p' })).toBeNull()
  })

  it('lets the owner stop even when its box becomes disabled, keeping the preview', () => {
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
    const one = startIn('One')
    receive(one, 'kept words')
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    expect(within(rowOf(one)).queryByText('Recording', { selector: 'p' })).toBeNull()
    expect((within(rowOf(one)).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('kept words')
  })

  it('shows Insert disabled with a reason in a live preview on a disabled box, with Discard still usable', () => {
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
    const one = startIn('One')
    receive(one, 'kept words')
    fireEvent.click(screen.getByRole('button', { name: 'Disable box' }))
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    const row = rowOf(one)
    const insert = within(row).getByRole('button', { name: 'Insert' }) as HTMLButtonElement
    expect(insert.disabled).toBe(true)
    expect(within(row).getByRole('status')).toHaveTextContent('This box is unavailable right now')
    const discard = within(row).getByRole('button', { name: 'Discard' }) as HTMLButtonElement
    expect(discard.disabled).toBe(false)
    fireEvent.click(discard)
    expect(within(row).queryByLabelText('Text to check')).toBeNull()
  })

  it('gives the owner slot back when a start is refused at zero seconds', () => {
    const tree = (status: { enabled: boolean; secondsLeftToday: number }) => (
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={status}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
          <Box label="Two" />
        </BoxDictationProvider>
      </UiLangProvider>
    )
    const view = mount(<Box label="One" />)
    view.unmount()
    const started = render(tree({ enabled: true, secondsLeftToday: 0 }))
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    expect(within(rowOf(one)).queryByText('Recording', { selector: 'p' })).toBeNull()
    started.rerender(tree({ enabled: true, secondsLeftToday: 60 }))
    const two = screen.getByLabelText('box-Two') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(two)).getByRole('button', { name: 'Dictate: Two' }))
    expect(within(rowOf(two)).getByText('Recording', { selector: 'p' })).toBeTruthy()
    expect(within(rowOf(two)).queryByRole('alert')).toBeNull()
  })
})

describe('pending preview kept by the provider', () => {
  it('keeps the preview when dictation turns off and shows it again with Insert and Discard', () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    one.focus()
    one.setSelectionRange(11, 11)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, 'बात 1')
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    expect(screen.getAllByText('Dictated text not yet inserted').length).toBeGreaterThan(0)
    const area = screen.getByLabelText('Dictated text not yet inserted')
    expect((within(area).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('बात 1')
    expect(within(area).getByRole('button', { name: 'Insert' })).toBeTruthy()
    expect(within(area).getByRole('button', { name: 'Discard' })).toBeTruthy()
    fireEvent.click(within(area).getByRole('button', { name: 'Insert' }))
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world बात 1')
  })

  it('keeps an unmounted box preview in the top card with Copy and Discard, and restores it when the box returns', () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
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
            <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          ) : null}
          {shown ? <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" /> : null}
          <output data-testid="value-Fact 1">{value}</output>
        </>
      )
    }
    mount(<Harness />)
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    receive(box, 'there')
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop' }))
    fireEvent.change(within(rowOf(box)).getByLabelText('Text to check'), { target: { value: 'edited words' } })

    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByText('edited words')).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('edited words')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull()
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const kept = rowOf(returned)
    fireEvent.click(within(kept).getByRole('button', { name: 'Insert' }))
    expect(returned.value).toBe('Hello edited words world')
    expect(screen.queryAllByLabelText('Dictated text not yet inserted')).toHaveLength(0)
  })

  it('strips failed-part markers on the kept preview Copy, as Insert does', () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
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
            <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
          ) : null}
          {shown ? <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" /> : null}
          <output data-testid="value-Fact 1">{value}</output>
        </>
      )
    }
    mount(<Harness />)
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    receive(box, `there ${marker(2)} friend`)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Stop' }))

    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    fireEvent.click(within(card).getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('there friend')
  })

  it('clears kept previews when the account changes', () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setShown(false)}>
            Hide box
          </button>
          {shown ? <Box label="One" /> : null}
        </>
      )
    }
    const view = mount(<Harness />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, 'kept across')
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.getByRole('region', { name: 'Dictated text not yet inserted' })).toBeTruthy()

    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={ENABLED}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey="acct-2"
          draftKey={PROVIDER.draftKey}
        >
          <Harness />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
  })

  it('keys kept previews by boxKey so a deleted row is neither inherited by a same-label sibling nor insertable there', () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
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
    first.focus()
    first.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(first)).getByRole('button', { name: 'Dictate: Fact 1' }))
    receive(first, 'first words')
    fireEvent.click(within(rowOf(first)).getByRole('button', { name: 'Stop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete first' }))

    const second = screen.getByLabelText('second-box') as HTMLTextAreaElement
    const sibling = rowOf(second)
    expect(within(sibling).queryByText('Dictated text not yet inserted')).toBeNull()
    expect(within(sibling).queryByRole('button', { name: 'Insert' })).toBeNull()
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByRole('button', { name: 'Copy' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Discard' })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Insert' })).toBeNull()
    expect(second.value).toBe('Beta')
  })

  it('strips failed-part markers on the kept preview Insert the same way the live Insert does', () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    one.focus()
    one.setSelectionRange(11, 11)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, 'first [not transcribed]  second')
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const area = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    fireEvent.click(within(area).getByRole('button', { name: 'Insert' }))
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world first second')
  })

  it('strips the numbered failed-part markers on the kept preview Insert, and refuses Insert for a marker alone', () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    one.focus()
    one.setSelectionRange(11, 11)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, `a ${marker(2)} b ${marker(3, 'पाठ नहीं बना')} c`)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const area = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    fireEvent.click(within(area).getByRole('button', { name: 'Insert' }))
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe('Hello world a b c')
  })

  it("keeps an advocate's own \"[Exhibit #4]\" in a kept preview when Insert strips a failed-part marker", () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    one.focus()
    one.setSelectionRange(11, 11)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, `See [Exhibit #4] ${marker(1)} now`)
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const area = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    fireEvent.click(within(area).getByRole('button', { name: 'Insert' }))
    expect((screen.getByLabelText('box-One') as HTMLTextAreaElement).value).toBe(
      'Hello world See [Exhibit #4] now',
    )
  })

  it('shows kept Insert disabled when the kept text is only a failed-part marker', () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, marker(2))
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const area = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect((within(area).getByRole('button', { name: 'Insert' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('reports a kept preview that holds only a failed-part marker as pending, so leaving asks first', () => {
    const guardRef: { current: DictationDraftGuard | null } = { current: null }
    const provider = (status: { enabled: boolean; secondsLeftToday: number }) => (
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={status}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
          guardRef={guardRef}
        >
          <Box label="One" />
        </BoxDictationProvider>
      </UiLangProvider>
    )
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, marker(2))
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))

    // Dictation turns off: the preview is kept by the provider, holding only the failed-part marker.
    view.rerender(provider(OFF))
    expect(screen.getAllByRole('region', { name: 'Dictated text not yet inserted' }).length).toBeGreaterThan(0)
    expect(guardRef.current?.hasPending()).toBe(true)
  })

  it('disables Insert with a reason when a kept preview sits on a disabled box, and Discard still works', () => {
    const view = mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    receive(one, 'kept words')
    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Stop' }))
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={OFF}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={PROVIDER.accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Box label="One" disabled />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    const area = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    const insert = within(area).getByRole('button', { name: 'Insert' }) as HTMLButtonElement
    expect(insert.disabled).toBe(true)
    expect(within(area).getByRole('status')).toHaveTextContent('This box is unavailable right now')
    const discard = within(area).getByRole('button', { name: 'Discard' }) as HTMLButtonElement
    expect(discard.disabled).toBe(false)
    fireEvent.click(discard)
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
  })
})

describe('recording stops when its box leaves the screen', () => {
  const installObserver = (): void => {
    class FakeObserver {
      constructor(
        private readonly callback: (entries: { isIntersecting: boolean }[]) => void,
        private readonly options?: IntersectionObserverInit,
      ) {
        fake.observerOptions = options ?? null
      }
      observe(target: Element): void {
        fake.observer = this.callback
        fake.observed = target
      }
      disconnect(): void {
        fake.observer = null
      }
      unobserve(): void {}
      takeRecords(): [] {
        return []
      }
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver)
  }

  it('observes the control strip, not the row with its preview, above the phone sticky footer', () => {
    installObserver()
    stubPhone(true)
    mount(<Box label="One" />)
    const one = screen.getByLabelText('box-One') as HTMLTextAreaElement
    const row = rowOf(one)
    expect(fake.observed).toBe(within(row).getByRole('button', { name: 'Dictate: One' }))
    expect(fake.observed).not.toBe(row)
    expect(fake.observerOptions?.rootMargin).toBe('0px 0px -80px 0px')
  })

  it('applies no bottom inset on a laptop, and follows the sticky footer height on a phone', () => {
    installObserver()
    stubPhone(false)
    const first = mount(<Box label="One" />)
    expect(fake.observerOptions?.rootMargin).toBe('0px 0px 0px 0px')
    first.unmount()

    stubPhone(true)
    const layout = document.createElement('div')
    layout.className = 'app-layout'
    const nav = document.createElement('nav')
    nav.className = 'app-layout__nav'
    nav.style.position = 'sticky'
    nav.getBoundingClientRect = () =>
      ({ height: 96, top: 0, bottom: 96, left: 0, right: 0, width: 375, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    layout.appendChild(nav)
    document.body.appendChild(layout)
    try {
      mount(<Box label="One" />)
      expect(fake.observerOptions?.rootMargin).toBe('0px 0px -96px 0px')
    } finally {
      layout.remove()
    }
  })

  it('sends stopSignal to the owner when its row is not intersecting, keeping the preview', () => {
    installObserver()
    mount(<Box label="One" />)
    const one = startIn('One')
    receive(one, 'visible until now')
    act(() => {
      fake.observer?.([{ isIntersecting: false }])
    })
    expect(within(rowOf(one)).queryByText('Recording', { selector: 'p' })).toBeNull()
    expect((within(rowOf(one)).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('visible until now')
  })

  it('stops the owner on visibilitychange to hidden and on pagehide', () => {
    mount(<Box label="One" />)
    const one = startIn('One')
    receive(one, 'still here')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(within(rowOf(one)).queryByText('Recording', { selector: 'p' })).toBeNull()
    expect((within(rowOf(one)).getByLabelText('Text to check') as HTMLTextAreaElement).value).toBe('still here')

    fireEvent.click(within(rowOf(one)).getByRole('button', { name: 'Dictate: One' }))
    expect(within(rowOf(one)).getByText('Recording', { selector: 'p' })).toBeTruthy()
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(within(rowOf(one)).queryByText('Recording', { selector: 'p' })).toBeNull()
  })
})

describe('placement, label and maxLength', () => {
  it('takes the bar class only with placement="bar" and passes the label to the button', () => {
    mount(
      <>
        <Box label="Fact 1" />
        <Box label="Fact 2" placement="bar" />
      </>,
    )
    const first = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const second = screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement
    expect(rowOf(first).classList.contains('box-dictation--bar')).toBe(false)
    expect(rowOf(second).classList.contains('box-dictation--bar')).toBe(true)
    expect(rowOf(first).classList.contains('box-dictation')).toBe(true)
    expect(within(rowOf(first)).getByRole('button', { name: 'Dictate: Fact 1' })).toBeTruthy()
  })

  it('refuses an Insert past maxLength, keeps both texts and says how many characters to remove in both languages', () => {
    mount(<Box label="One" initial="Hello" maxLength={10} />)
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: One' }))
    receive(box, 'world')
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Insert' }))
    expect(box.value).toBe('Hello')
    const area = screen.getByLabelText('Dictated text not yet inserted')
    expect(within(area).getByLabelText('Text to check')).toHaveValue('world')
    expect(within(area).getByRole('alert')).toHaveTextContent('Remove 1 character to insert it.')
    fireEvent.change(within(area).getByLabelText('Text to check'), { target: { value: 'word' } })
    fireEvent.click(within(area).getByRole('button', { name: 'Insert' }))
    expect(box.value).toBe('Hello word')
    expect(screen.queryByLabelText('Dictated text not yet inserted')).toBeNull()
  })

  it('says in Hindi how many characters to remove', () => {
    mount(<Box label="One" initial="Hello" maxLength={10} />, { lang: 'hi' })
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: One' }))
    receive(box, 'world')
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Insert' }))
    expect(within(screen.getByLabelText('बोलकर लिखा पाठ अभी जोड़ा नहीं गया')).getByRole('alert')).toHaveTextContent('1 अक्षर हटाएँ')
  })
})

describe('the insertion point', () => {
  it('is captured when recording starts and does not move when Stop is pressed', () => {
    mount(<Box label="One" initial="Hello world" />)
    const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: One' }))
    receive(box, 'there')
    // The advocate selects other words while recording, then presses Stop.
    box.setSelectionRange(0, 5)
    const stop = within(rowOf(box)).getByRole('button', { name: 'Stop' })
    fireEvent.mouseDown(stop)
    fireEvent.click(stop)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Insert' }))
    expect(box.value).toBe('Hello there world')
  })
})

describe('Hindi and mixed-script joining', () => {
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

describe('a reply that arrives after its box left the screen', () => {
  const Toggle = () => {
    const [shown, setShown] = useState(true)
    const [value, setValue] = useState('Hello world')
    const ref = useRef<HTMLTextAreaElement | null>(null)
    return (
      <>
        <button type="button" onClick={() => setShown((now) => !now)}>
          {shown ? 'Hide box' : 'Show box'}
        </button>
        {shown ? (
          <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
        ) : null}
        {shown ? <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" /> : null}
        <output data-testid="value-Fact 1">{value}</output>
      </>
    )
  }

  it('keeps the late reply under the same boxKey and shows it with Insert and Discard when the box returns', () => {
    mount(<Toggle />)
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(5, 5)
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()

    act(() => {
      fake.pending['Fact 1']?.(true, 'late words')
    })
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByText('late words')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const kept = rowOf(returned)
    expect(within(kept).getByLabelText('Text to check')).toHaveValue('late words')
    expect(within(kept).getByRole('button', { name: 'Insert' })).toBeTruthy()
    expect(within(kept).getByRole('button', { name: 'Discard' })).toBeTruthy()
    fireEvent.click(within(kept).getByRole('button', { name: 'Insert' }))
    expect(returned.value).toBe('Hello late words world')
    expect(screen.queryAllByLabelText('Dictated text not yet inserted')).toHaveLength(0)
  })

  it('keeps nothing when the late reply is empty', () => {
    mount(<Toggle />)
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    act(() => {
      fake.pending['Fact 1']?.(false, '   ')
    })
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const row = rowOf(returned)
    expect(within(row).queryByText('Dictated text not yet inserted')).toBeNull()
    expect(within(row).getByRole('button', { name: 'Dictate: Fact 1' })).toBeTruthy()
  })

  it('appends a late reply to the kept entry without replacing the advocate\'s edit', () => {
    mount(<Toggle />)
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    receive(box, 'first words')
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.getByRole('region', { name: 'Dictated text not yet inserted' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const keptField = within(rowOf(returned)).getByLabelText('Text to check') as HTMLTextAreaElement
    fireEvent.change(keptField, { target: { value: 'first words edited' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))

    act(() => {
      fake.pending['Fact 1']?.(true, 'second part')
    })
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByText('first words edited second part')).toBeTruthy()
  })

  it('refuses a late reply whose key belongs to a previous account and never shows it', () => {
    const tree = (accountKey: string) => (
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={ENABLED}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl={PROVIDER.relayBaseUrl}
          accountKey={accountKey}
          draftKey={PROVIDER.draftKey}
        >
          <Toggle />
        </BoxDictationProvider>
      </UiLangProvider>
    )
    const view = render(tree('acct-1'))
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))

    view.rerender(tree('acct-2'))
    act(() => {
      fake.pending['Fact 1']?.(true, 'old account words')
    })
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
  })

  it('never shows the late reply in another box key', () => {
    const view = mount(
      <>
        <Toggle />
        <Box label="Fact 2" boxKey="fact-2" initial="Beta" />
      </>,
    )
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    act(() => {
      fake.pending['Fact 1']?.(true, 'late words')
    })
    const other = screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement
    const otherRow = rowOf(other)
    expect(within(otherRow).queryByText('Dictated text not yet inserted')).toBeNull()
    expect(within(otherRow).queryByRole('button', { name: 'Insert' })).toBeNull()
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByText('late words')).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Insert' })).toBeNull()
    expect(within(card).getByRole('button', { name: 'Discard' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(within(rowOf(returned)).getByLabelText('Text to check')).toHaveValue('late words')
    expect(within(rowOf(other)).queryByText('Dictated text not yet inserted')).toBeNull()
    view.unmount()
  })
})
