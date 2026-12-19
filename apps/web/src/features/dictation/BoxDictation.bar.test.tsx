// The dictation bar provider state (DDEC 1, 2, 3, 6 state, 7, 9): one recorder owned by the provider, the target
// registry, the bar's phases, gaps, newest range, insert/undo/maxLength rules, guard, account switch and tab change.
// Recorder and client are fakes: no microphone, no relay.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'
import { DICTATION_BAR_ON, useDictationBar, useDictationTarget } from './dictationBar'
import type { DictationBar } from './dictationBar'
import { RecorderStartError } from './recorder'
import type { AudioPiece, RecorderOptions } from './recorder'
import type { DictationPieceResult } from './dictationClient'
import { DictationBarProvider } from './dictationBarProvider'
import type { RecoveredFailedPart } from './useDictation'

interface FakeSend {
  piece: AudioPiece
  resolve(result: DictationPieceResult): void
}

const fake = vi.hoisted(() => ({
  options: null as RecorderOptions | null,
  startImpl: null as (() => Promise<void>) | null,
  startCount: 0,
  stopCount: 0,
  sends: [] as FakeSend[],
  clientLanguage: '' as string,
}))

vi.mock('./browserRecorder', () => ({
  createBrowserRecorder: (options: RecorderOptions) => {
    fake.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: async (): Promise<void> => {
        fake.startCount += 1
        if (fake.startImpl !== null) await fake.startImpl()
      },
      stop: async (): Promise<void> => {
        fake.stopCount += 1
      },
    }
  },
}))

vi.mock('./dictationClient', async () => {
  const actual = await vi.importActual<typeof import('./dictationClient')>('./dictationClient')
  return {
    ...actual,
    createDictationClient: (deps: { language: string }) => {
      fake.clientLanguage = deps.language
      return {
        send: (piece: AudioPiece) =>
          new Promise<DictationPieceResult>((resolve) => {
            fake.sends.push({ piece, resolve })
          }),
        sendAll: async (): Promise<DictationPieceResult[]> => [],
      }
    },
  }
})

const ENABLED = { enabled: true, secondsLeftToday: 300 }
const getIdToken = (): string => 'made-up-token'

let latest: DictationBar | null = null

const Probe = () => {
  const bar = useDictationBar()
  latest = bar
  if (bar === null) return <p>no bar</p>
  return (
    <div>
      <button type="button" onClick={bar.start}>
        Start dictation
      </button>
      <button type="button" onClick={bar.stop}>
        Stop dictation
      </button>
      <button type="button" onClick={bar.insert}>
        Insert dictated text
      </button>
      <button type="button" onClick={bar.discard}>
        Discard dictated text
      </button>
      <button type="button" onClick={bar.undo}>
        Undo insert
      </button>
      <button type="button" onClick={bar.showTarget}>
        Show target
      </button>
      {bar.gaps.map((gap) => (
        <span key={gap.id}>
          <button type="button" onClick={() => bar.retry(gap.id)}>
            {`Retry gap ${gap.id}`}
          </button>
          <button type="button" onClick={() => bar.dropGap(gap.id)}>
            {`Drop gap ${gap.id}`}
          </button>
        </span>
      ))}
      <label>
        Bar text
        <textarea aria-label="Bar text" value={bar.text} onChange={(event) => bar.setText(event.target.value)} />
      </label>
      <button type="button" onClick={() => bar.setLanguage('en')}>
        Language en
      </button>
      <button type="button" onClick={() => bar.setLanguage('hi')}>
        Language hi
      </button>
      <button type="button" onClick={() => bar.setLanguage('mixed')}>
        Language mixed
      </button>
    </div>
  )
}

const BarBox = ({
  boxKey,
  label,
  tab,
  initial = 'Hello world',
  maxLength,
  disabled = false,
}: {
  boxKey: string
  label: string
  tab?: string
  initial?: string
  maxLength?: number
  disabled?: boolean
}) => {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useDictationTarget({
    boxKey,
    label,
    ...(tab === undefined ? {} : { tab }),
    ref,
    value,
    onChange: setValue,
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(disabled ? { disabled } : {}),
  })
  return (
    <>
      <textarea
        aria-label={`box-${boxKey}`}
        ref={ref}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
      />
      <output data-testid={`value-${boxKey}`}>{value}</output>
    </>
  )
}

const bar = (): DictationBar => {
  if (latest === null) throw new Error('bar context missing')
  return latest
}

type BarOptions = {
  barOn?: boolean
  status?: { enabled: boolean; secondsLeftToday: number }
  lang?: 'en' | 'hi'
  accountKey?: string
  draftKey?: string
  tab?: string
  onShowTarget?: (tab: string | undefined, boxKey: string) => void
  guardRef?: ReturnType<typeof createRef<DictationDraftGuard | null>>
}

