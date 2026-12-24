// S1-FIX: the one question that waits for the advocate's decision, kept for the screen that shows it.
//
// A follow-up question is masked word by word before it leaves the browser. A word that names two parties, or an
// ordinary word of a name, cannot be hidden by a rule: the question is shown as it would go out, the doubtful words
// are marked, and the advocate chooses to hide them or to send the question as it is. The hook owns that decision (it
// holds the register), the result view shows it (it has no register), so the two meet here, by reading id. Nothing
// here is document text: only the already masked question is held, in memory, and it is cleared when it is answered.
import type { MaskedPage } from '@arzi/core/reading/contract'

/** What the advocate chose for a doubtful word: hide it for this document, or send the question as it is. */
export type AskDecision = 'hide' | 'send' | 'cancel'

/** One question that would go out with words or numbers only the advocate can judge. */
export interface AskChoice {
  /** The question exactly as it would be sent, with every word that could be hidden already hidden. */
  masked: string
  /** The words left as typed, in the order they stand, each one marked on the screen. */
  doubtful: string[]
  /** Parts of a party's name still visible in the masked question. When present the question waits for the tick. */
  visibleParts?: string[]
  /** Kinds of number that look like a phone or an Aadhaar number in the masked question, never the digits. */
  warnings?: readonly ('phone' | 'aadhaar_like')[]
  /** The masked pages exactly as they would go out, when they changed since the advocate approved them. */
  pages?: readonly MaskedPage[]
  /** The preview has changed: wait for a fresh tick even when no visible part or number warning is named. */
  forceTick?: boolean
}

interface AskState {
  /** The reading this question belongs to, or null when none waits. */
  pendingFor: string | null
  pending: AskChoice | null
  /** Bumped for every waiting question, so a tick given to one never counts for the next one. */
  seq: number
  /** The reading whose question was sent as masked text other than what was typed. */
  sentFor: string | null
  sent: string | null
  /** The question that is on its way now, exactly as it was typed, and its reading. In memory only, never sent on. */
  asking: { recordId: string; question: string } | null
}

const EMPTY: AskState = { pendingFor: null, pending: null, seq: 0, sentFor: null, sent: null, asking: null }

let state: AskState = EMPTY
let decide: ((decision: AskDecision) => void) | null = null
const listeners = new Set<() => void>()

const emit = (): void => {
  for (const listener of [...listeners]) listener()
}

const set = (next: AskState): void => {
  state = next
  emit()
}

export const askFlow = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  /** The whole state, read by the screen. A new object on every change, never a mutated one. */
  get(): AskState {
    return state
  },
  /** A question waits for the advocate's decision. `onDecide` is called once, with 'hide' or 'send'. */
  wait(recordId: string, choice: AskChoice, onDecide: (decision: AskDecision) => void): void {
    decide = onDecide
    set({ ...state, pendingFor: recordId, pending: choice, seq: state.seq + 1 })
  },
  /** The advocate chose, or the question was dropped: the waiting question is no longer shown. */
  choose(decision: AskDecision): void {
    const handler = decide
    decide = null
    set({ ...state, pendingFor: null, pending: null })
    if (handler !== null) handler(decision)
  },
  /** A question went out. Shown only when the text sent is not what was typed. */
  sent(recordId: string, text: string | null): void {
    decide = null
    set({ ...state, pendingFor: null, pending: null, sentFor: text === null ? null : recordId, sent: text })
  },
  /** A question starts on its way, or its call has ended (null). */
  asking(now: AskState['asking']): void {
    set({ ...state, asking: now })
  },
  /** A new reading of the same draft: nothing of the last one is shown on it. */
  clear(): void {
    decide = null
    set({ ...EMPTY, seq: state.seq + 1 })
  },
}
