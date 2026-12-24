// The case guard handed down to the dictation client: the word list sent beside the sound hides a case name, a
// null from the guard sends nothing and shows the blocked sentence while keeping the text, and the words are
// today's when no guard is given. The guard is read at the moment of sending, never an older copy. Invented names.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState } from 'react'
import { buildMaskMap } from '@arzi/core/masking'
import type { MaskMap } from '@arzi/core/masking'
import { UiLangProvider } from '../../i18n/language'
import { BoxDictation, BoxDictationProvider } from './BoxDictation'
import { DictationToolbar } from './DictationToolbar'
import { DictationReviewBar } from './DictationReviewBar'
import { encodeBase64 } from './dictationClient'
import { saveStoredWords, trackPersonalWordsAccount } from './personalWords'
import { emitPiece, flush, resetSpeech } from './barTestKit'

vi.mock('./browserRecorder', async () => (await import('./barTestState')).browserRecorderModule())

const CASE_NAME = 'Mirel Tandakar'
const WORDS = `shop ${CASE_NAME} ledger`
const BLOCKED = 'The register of this case is still loading, so nothing was sent.'
const ENABLED = { enabled: true, secondsLeftToday: 300 }

const relayAnswer = (text: string, secondsLeftToday = 280) => ({
  ok: true, status: 200, statusText: 'OK',
  text: async () => JSON.stringify({ text, secondsLeftToday }),
})

const hiddenMap = (): MaskMap => ({
  entries: buildMaskMap([CASE_NAME]).entries.map((entry) => ({ ...entry, hidden: true as const })) })

const Box = ({ label = 'One', initial = 'Hello' }: { label?: string; initial?: string }) => {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  return (
    <>
      <textarea aria-label={`box-${label}`} ref={ref} value={value} onChange={(event) => setValue(event.target.value)} />
      <BoxDictation boxRef={ref} value={value} onChange={setValue} boxKey={label} label={label} />
    </>
  )
}

interface HarnessOptions {
  fetchImpl: typeof fetch
  guardTexts?: (texts: readonly string[]) => MaskMap | null
  caseBlockedMessage?: string | null
}

const tree = (o: HarnessOptions) => (
  <UiLangProvider value="en">
    <BoxDictationProvider
      status={ENABLED}
      language="en"
      getIdToken={() => 'made-up-token'}
      relayBaseUrl="https://relay.example.test"
      accountKey="acct-1"
      draftKey="draft-1"
      fetchImpl={o.fetchImpl}
      {...(o.guardTexts === undefined ? {} : { guardTexts: o.guardTexts })}
      {...(o.caseBlockedMessage === undefined ? {} : { caseBlockedMessage: o.caseBlockedMessage })}
    >
      <DictationToolbar />
      <Box label="One" />
      <DictationReviewBar />
    </BoxDictationProvider>
  </UiLangProvider>
)

const focusBox = (): void => {
  const box = screen.getByLabelText('box-One') as HTMLTextAreaElement
  fireEvent.focus(box)
  box.setSelectionRange(box.value.length, box.value.length)
  fireEvent.select(box)
}

const clickNamed = async (name: string): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, index: number): Record<string, unknown> => {
  const call = fetchImpl.mock.calls[index] as unknown as [string, RequestInit]
  return JSON.parse(call[1].body as string) as Record<string, unknown>
}

beforeEach(() => {
  resetSpeech()
  window.localStorage.clear()
  window.localStorage.setItem('arzi.dictation.notice', 'seen')
  trackPersonalWordsAccount('acct-1')
  saveStoredWords(WORDS, 'acct-1')
})

afterEach(() => {
  resetSpeech()
  vi.restoreAllMocks()
})