const barTree = (ui: ReactNode, o: BarOptions = {}) => (
  <UiLangProvider value={o.lang ?? 'en'}>
    <BoxDictationProvider
      status={o.status ?? ENABLED}
      language="en"
      getIdToken={getIdToken}
      relayBaseUrl="https://relay.example.test"
      accountKey={o.accountKey ?? 'acct-1'}
      draftKey={o.draftKey ?? 'draft-1'}
      barOn={o.barOn ?? true}
      {...(o.tab === undefined ? {} : { tab: o.tab })}
      {...(o.onShowTarget === undefined ? {} : { onShowTarget: o.onShowTarget })}
      {...(o.guardRef === undefined ? {} : { guardRef: o.guardRef })}
    >
      {ui}
    </BoxDictationProvider>
  </UiLangProvider>
)

const renderBar = (ui: ReactNode, o: BarOptions = {}) => render(barTree(ui, o))

const click = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
  })
}

const focusBox = (boxKey: string): HTMLTextAreaElement => {
  const box = screen.getByLabelText(`box-${boxKey}`) as HTMLTextAreaElement
  fireEvent.focus(box)
  return box
}

const emit = async (): Promise<void> => {
  await act(async () => {
    const options = fake.options
    if (options === null) throw new Error('recorder not created')
    options.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 })
    for (let i = 0; i < 20; i += 1) await Promise.resolve()
  })
}

const reply = async (index: number, result: DictationPieceResult): Promise<void> => {
  await act(async () => {
    const send = fake.sends[index]
    if (send === undefined) throw new Error(`no send ${index}`)
    send.resolve(result)
    for (let i = 0; i < 30; i += 1) await Promise.resolve()
  })
}

const ok = (text: string, secondsLeftToday = 290): DictationPieceResult => ({ ok: true, text, secondsLeftToday })

beforeEach(() => {
  latest = null
  fake.options = null
  fake.startImpl = null
  fake.startCount = 0
  fake.stopCount = 0
  fake.sends = []
  fake.clientLanguage = ''
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('switch and registration', () => {
  it('turns the bar on by the build switch even without barOn, and draws no per-box strip', () => {
    // The single Dictate bar is switched on (DICTATION_BAR_ON true), so the provider mounts it without barOn.
    expect(DICTATION_BAR_ON).toBe(true)
    renderBar(
      <>
        <Probe />
        <BoxDictation boxKey="plain" label="Plain" boxRef={createRef()} value="" onChange={() => undefined} />
      </>,
      { barOn: false },
    )
    expect(latest).not.toBeNull()
    expect(document.querySelector('.box-dictation')).toBeNull()
    expect(screen.queryByRole('button', { name: /Dictate/ })).toBeNull()
  })

  it('BoxDictation registers its box as a target in bar mode and draws no per-box strip', () => {
    const Harness = () => {
      const [value, setValue] = useState('Hello world')
      const ref = useRef<HTMLTextAreaElement | null>(null)
      return (
        <>
          <textarea
            aria-label="box-plain"
            ref={ref}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="plain" label="Paragraph 4" tab="sections" />
        </>
      )
    }
    renderBar(
      <>
        <Probe />
        <Harness />
      </>,
      { tab: 'sections' },
    )
    expect(document.querySelector('.box-dictation')).toBeNull()
    const box = focusBox('plain')
    expect(bar().target).toEqual({ boxKey: 'plain', label: 'Paragraph 4', tab: 'sections', visible: true })
    expect(box.value).toBe('Hello world')
  })
})

describe('target registry (DDEC 2)', () => {
  it('makes the last focused registered box the target, with the box\'s own numbered label', () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p3" label="Paragraph 3" />
        <BarBox boxKey="p4" label="Paragraph 4" />
      </>,
    )
    expect(bar().target).toBeNull()
    focusBox('p3')
    expect(bar().target).toMatchObject({ boxKey: 'p3', label: 'Paragraph 3', visible: true })
    focusBox('p4')
    expect(bar().target).toMatchObject({ boxKey: 'p4', label: 'Paragraph 4', visible: true })
  })

  it('locks the target from Start until Discard, so focusing another box does not move it', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p3" label="Paragraph 3" />
        <BarBox boxKey="p4" label="Paragraph 4" />
      </>,
    )
    focusBox('p3')
    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    focusBox('p4')
    expect(bar().target?.boxKey).toBe('p3')
    await click('Discard dictated text')
    expect(bar().phase).toBe('idle')
    focusBox('p4')
    expect(bar().target?.boxKey).toBe('p4')
  })

  it('keeps the target and its label when the box unmounts, with visible false, and shows it again', async () => {
    const onShowTarget = vi.fn()
    const Harness = () => {
      const [shown, setShown] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setShown((now) => !now)}>
            Toggle box
          </button>
          {shown ? <BarBox boxKey="p1" label="Paragraph 1" tab="sections" /> : null}
        </>
      )
    }
    renderBar(
      <>
        <Probe />
        <Harness />
      </>,
      { tab: 'sections', onShowTarget },
    )
    focusBox('p1')
    expect(bar().target).toMatchObject({ boxKey: 'p1', label: 'Paragraph 1', visible: true })
    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(bar().target).toMatchObject({ boxKey: 'p1', label: 'Paragraph 1', visible: false })
    await click('Show target')
    expect(onShowTarget).toHaveBeenCalledWith('sections', 'p1')
    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(bar().target).toMatchObject({ boxKey: 'p1', visible: true })
  })

  it('a tab change while idle clears the target; while locked it stays with visible false', async () => {
    const view = renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" tab="sections" />
      </>,
      { tab: 'sections' },
    )
    focusBox('p1')
    expect(bar().target?.boxKey).toBe('p1')
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={ENABLED}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl="https://relay.example.test"
          accountKey="acct-1"
          draftKey="draft-1"
          barOn
          tab="questions"
        >
          <Probe />
          <BarBox boxKey="p1" label="Paragraph 1" tab="sections" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    expect(bar().target).toBeNull()

    focusBox('p1')
    await click('Start dictation')
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={ENABLED}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl="https://relay.example.test"
          accountKey="acct-1"
          draftKey="draft-1"
          barOn
          tab="questions"
        >
          <Probe />
          <BarBox boxKey="p1" label="Paragraph 1" tab="sections" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    expect(bar().target?.boxKey).toBe('p1')
    expect(bar().target?.visible).toBe(false)
  })
})

