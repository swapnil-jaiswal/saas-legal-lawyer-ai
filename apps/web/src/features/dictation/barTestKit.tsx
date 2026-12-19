// Test kit for the single Dictate bar: a fake microphone (browserRecorder), a fake relay client
// (dictationClient) whose answers the test resolves, and a harness that mounts the draft header's toolbar and
// the review bar around any children. No real microphone, no network, invented words only.
import { act, fireEvent, screen } from '@testing-library/react'
import type { ReactNode, RefObject } from 'react'
import { UiLangProvider } from '../../i18n/language'
import type { DictationLanguage } from '@arzi/core/apiDictation'
import { BoxDictationProvider } from './BoxDictation'
import type { DictationDraftGuard } from './BoxDictation'
import { DictationToolbar } from './DictationToolbar'
import { DictationReviewBar } from './DictationReviewBar'
import { useDictationBar } from './dictationBar'
import type { DictationBar } from './dictationBar'
import type { DictationPieceResult } from './dictationClient'
import { speech } from './barTestState'

export { browserRecorderModule, dictationClientModule, ok, resetSpeech, speech } from './barTestState'
export type { KitSend } from './barTestState'

let latestBar: DictationBar | null = null
export const barNow = (): DictationBar => {
  if (latestBar === null) throw new Error('bar context missing')
  return latestBar
}
export const barMaybe = (): DictationBar | null => latestBar

const Probe = () => {
  latestBar = useDictationBar()
  return null
}

export interface HarnessOptions {
  status?: { enabled: boolean; secondsLeftToday: number }
  language?: DictationLanguage
  accountKey?: string
  draftKey?: string
  tab?: string
  uiLang?: 'en' | 'hi'
  guardRef?: RefObject<DictationDraftGuard | null>
  onShowTarget?: (tab: string | undefined, boxKey: string) => void
  onLateText?: (text: string, accountKey?: string) => void
  pendingText?: string
  onPendingTextTaken?: () => void
  children?: ReactNode
}

export const harnessTree = (o: HarnessOptions = {}) => (
  <UiLangProvider value={o.uiLang ?? 'en'}>
    <BoxDictationProvider
      status={o.status ?? { enabled: true, secondsLeftToday: 300 }}
      language={o.language ?? 'en'}
      getIdToken={() => 'made-up-token'}
      relayBaseUrl="https://relay.example.test"
      accountKey={o.accountKey ?? 'acct-1'}
      draftKey={o.draftKey ?? 'draft-1'}
      {...(o.tab === undefined ? {} : { tab: o.tab })}
      {...(o.guardRef === undefined ? {} : { guardRef: o.guardRef })}
      {...(o.onShowTarget === undefined ? {} : { onShowTarget: o.onShowTarget })}
      {...(o.pendingText === undefined ? {} : { pendingText: o.pendingText })}
      {...(o.onPendingTextTaken === undefined ? {} : { onPendingTextTaken: o.onPendingTextTaken })}
      {...(o.onLateText === undefined ? {} : { onLateText: o.onLateText })}
    >
      <Probe />
      <DictationToolbar />
      {o.children}
      <DictationReviewBar />
    </BoxDictationProvider>
  </UiLangProvider>
)

export const flush = async (turns = 30): Promise<void> => {
  for (let i = 0; i < turns; i += 1) await Promise.resolve()
}

export const clickNamed = async (name: string | RegExp): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
    await flush()
  })
}

/** Focus the box with this label, as a click in it would. */
export const focusBox = (label: string): HTMLTextAreaElement => {
  const box = screen.getByLabelText(label) as HTMLTextAreaElement
  fireEvent.focus(box)
  return box
}

/** Focus the box and leave the caret at the end. */
export const focusBoxAtEnd = (label: string): HTMLTextAreaElement => {
  const box = focusBox(label)
  box.setSelectionRange(box.value.length, box.value.length)
  fireEvent.select(box)
  return box
}

/** One piece of made-up sound from the fake microphone: it goes to the fake relay at once. */
export const emitPiece = async (durationMs = 4000): Promise<void> => {
  // The recorder is made inside an async start: give it a few turns to appear before asking it for a piece.
  for (let tries = 0; tries < 50 && speech.options === null; tries += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    })
  }
  await act(async () => {
    const options = speech.options
    if (options === null) throw new Error('recorder not created')
    options.onPiece({ bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus', durationMs })
    await flush()
  })
}

/** Answer the send at this index (0 is the first). */
export const reply = async (index: number, result: DictationPieceResult): Promise<void> => {
  await act(async () => {
    const send = speech.sends[index]
    if (send === undefined) throw new Error(`no send ${index}`)
    send.resolve(result)
    await flush()
  })
}

/** The header's one Dictate/Stop button. */
export const headerButton = (name: 'Dictate' | 'Stop') => screen.getByRole('button', { name })

/** Start from the header: the box must already be focused. */
export const startFromHeader = async (): Promise<void> => {
  await clickNamed('Dictate')
}

/** Stop from the header. */
export const stopFromHeader = async (): Promise<void> => {
  await clickNamed('Stop')
}

/** The whole flow with an auto-answering relay: focus the box, Dictate, one piece, Stop, and wait for review. */
export const dictateViaBar = async (label: string, text = 'dictated words'): Promise<void> => {
  speech.autoText = text
  focusBox(label)
  await startFromHeader()
  await emitPiece()
  await stopFromHeader()
}