describe('the case guard on the dictation word list', () => {
  it('shows the word list to the guard and hides a case name in the posted words', async () => {
    const fetchImpl = vi.fn(async () => relayAnswer('hello'))
    const seen: string[][] = []
    const guardTexts = (texts: readonly string[]): MaskMap => {
      seen.push([...texts])
      return hiddenMap()
    }
    render(tree({ fetchImpl: fetchImpl as unknown as typeof fetch, guardTexts, caseBlockedMessage: BLOCKED }))
    focusBox()
    await clickNamed('Dictate')
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1))
    await clickNamed('Stop')

    expect(seen.some((texts) => texts.some((text) => text.includes(CASE_NAME)))).toBe(true)
    const body = bodyOf(fetchImpl, 0)
    expect(typeof body['words']).toBe('string')
    expect(body['words'] as string).not.toContain(CASE_NAME)
    expect(body['words'] as string).toBe('shop ledger')
    expect(body['audio']).toBe(encodeBase64(new Uint8Array([1, 2, 3, 4])))
  })

  it('refuses with the blocked sentence, keeps the words already typed, and sends on Try again', async () => {
    const fetchImpl = vi.fn(async () => relayAnswer('first words'))
    let blocked = true
    const guard = (_texts: readonly string[]): MaskMap | null =>
      blocked ? null : hiddenMap()
    render(tree({
      fetchImpl: fetchImpl as unknown as typeof fetch, guardTexts: guard, caseBlockedMessage: BLOCKED,
    }))
    focusBox()
    await clickNamed('Dictate')
    // A piece held back while the register loads: nothing is sent and the sentence is shown.
    await emitPiece()
    await waitFor(() => expect(document.querySelector('.dictation-bar__error')?.textContent).toBe(BLOCKED))
    expect(fetchImpl).not.toHaveBeenCalled()

    // Stop: the kept part stays and Try again is offered, with the blocked sentence still shown.
    await clickNamed('Stop')
    const retry = screen.getByRole('button', { name: 'Retry (counts again)' }) as HTMLButtonElement
    expect(retry.disabled).toBe(false)
    expect(document.querySelector('.dictation-bar__error')?.textContent).toBe(BLOCKED)

    // The register is readable now: the guard is read again at the moment of sending.
    blocked = false
    await act(async () => {
      fireEvent.click(retry)
      await flush()
    })
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1))
    const body = bodyOf(fetchImpl, 0)
    expect(body['words'] as string).not.toContain(CASE_NAME)
    await waitFor(() => expect(screen.getByLabelText('Dictated text to check')).toHaveValue('first words'))
  })

  it('reads a new guard handed down after the first send, never the older copy', async () => {
    const fetchImpl = vi.fn(async () => relayAnswer('first words'))
    const callsA: string[][] = []
    const callsB: string[][] = []
    const guardA = (texts: readonly string[]): MaskMap => {
      callsA.push([...texts])
      return hiddenMap()
    }
    const guardB = (texts: readonly string[]): MaskMap | null => {
      callsB.push([...texts])
      return null
    }
    const view = render(tree({
      fetchImpl: fetchImpl as unknown as typeof fetch, guardTexts: guardA, caseBlockedMessage: BLOCKED,
    }))
    focusBox()
    await clickNamed('Dictate')
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1))
    expect(callsA.length).toBeGreaterThan(0)

    // The workspace hands down a new guard: the next piece must ask that one, not the copy the client first saw.
    view.rerender(tree({
      fetchImpl: fetchImpl as unknown as typeof fetch, guardTexts: guardB, caseBlockedMessage: BLOCKED,
    }))
    await emitPiece()
    await waitFor(() => expect(callsB.length).toBeGreaterThan(0))
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(callsA).toHaveLength(1)
    await clickNamed('Stop')
    expect(document.querySelector('.dictation-bar__error')?.textContent).toBe(BLOCKED)
  })

  it('posts today\'s word list unchanged when no guard is handed over', async () => {
    const fetchImpl = vi.fn(async () => relayAnswer('hello'))
    render(tree({ fetchImpl: fetchImpl as unknown as typeof fetch }))
    focusBox()
    await clickNamed('Dictate')
    await emitPiece()
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1))
    await clickNamed('Stop')
    const body = bodyOf(fetchImpl, 0)
    expect(body['words']).toBe(WORDS)
  })
})