describe('phases, text and gaps', () => {
  it('maps asking/recording to listening, finishing to writing, and settled after stop to review', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    await emit()
    expect(fake.sends).toHaveLength(1)
    await click('Stop dictation')
    expect(bar().phase).toBe('writing')
    await reply(0, ok('first phrase'))
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('first phrase')
    expect(bar().canInsert).toBe(true)
  })

  it('appends arriving phrases after the advocate\'s edits and reports the newest range', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await emit()
    await reply(0, ok('one'))
    expect(bar().text).toBe('one')
    expect(bar().newest).toEqual({ start: 0, end: 3 })
    fireEvent.change(screen.getByLabelText('Bar text'), { target: { value: 'my own edit' } })
    expect(bar().text).toBe('my own edit')
    expect(bar().newest).toBeNull()
    await reply(1, ok('two'))
    expect(bar().text).toBe('my own edit two')
    expect(bar().newest).toEqual({ start: 12, end: 15 })
    await click('Stop dictation')
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('my own edit two')
  })

  it('turns failed parts into gaps with their real part timings after the join, blocks Insert and retries or drops them', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await emit()
    await reply(0, ok('kept words'))
    await reply(1, { ok: false, error: 'offline' })
    await click('Stop dictation')
    expect(bar().phase).toBe('review')
    // After the P3a+P3b+P4 join, useDictation gives real part startMs/endMs: each emit() is 4000 ms, so the
    // second part is 4-8 s of the recording, not the 0/0 placeholder the pre-join bar assumed.
    expect(bar().gaps).toEqual([{ id: 2, startMs: 4000, endMs: 8000, retryable: true }])
    expect(bar().canInsert).toBe(false)

    await click('Retry gap 2')
    expect(bar().phase).toBe('writing')
    expect(fake.sends).toHaveLength(3)
    await reply(2, ok('second part'))
    expect(bar().gaps).toEqual([])
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('kept words second part')
    expect(bar().canInsert).toBe(true)
  })

  it('dropping the last gap lets Insert go; retry and drop wait while listening', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await reply(0, { ok: false, error: 'offline' })
    await click('Stop dictation')
    expect(bar().gaps).toHaveLength(1)
    expect(bar().canInsert).toBe(false)

    // A new recording while a gap is open: retry and drop are refused until it stops again.
    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    const sendsBefore = fake.sends.length
    await click('Retry gap 1')
    expect(fake.sends).toHaveLength(sendsBefore)
    await click('Drop gap 1')
    expect(bar().gaps).toHaveLength(1)
    await emit()
    await click('Stop dictation')
    await reply(1, ok('after the gap'))
    expect(bar().phase).toBe('review')
    await click('Drop gap 1')
    expect(bar().gaps).toEqual([])
    expect(bar().canInsert).toBe(true)
  })

  it('a non-retryable failed part is a gap that cannot be retried, only dropped', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await reply(0, { ok: false, error: 'piece_charged' })
    await click('Stop dictation')
    // After the P3a+P3b+P4 join, useDictation gives real part startMs/endMs: the one 4000 ms part is 0-4 s.
    expect(bar().gaps).toEqual([{ id: 1, startMs: 0, endMs: 4000, retryable: false }])
  })

  it('measures the listening time and freezes it at Stop', async () => {
    vi.useFakeTimers()
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(bar().elapsedMs).toBe(3000)
    await emit()
    await click('Stop dictation')
    expect(bar().phase).toBe('writing')
    expect(bar().elapsedMs).toBe(3000)
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(bar().elapsedMs).toBe(3000)
  })
})

