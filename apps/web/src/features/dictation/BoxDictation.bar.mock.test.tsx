// The bar reads P3b's optional fields (level, a part's startMs/endMs) without requiring them: present values
// reach the bar state and gaps; missing values count as 0. useDictation is mocked to hand over controlled parts.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictationProvider } from './BoxDictation'
import { useDictationBar, useDictationTarget } from './dictationBar'
import type { DictationBar } from './dictationBar'

interface FakeApi {
  state: 'idle' | 'asking' | 'recording' | 'finishing' | 'paused' | 'error'
  text: string
  parts: { id: number; state: 'sending' | 'done' | 'failed'; text: string; error?: string; startMs?: number; endMs?: number }[]
  secondsLeft: number
  failedCount: number
  error: string | null
  level?: number
  start: ReturnType<typeof vi.fn<() => Promise<void>>>
  stop: ReturnType<typeof vi.fn<() => Promise<void>>>
  retryFailed: ReturnType<typeof vi.fn<(id?: number) => Promise<void>>>
  dropFailed: ReturnType<typeof vi.fn<(id?: number) => void>>
  halt: ReturnType<typeof vi.fn<() => void>>
  discard: ReturnType<typeof vi.fn<() => void>>
}

let api: FakeApi

vi.mock('./useDictation', () => ({
  useDictation: () => api,
}))

const makeApi = (over: Partial<FakeApi> = {}): FakeApi => ({
  state: 'idle',
  text: '',
  parts: [],
  secondsLeft: 100,
  failedCount: 0,
  error: null,
  start: vi.fn(async () => undefined),
  stop: vi.fn(async () => undefined),
  retryFailed: vi.fn(async () => undefined),
  dropFailed: vi.fn(),
  halt: vi.fn(),
  discard: vi.fn(),
  ...over,
})

let latest: DictationBar | null = null

const Probe = () => {
  const bar = useDictationBar()
  latest = bar
  if (bar === null) return <p>no bar</p>
  return (
    <div>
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
    </div>
  )
}

const Target = () => {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useDictationTarget({ boxKey: 'p1', label: 'Paragraph 1', ref, value, onChange: setValue })
  return <textarea aria-label="box-p1" ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
}

const tree = (lang: 'en' | 'hi' = 'en') => (
  <UiLangProvider value={lang}>
    <BoxDictationProvider
      status={{ enabled: true, secondsLeftToday: 100 }}
      language="en"
      getIdToken={() => 'made-up-token'}
      relayBaseUrl="https://relay.example.test"
      accountKey="acct-1"
      draftKey="draft-1"
      barOn
    >
      <Probe />
      <Target />
    </BoxDictationProvider>
  </UiLangProvider>
)

beforeEach(() => {
  latest = null
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('optional P3b fields', () => {
  it('reads level and part startMs/endMs when present', () => {
    api = makeApi({ level: 0.6 })
    const view = render(tree())
    expect(latest?.level).toBe(0.6)
    api = makeApi({
      state: 'error',
      failedCount: 1,
      error: 'offline',
      parts: [{ id: 3, state: 'failed', text: '', error: 'offline', startMs: 12_000, endMs: 19_000 }],
    })
    view.rerender(tree())
    expect(latest?.gaps).toEqual([{ id: 3, startMs: 12_000, endMs: 19_000, retryable: true }])
    expect(latest?.level).toBe(0)
  })

  it('treats missing level and missing part timings as 0', () => {
    api = makeApi({
      state: 'error',
      failedCount: 1,
      error: 'offline',
      parts: [{ id: 5, state: 'failed', text: '', error: 'offline' }],
    })
    render(tree())
    expect(latest?.level).toBe(0)
    expect(latest?.gaps).toEqual([{ id: 5, startMs: 0, endMs: 0, retryable: true }])
  })

  it('shows the still_recording words through the bar errorText path in English and Hindi', () => {
    api = makeApi({ state: 'recording', error: 'still_recording' })
    const view = render(tree())
    expect(latest?.errorText).toBe('Stop first, then try that part again.')
    view.rerender(tree('hi'))
    expect(latest?.errorText).toBe('पहले रोकें, फिर उस हिस्से पर फिर कोशिश करें।')
  })

  it('retry and drop call the hook with the gap id when not listening', async () => {
    api = makeApi({
      state: 'error',
      failedCount: 1,
      error: 'offline',
      parts: [{ id: 7, state: 'failed', text: '', error: 'offline', startMs: 500, endMs: 1500 }],
    })
    render(tree())
    fireEvent.focus(screen.getByLabelText('box-p1'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry gap 7' }))
    })
    expect(api.retryFailed).toHaveBeenCalledWith(7)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Drop gap 7' }))
    })
    expect(api.dropFailed).toHaveBeenCalledWith(7)
  })
})
