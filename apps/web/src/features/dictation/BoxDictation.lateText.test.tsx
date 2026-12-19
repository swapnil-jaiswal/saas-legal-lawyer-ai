// A real DictateButton inside BoxDictation: a reply that arrives after the box left the screen is kept by the
// provider under the box's key and comes back with Insert and Discard when the same box returns.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'
import { DICTATION_NOTICE_KEY } from './DictateButton'
import type { DictationRecorder, RecorderOptions } from './recorder'

const host = vi.hoisted(() => ({
  options: null as RecorderOptions | null,
}))

vi.mock('./browserRecorder', () => ({
  createBrowserRecorder: (options: RecorderOptions): DictationRecorder => {
    host.options = options
    return {
      mime: 'audio/webm;codecs=opus',
      start: () => Promise.resolve(),
      stop: () => Promise.resolve(),
    }
  },
}))

const flush = async (): Promise<void> => {
  for (let i = 0; i < 25; i += 1) await Promise.resolve()
}

const okAnswer = (text: string, secondsLeftToday = 300) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
})

const getIdToken = (): string => 'made-up-token'

const Harness = ({ second }: { second?: boolean }) => {
  const [shown, setShown] = useState(true)
  const [value, setValue] = useState('Hello world')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  const otherRef = useRef<HTMLTextAreaElement | null>(null)
  const [other, setOther] = useState('Beta')
  return (
    <>
      <button type="button" onClick={() => setShown((now) => !now)}>
        {shown ? 'Hide box' : 'Show box'}
      </button>
      {shown ? (
        <textarea aria-label="box-Fact 1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      ) : null}
      {shown ? <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey="fact-1" label="Fact 1" /> : null}
      {second === true ? (
        <>
          <textarea aria-label="box-Fact 2" ref={otherRef} value={other} onChange={(event) => setOther(event.target.value)} />
          <BoxDictation boxRef={otherRef} value={other} onChange={setOther} boxKey="fact-2" label="Fact 2" />
        </>
      ) : null}
    </>
  )
}

const mount = (ui: React.ReactNode, fetchImpl: ReturnType<typeof vi.fn>) =>
  render(
    <UiLangProvider value="en">
      <BoxDictationProvider
        status={{ enabled: true, secondsLeftToday: 600 }}
        language="en"
        getIdToken={getIdToken}
        relayBaseUrl="https://relay.example.test"
        accountKey="acct-1"
        draftKey="draft-1"
        fetchImpl={fetchImpl as unknown as typeof fetch}
      >
        {ui}
      </BoxDictationProvider>
    </UiLangProvider>,
  )

const rowOf = (box: HTMLTextAreaElement): HTMLElement => {
  const row = box.nextElementSibling
  if (row === null || !row.classList.contains('box-dictation')) throw new Error('no Dictate row after the box')
  return row as HTMLElement
}

const pendingFetch = (): { fetchImpl: ReturnType<typeof vi.fn>; resolve: (text: string) => void } => {
  let resolveFetch: (value: unknown) => void = () => undefined
  const fetchImpl = vi.fn(
    () =>
      new Promise((resolve) => {
        resolveFetch = resolve
      }),
  )
  return {
    fetchImpl,
    resolve: (text: string) => {
      resolveFetch(okAnswer(text, 280))
    },
  }
}

const deferredFetches = (): { fetchImpl: ReturnType<typeof vi.fn>; resolveAt: (index: number, text: string) => void } => {
  const resolvers: ((value: unknown) => void)[] = []
  const fetchImpl = vi.fn(
    () =>
      new Promise((resolve) => {
        resolvers.push(resolve)
      }),
  )
  return {
    fetchImpl,
    resolveAt: (index: number, text: string) => {
      const resolve = resolvers[index]
      if (resolve === undefined) throw new Error(`no fetch ${index}`)
      resolve(okAnswer(text, 280))
    },
  }
}

const startWithPendingReply = async (): Promise<void> => {
  const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
  box.focus()
  box.setSelectionRange(5, 5)
  await act(async () => {
    fireEvent.click(within(rowOf(box)).getByRole('button', { name: 'Dictate: Fact 1' }))
    await flush()
  })
  await act(async () => {
    host.options?.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs: 5_000 })
    await flush()
  })
}

beforeEach(() => {
  host.options = null
  window.localStorage.clear()
  window.localStorage.setItem(DICTATION_NOTICE_KEY, 'seen')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a late reply after the box left the screen', () => {
  it('shows up as the kept preview with Insert and Discard when the same boxKey returns', async () => {
    const pending = pendingFetch()
    mount(<Harness />, pending.fetchImpl)
    await startWithPendingReply()
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()

    await act(async () => {
      pending.resolve('late words')
      await flush()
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

  it('keeps the newer live preview when an older reply lands after the box returned and recorded again (PR 47)', async () => {
    const pending = deferredFetches()
    mount(<Harness />, pending.fetchImpl)

    // First recording: its reply is still on its way when the box leaves the screen.
    await startWithPendingReply()
    expect(pending.fetchImpl).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))
    expect(screen.queryByLabelText('box-Fact 1')).toBeNull()

    // The box returns and records again; the newer text appears in the live preview.
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    await startWithPendingReply()
    expect(pending.fetchImpl).toHaveBeenCalledTimes(2)
    await act(async () => {
      pending.resolveAt(1, 'newer words')
      await flush()
    })
    expect(screen.getByLabelText('Text to check')).toHaveValue('newer words')

    // The older reply lands last: it must never replace or erase the advocate's newer words.
    await act(async () => {
      pending.resolveAt(0, 'older words')
      await flush()
    })
    const preview = screen.getByLabelText('Text to check') as HTMLTextAreaElement
    expect(preview.value).toContain('newer words')
    expect(preview.value).toContain('older words')

    // Stop the newer recording, then Insert: both the newer and the late words reach the box.
    fireEvent.click(screen.getByRole('button', { name: /^Stop/ }))
    await act(async () => {
      await flush()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
    const box = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(box.value).toBe('Hello newer words older words world')
  })

  it('keeps nothing when the late reply is empty', async () => {
    const pending = pendingFetch()
    mount(<Harness />, pending.fetchImpl)
    await startWithPendingReply()
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))

    await act(async () => {
      pending.resolve('   ')
      await flush()
    })
    expect(screen.queryByRole('region', { name: 'Dictated text not yet inserted' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    const row = rowOf(returned)
    expect(within(row).queryByText('Dictated text not yet inserted')).toBeNull()
    expect(within(row).getByRole('button', { name: 'Dictate: Fact 1' })).toBeTruthy()
  })

  it('never shows the late reply in another box key', async () => {
    const pending = pendingFetch()
    mount(<Harness second />, pending.fetchImpl)
    await startWithPendingReply()
    fireEvent.click(screen.getByRole('button', { name: 'Hide box' }))

    await act(async () => {
      pending.resolve('late words')
      await flush()
    })
    const other = screen.getByLabelText('box-Fact 2') as HTMLTextAreaElement
    const otherRow = rowOf(other)
    expect(within(otherRow).queryByText('Dictated text not yet inserted')).toBeNull()
    expect(within(otherRow).queryByRole('button', { name: 'Insert' })).toBeNull()
    const card = screen.getByRole('region', { name: 'Dictated text not yet inserted' })
    expect(within(card).getByText('late words')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Show box' }))
    const returned = screen.getByLabelText('box-Fact 1') as HTMLTextAreaElement
    expect(within(rowOf(returned)).getByLabelText('Text to check')).toHaveValue('late words')
    expect(within(rowOf(other)).queryByText('Dictated text not yet inserted')).toBeNull()
  })
})