describe('insert, maxLength and undo (DDEC 2, 6, 7)', () => {
  it('inserts at the caret recorded on focusout, puts the caret after it and offers one-step undo', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" initial="Hello world" />
      </>,
    )
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(5, 5)
    fireEvent.blur(box)
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('received words'))
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    expect(box.value).toBe('Hello received words world')
    expect(document.activeElement).toBe(box)
    expect(box.selectionStart).toBe(20)
    expect(bar().text).toBe('')
    expect(bar().canUndo).toBe(true)
    expect(bar().phase).toBe('idle')

    await click('Undo insert')
    expect(box.value).toBe('Hello world')
    expect(bar().canUndo).toBe(false)
  })

  it('inserts at the end when the box changed since the caret was kept, and undo goes once only', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" initial="Hello world" />
      </>,
    )
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    fireEvent.focus(box)
    box.setSelectionRange(2, 2)
    fireEvent.blur(box)
    fireEvent.change(box, { target: { value: 'Hello world again' } })
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('there'))
    await click('Insert dictated text')
    expect(box.value).toBe('Hello world again there')
    expect(bar().canUndo).toBe(true)
    // Any edit in the box ends the undo offer.
    fireEvent.change(box, { target: { value: 'Hello world again there!' } })
    expect(bar().canUndo).toBe(false)
  })

  it('refuses an insert past maxLength, keeping both texts and saying how many characters to remove', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" initial="abcd" maxLength={6} />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('efgh'))
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    expect(box.value).toBe('abcd')
    expect(bar().text).toBe('efgh')
    expect(bar().canInsert).toBe(true)
    expect(bar().errorText).toBe('This text is 3 characters too long for this box. Remove 3 characters to insert it.')
  })

  it('does not start without a target and refuses Insert while the target box is gone', async () => {
    const Harness = () => {
      const [shown, setShown] = useState(true)
      return (
        <>
          <button type="button" onClick={() => setShown((now) => !now)}>
            Toggle box
          </button>
          {shown ? <BarBox boxKey="p1" label="Paragraph 1" /> : null}
        </>
      )
    }
    renderBar(
      <>
        <Probe />
        <Harness />
      </>,
    )
    await click('Start dictation')
    expect(bar().phase).toBe('idle')
    expect(fake.startCount).toBe(0)

    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('words'))
    expect(bar().canInsert).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle box' }))
    expect(bar().canInsert).toBe(false)
    expect(bar().text).toBe('words')
    expect(bar().target?.visible).toBe(false)
  })

  it('showTarget calls onShowTarget then scrolls to and focuses the mounted box', async () => {
    const scrollIntoView = vi.fn()
    const onShowTarget = vi.fn()
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" tab="sections" />
      </>,
      { tab: 'sections', onShowTarget },
    )
    const box = focusBox('p1')
    Object.defineProperty(box, 'scrollIntoView', { value: scrollIntoView, configurable: true })
    box.blur()
    await click('Show target')
    expect(onShowTarget).toHaveBeenCalledWith('sections', 'p1')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    expect(document.activeElement).toBe(box)
  })
})

describe('language, errors and account switch', () => {
  it('maps mixed to the core mix, persists the choice and waits while listening', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    expect(bar().language).toBe('en')
    await click('Language mixed')
    expect(bar().language).toBe('mixed')
    expect(window.localStorage.getItem('arzi.dictation.language')).toBe('mix')
    expect(fake.clientLanguage).toBe('mix')
    focusBox('p1')
    await click('Start dictation')
    await click('Language hi')
    expect(bar().language).toBe('mixed')
  })

  it('speaks plain words when the microphone is denied', async () => {
    fake.startImpl = async () => {
      throw new RecorderStartError('mic_denied', 'The microphone is not allowed')
    }
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    expect(bar().phase).toBe('error')
    expect(bar().errorText).toBe('The microphone is not allowed. Allow it for this page and try again.')
  })

  it('discard clears the text, gaps and newest range and returns to idle', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await emit()
    await reply(0, ok('one'))
    await reply(1, { ok: false, error: 'offline' })
    await click('Stop dictation')
    expect(bar().gaps).toHaveLength(1)
    await click('Discard dictated text')
    expect(bar().phase).toBe('idle')
    expect(bar().text).toBe('')
    expect(bar().gaps).toEqual([])
    expect(bar().newest).toBeNull()
    expect(bar().canInsert).toBe(false)
  })

  it('an account switch clears the target and text and refuses the old account\'s late reply', async () => {
    const view = renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    expect(bar().phase).toBe('writing')
    const stale = fake.sends[0]
    view.rerender(
      <UiLangProvider value="en">
        <BoxDictationProvider
          status={ENABLED}
          language="en"
          getIdToken={getIdToken}
          relayBaseUrl="https://relay.example.test"
          accountKey="acct-2"
          draftKey="draft-1"
          barOn
        >
          <Probe />
          <BarBox boxKey="p1" label="Paragraph 1" />
        </BoxDictationProvider>
      </UiLangProvider>,
    )
    expect(bar().phase).toBe('idle')
    expect(bar().target).toBeNull()
    expect(bar().text).toBe('')
    await act(async () => {
      stale?.resolve(ok('old account words'))
      for (let i = 0; i < 30; i += 1) await Promise.resolve()
    })
    expect(bar().text).toBe('')
    expect(bar().gaps).toEqual([])
    expect(bar().target).toBeNull()
  })
})

describe('draft guard reads bar state (DDEC 7)', () => {
  it('is pending through listening, writing, review and open gaps, and clear after Insert', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
      { guardRef },
    )
    expect(guardRef.current?.hasPending()).toBe(false)
    focusBox('p1')
    await click('Start dictation')
    expect(guardRef.current?.hasPending()).toBe(true)
    await emit()
    expect(guardRef.current?.hasPending()).toBe(true)
    await click('Stop dictation')
    expect(bar().phase).toBe('writing')
    expect(guardRef.current?.hasPending()).toBe(true)
    await reply(0, ok('first'))
    expect(bar().phase).toBe('review')
    expect(guardRef.current?.hasPending()).toBe(true)

    await emit()
    await click('Stop dictation')
    await reply(1, { ok: false, error: 'offline' })
    expect(bar().gaps).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)

    await click('Drop gap 2')
    expect(bar().gaps).toEqual([])
    expect(guardRef.current?.hasPending()).toBe(true)
    await click('Insert dictated text')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('stopRecording stops the microphone at once', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
      { guardRef },
    )
    focusBox('p1')
    await click('Start dictation')
    expect(fake.stopCount).toBe(0)
    await act(async () => {
      guardRef.current?.stopRecording()
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(fake.stopCount).toBe(1)
    expect(bar().phase).not.toBe('listening')
  })
})

describe('per-box strips are gone with the bar on', () => {
  it('draws no per-box Dictate button or language select under any box', () => {
    // With DICTATION_BAR_ON true every BoxDictation only registers its box; the one button is in the header.
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="plain" label="Plain" />
      </>,
      { barOn: false },
    )
    focusBox('plain')
    expect(bar().target).not.toBeNull()
    expect(document.querySelector('.dictate__button')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dictate: Plain' })).toBeNull()
    expect(screen.queryByLabelText('Dictation language')).toBeNull()
  })
})

// ---- Repair R2b: findings from BRV-deepseek (DS) and BRV-opus (OP) ------------------------------------------

const reportSecondsStable = vi.fn((_seconds: number): void => undefined)
const setLanguageStable = vi.fn((_language: 'en' | 'hi' | 'mix'): void => undefined)

const DirectHost = ({
  accountKey,
  recoveredParts,
  onLateText,
  pendingText,
  onPendingTextTaken,
}: {
  accountKey: string
  recoveredParts?: readonly RecoveredFailedPart[]
  onLateText?: (text: string, accountKey?: string) => void
  pendingText?: string
  onPendingTextTaken?: () => void
}) => {
  const pendingRef = useRef<(() => boolean) | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  return (
    <UiLangProvider value="en">
      <DictationBarProvider
        enabled
        secondsLeft={300}
        reportSecondsLeft={reportSecondsStable}
        language="en"
        setLanguage={setLanguageStable}
        getIdToken={getIdToken}
        relayBaseUrl="https://relay.example.test"
        accountKey={accountKey}
        draftKey="draft-1"
        {...(recoveredParts === undefined ? {} : { recoveredParts })}
        {...(onLateText === undefined ? {} : { onLateText })}
        {...(pendingText === undefined ? {} : { pendingText })}
        {...(onPendingTextTaken === undefined ? {} : { onPendingTextTaken })}
        pendingRef={pendingRef}
        stopRef={stopRef}
      >
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </DictationBarProvider>
    </UiLangProvider>
  )
}

const focusBoxAtEnd = (boxKey: string): HTMLTextAreaElement => {
  const box = focusBox(boxKey)
  box.setSelectionRange(box.value.length, box.value.length)
  fireEvent.select(box)
  return box
}

describe('repair R2b: visibility and pagehide stop the bar recorder (DS H2)', () => {
  it('stops the one recorder on visibilitychange to hidden and on pagehide', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    focusBox('p1')
    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(fake.stopCount).toBe(1)
    expect(bar().phase).not.toBe('listening')

    await click('Start dictation')
    expect(bar().phase).toBe('listening')
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'))
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(fake.stopCount).toBe(2)
    expect(bar().phase).not.toBe('listening')
  })
})

describe('repair R2b: Insert after every ending (DS H3, OP M3)', () => {
  it('goes to review when the day is used up while recording, keeping the paused line, and Insert works', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    const box = focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('used up words', 0))
    await act(async () => {
      for (let i = 0; i < 30; i += 1) await Promise.resolve()
    })
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('used up words')
    expect(bar().errorText).toBe('Your time for dictation today is used up. Come back tomorrow.')
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    expect(box.value).toBe('Hello world used up words')
    expect(bar().text).toBe('')
  })

  it('treats a paused refusal with text as a locked review phase where Insert works once the gap is dropped', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
        <BarBox boxKey="p2" label="Paragraph 2" />
      </>,
    )
    const box = focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('first words'))
    await emit()
    await reply(1, { ok: false, error: 'paused' })
    expect(bar().phase).toBe('review')
    expect(bar().errorText).toBe('Your time for dictation today is used up. Come back tomorrow.')
    expect(bar().gaps).toHaveLength(1)
    focusBox('p2')
    expect(bar().target?.boxKey).toBe('p1')
    await click('Drop gap 2')
    expect(bar().gaps).toEqual([])
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    expect(box.value).toBe('Hello world first words')
  })

  it('treats a queue-stopping refusal with text as a locked review phase, keeping the error line', async () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
        <BarBox boxKey="p2" label="Paragraph 2" />
      </>,
    )
    const box = focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('kept words'))
    await emit()
    await reply(1, { ok: false, error: 'signed_out' })
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('kept words')
    expect(bar().errorText).toBe('You are signed out. Sign in again to dictate.')
    expect(bar().gaps).toHaveLength(1)
    expect(bar().canInsert).toBe(false)
    focusBox('p2')
    expect(bar().target?.boxKey).toBe('p1')
    await click('Drop gap 2')
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    expect(box.value).toBe('Hello world kept words')
  })

  it('keeps the text insertable after dictation is switched off mid-recording and back on', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('before switch off'))
    expect(bar().text).toBe('before switch off')
    view.rerender(barTree(ui, { status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().text).toBe('before switch off')
    view.rerender(barTree(ui, { status: ENABLED }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().phase).toBe('review')
    expect(bar().canInsert).toBe(true)
    await click('Insert dictated text')
    expect((screen.getByLabelText('box-p1') as HTMLTextAreaElement).value).toBe('Hello world before switch off')
  })
})

describe('repair R2b: the guard counts bar text and gaps with enabled false (OP M4)', () => {
  it('counts bar text after the switch turns off', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('kept words'))
    expect(guardRef.current?.hasPending()).toBe(true)
    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().text).toBe('kept words')
    expect(guardRef.current?.hasPending()).toBe(true)
  })

  it('counts open gaps after the switch turns off', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await reply(0, { ok: false, error: 'offline' })
    expect(bar().gaps).toHaveLength(1)
    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().gaps).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)
  })
})

describe('repair R2b: bar text survives an unmount and is read back on remount (OP M2)', () => {
  it('hands the bar text to the kept store on unmount and reads it back into the bar, clearing the copy', async () => {
    const handed: string[] = []
    const onLateText = (text: string): void => {
      handed.push(text)
    }
    const view = render(<DirectHost accountKey="acct-1" onLateText={onLateText} />)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await reply(0, ok('kept words'))
    expect(bar().text).toBe('kept words')

    // The bar provider unmounts (the switch is always on, so this is the only way it closes): the text reaches
    // the outer kept store through onLateText and is never dropped.
    view.unmount()
    expect(handed).toEqual(['kept words'])

    // The bar mounts again under the same key; the kept copy comes back into the bar in review and is cleared.
    const taken = vi.fn()
    const again = render(<DirectHost accountKey="acct-1" pendingText="kept words" onPendingTextTaken={taken} />)
    expect(bar().text).toBe('kept words')
    expect(bar().phase).toBe('review')
    expect(taken).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
    focusBoxAtEnd('p1')
    await click('Insert dictated text')
    expect((screen.getByLabelText('box-p1') as HTMLTextAreaElement).value).toBe('Hello world kept words')
    again.unmount()
  })
})

describe('repair R2b: useDictationTarget and the bar value (OP M5, DS M1)', () => {
  it('keeps the bar context object identical while typing in a registered box', () => {
    renderBar(
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>,
    )
    const first = bar()
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'typing here' } })
    expect(box.value).toBe('typing here')
    expect(bar()).toBe(first)
  })
})

describe('repair R2b: recovered parts for a new account and a draft reset (DS L3, DS L4)', () => {
  it('takes in recovered failed parts supplied for the new account', () => {
    const EMPTY: readonly RecoveredFailedPart[] = []
    const piece = { bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 4000 }
    const part: RecoveredFailedPart = { error: 'offline', piece, startMs: 12_000, endMs: 16_000 }
    const view = render(<DirectHost accountKey="acct-1" recoveredParts={EMPTY} />)
    expect(bar().gaps).toEqual([])
    view.rerender(<DirectHost accountKey="acct-2" recoveredParts={[part]} />)
    expect(bar().gaps).toEqual([{ id: 1, startMs: 12_000, endMs: 16_000, retryable: true }])
    expect(Array.from(piece.bytes)).toEqual([1, 2, 3, 4])
  })

  it('resets bar text, target and undo on a draftKey change', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('words'))
    await click('Insert dictated text')
    expect(bar().canUndo).toBe(true)
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await reply(1, ok('next words'))
    expect(bar().text).toBe('next words')
    expect(bar().target?.boxKey).toBe('p1')

    view.rerender(barTree(ui, { draftKey: 'draft-2' }))
    expect(bar().text).toBe('')
    expect(bar().target).toBeNull()
    expect(bar().canUndo).toBe(false)
    expect(bar().phase).toBe('idle')
  })
})

describe('repair R2b: late text is stored under the account that recorded it (OP L3)', () => {
  it('passes the account captured at start to the late-text callback', async () => {
    const late: Array<{ text: string; account?: string }> = []
    const onLateText = (text: string, account?: string): void => {
      late.push(account === undefined ? { text } : { text, account })
    }
    const view = render(<DirectHost accountKey="acct-1" onLateText={onLateText} />)
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    expect(bar().phase).toBe('writing')
    const stale = fake.sends[0]
    view.rerender(<DirectHost accountKey="acct-2" onLateText={onLateText} />)
    expect(bar().text).toBe('')
    await act(async () => {
      stale?.resolve(ok('old account words'))
      for (let i = 0; i < 30; i += 1) await Promise.resolve()
    })
    expect(late).toEqual([{ text: 'old account words', account: 'acct-1' }])
    expect(bar().text).toBe('')
  })

  it('never shows or counts the old account late reply for the new account', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    const stale = fake.sends[0]
    view.rerender(barTree(ui, { guardRef, accountKey: 'acct-2' }))
    await act(async () => {
      stale?.resolve(ok('old account words'))
      for (let i = 0; i < 30; i += 1) await Promise.resolve()
    })
    expect(bar().text).toBe('')
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
    expect(guardRef.current?.hasPending()).toBe(false)
  })
})

// ---- Repair R3: NEW-1, OP M3 switch-off, OP M2 late text into a mounted bar, undo invalidation ---------------

describe('repair R3: dictation switched off keeps what was said in review (NEW-1, OP M3)', () => {
  it('keeps phase review, a switched-off line and Insert working while disabled, and clears the guard', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('kept words'))
    expect(bar().phase).toBe('review')

    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().enabled).toBe(false)
    expect(bar().phase).toBe('review')
    expect(bar().text).toBe('kept words')
    expect(bar().errorText).toBe('Dictation is switched off.')
    expect(bar().canInsert).toBe(true)
    expect(guardRef.current?.hasPending()).toBe(true)

    // Inserting already-transcribed text needs no service, so it works while disabled.
    await click('Insert dictated text')
    expect((screen.getByLabelText('box-p1') as HTMLTextAreaElement).value).toBe('Hello world kept words')
    expect(bar().text).toBe('')
    expect(bar().phase).toBe('idle')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('keeps a paid reply that lands after dictation is switched off while its piece is in flight (PR 48 b)', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    expect(fake.sends).toHaveLength(1)

    // Switch off before the relay replies: the piece already reached the relay and may be charged.
    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().enabled).toBe(false)

    await reply(0, ok('paid words'))
    expect(bar().text).toBe('paid words')
    expect(bar().phase).toBe('review')
    expect(bar().canInsert).toBe(true)

    await click('Insert dictated text')
    expect((screen.getByLabelText('box-p1') as HTMLTextAreaElement).value).toBe('Hello world paid words')
  })

  it('keeps an unsent piece as a retryable gap when the bar is switched off (PR 48 b)', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await emit()
    expect(fake.sends).toHaveLength(1)

    view.rerender(barTree(ui, { status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    // The second piece never reached the relay: no new dispatch after switch-off, and its sound is a gap.
    expect(fake.sends).toHaveLength(1)
    expect(bar().gaps).toHaveLength(1)
    expect(bar().gaps[0]?.retryable).toBe(true)
  })

  it('clears the guard through Discard while disabled when the bar holds text', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('kept words'))
    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().phase).toBe('review')
    expect(guardRef.current?.hasPending()).toBe(true)

    await click('Discard dictated text')
    expect(bar().text).toBe('')
    expect(bar().phase).toBe('idle')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('keeps gaps in review while disabled, refuses Retry and clears them on Discard', async () => {
    const guardRef = createRef<DictationDraftGuard | null>()
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui, { guardRef })
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, { ok: false, error: 'offline' })
    expect(bar().gaps).toHaveLength(1)

    view.rerender(barTree(ui, { guardRef, status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().phase).toBe('review')
    expect(bar().gaps).toHaveLength(1)
    expect(guardRef.current?.hasPending()).toBe(true)

    // Retry would call the speech service, so it does nothing while switched off.
    const sendsBefore = fake.sends.length
    await click('Retry gap 1')
    expect(fake.sends).toHaveLength(sendsBefore)

    await click('Discard dictated text')
    expect(bar().gaps).toEqual([])
    expect(bar().phase).toBe('idle')
    expect(guardRef.current?.hasPending()).toBe(false)
  })

  it('shows the switched-off line in Hindi through the interface language', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBox('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('kept words'))
    view.rerender(barTree(ui, { lang: 'hi', status: { enabled: false, secondsLeftToday: 0 } }))
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve()
    })
    expect(bar().errorText).toBe('बोलकर लिखना बंद है।')
  })
})

describe('repair R3: late text for the bar key is appended while the bar is already mounted (OP M2)', () => {
  it('appends a late reply from an earlier inner provider as soon as it lands', async () => {
    const handed: string[] = []
    const onLateText = (text: string): void => {
      handed.push(text)
    }
    const view = render(<DirectHost accountKey="acct-1" onLateText={onLateText} />)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    const stale = fake.sends[0]
    expect(bar().phase).toBe('writing')

    // The bar provider unmounts while its reply is still on its way; the outer kept store receives the late reply.
    view.unmount()
    await act(async () => {
      stale?.resolve(ok('late words'))
      for (let i = 0; i < 40; i += 1) await Promise.resolve()
    })
    expect(handed).toContain('late words')

    // The bar comes back with a fresh inner provider under the same bar key; the kept text is read into it.
    const again = render(<DirectHost accountKey="acct-1" pendingText={handed[handed.length - 1] ?? ''} />)
    expect(bar().text).toBe('late words')
    expect(bar().phase).toBe('review')
    again.unmount()
  })

  it('appends pendingText that changes after mount without touching the advocate\'s edits', () => {
    const taken: number[] = []
    const onPendingTextTaken = (): void => {
      taken.push(1)
    }
    const view = render(<DirectHost accountKey="acct-1" pendingText="" onPendingTextTaken={onPendingTextTaken} />)
    expect(bar().text).toBe('')
    expect(taken).toEqual([])

    view.rerender(<DirectHost accountKey="acct-1" pendingText="first late" onPendingTextTaken={onPendingTextTaken} />)
    expect(bar().text).toBe('first late')
    expect(bar().phase).toBe('review')
    expect(taken).toHaveLength(1)

    // The outer provider clears the kept copy once it is taken; nothing changes.
    view.rerender(<DirectHost accountKey="acct-1" pendingText="" onPendingTextTaken={onPendingTextTaken} />)
    expect(bar().text).toBe('first late')

    // A second late text appends after the first, with a space.
    view.rerender(<DirectHost accountKey="acct-1" pendingText="second late" onPendingTextTaken={onPendingTextTaken} />)
    expect(bar().text).toBe('first late second late')
    expect(taken).toHaveLength(2)
  })
})

describe('repair R3: undo invalidation on a programmatic change with no event', () => {
  it('disables Undo insert when the box value changes without an input or change event', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('words'))
    await click('Insert dictated text')
    expect(bar().canUndo).toBe(true)

    // A programmatic change to the DOM value, with no input or change event.
    const box = screen.getByLabelText('box-p1') as HTMLTextAreaElement
    box.value = 'changed by a script'
    // A parent render of the provider is enough: the undo check compares the box's value on every render.
    act(() => {
      view.rerender(barTree(ui))
    })
    expect(bar().canUndo).toBe(false)
  })

  it('keeps Undo insert offered while the box still equals the inserted value', async () => {
    const ui = (
      <>
        <Probe />
        <BarBox boxKey="p1" label="Paragraph 1" />
      </>
    )
    const view = renderBar(ui)
    focusBoxAtEnd('p1')
    await click('Start dictation')
    await emit()
    await click('Stop dictation')
    await reply(0, ok('words'))
    await click('Insert dictated text')
    expect(bar().canUndo).toBe(true)
    act(() => {
      view.rerender(barTree(ui))
    })
    expect(bar().canUndo).toBe(true)
  })
})
