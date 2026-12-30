// The one recorder and the bar's state, behind the single Dictate button (decisions DDEC 1, 2, 3, 6 state,
// 7 and 9). Mounted by BoxDictationProvider, which is always its host: the old per-box Dictate button is gone.
//
// Decisions taken here, and why.
// 1. BoxDictationProvider runs this once: it owns the one useDictation, so a target that unmounts or hides never
//    stops the microphone; the text stays in the bar.
// 2. The target is the last focused registered box. Its selection is recorded on focusout and on select, with the
//    value it belonged to: if the box changed since, insert goes at the end (Fable 7). The target is locked from
//    Start until Insert or Discard; a tab change while idle clears it. Labels come from the box, numbered there.
// 3. The guard reads this state, not the DOM: pending while asking, listening, writing, reviewing, or with a gap.
// 4. useDictation gains level and each part's startMs/endMs in piece P3b. They are read as optional here and a
//    missing value is treated as 0, so this file compiles and runs before or after P3b lands.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { dictationBoxes } from './dictationBoxes'
import type { FC, ReactNode, RefObject } from 'react'
import type { DictationLanguage } from '@arzi/core/apiDictation'
import type { MaskMap } from '@arzi/core/masking'
import { useT, useUiLang } from '../../i18n/language'
import { HINDI_SHUSHA_SETTLE_EVENT } from '../../contractHindiShusha'
import { createDictationClient } from './dictationClient'
import { DICTATION_NOTICE_KEY, stripFailedMarkers } from './dictationText'
import { insertDictatedText } from './BoxDictation'
import { useDictation } from './useDictation'
import type { DictationApi, DictationPart, RecoveredFailedPart, UseDictationDeps } from './useDictation'
import { RecorderStartError } from './recorder'
import type { DictationRecorder, RecorderOptions, RecorderStartFailure } from './recorder'
import { createBrowserRecorder } from './browserRecorder'
import { DictationBarContext, DictationTargetContext } from './dictationBar'
import { DictationCompositionContext } from './dictationComposition'
import type { DictationComposition } from './dictationComposition'
import type {
  DictationBar,
  DictationBarGap,
  DictationBarLanguage,
  DictationBarPhase,
  DictationBarTarget,
  DictationRevealer,
  DictationTargetRegistration,
  DictationTargetRegistry,
} from './dictationBar'

type BoxElement = HTMLTextAreaElement | HTMLInputElement

/** How long showTarget waits for a revealed box to register (or become visible) before focusing it (OP M2). */
const REVEAL_WAIT_MS = 1000

/** How long a deferred Insert waits for its revealed box to take focus before it expires (SB M3, N4). */
const PENDING_INSERT_MS = 2000

/** The first-use notice state the header reads: one notice at a time, gated on the shared device key (H1). */
export interface DictationFirstUseNotice {
  open: boolean
  accept(): void
  cancel(): void
}

/** Given by the provider; null outside it or in a test that mocks only the bar context. */
export const DictationFirstUseNoticeContext = createContext<DictationFirstUseNotice | null>(null)
export const useDictationFirstUseNotice = (): DictationFirstUseNotice | null =>
  useContext(DictationFirstUseNoticeContext)

/** True when the shared first-use notice was accepted on this device (the shared dictationText key). */
const noticeSeenOnDevice = (): boolean => {
  try {
    return globalThis.localStorage?.getItem(DICTATION_NOTICE_KEY) === 'seen'
  } catch {
    return false
  }
}

const rememberNoticeOnDevice = (): void => {
  try {
    globalThis.localStorage?.setItem(DICTATION_NOTICE_KEY, 'seen')
  } catch {
    // A browser that refuses site data keeps the choice for this visit only.
  }
}

/**
 * Whether the box is really on screen: connected, not inside a [hidden] container, and laid out with a rect.
 * jsdom has no layout (every box has no rects), so only a real browser is asked about the rect (as SideSheet does).
 */
const isBoxShown = (el: BoxElement | null): el is BoxElement => {
  if (el === null || !el.isConnected) return false
  if (el.closest('[hidden]') !== null) return false
  const layoutExists = document.documentElement.getClientRects().length > 0
  return !layoutExists || el.getClientRects().length > 0
}

const scrollAndFocusBox = (el: BoxElement): void => {
  try {
    el.scrollIntoView?.({ block: 'center' })
  } catch {
    // A browser without scrollIntoView still focuses the box.
  }
  try {
    el.focus()
  } catch {
    // A box that refuses focus still has its text.
  }
}

/**
 * The revealers registered for the longest prefix of boxKey. Several containers may share one prefix (each section
 * card registers 'paragraph:' for its own paragraphs), so all of them are kept and asked in turn (QR N1).
 */
const matchingRevealers = (
  revealers: ReadonlyMap<string, ReadonlySet<DictationRevealer>>,
  boxKey: string,
): DictationRevealer[] => {
  let best: { prefix: string; set: ReadonlySet<DictationRevealer> } | null = null
  for (const [prefix, set] of revealers) {
    if (!boxKey.startsWith(prefix) || set.size === 0) continue
    if (best === null || prefix.length > best.prefix.length) best = { prefix, set }
  }
  return best === null ? [] : [...best.set]
}

/** A part as P3b will hand it over; startMs and endMs are optional until then. */
type BarPart = DictationPart & { startMs?: number; endMs?: number }
type BarDictationApi = Omit<DictationApi, 'parts'> & { parts: readonly BarPart[]; level?: number }

export interface DictationBarProviderProps {
  enabled: boolean
  secondsLeft: number
  reportSecondsLeft(seconds: number): void
  language: DictationLanguage
  setLanguage(language: DictationLanguage): void
  getIdToken(): string | null
  relayBaseUrl: string
  fetchImpl?: typeof fetch
  accountKey: string
  draftKey: string
  /** The tab on screen, when the caller knows it: a change while idle clears the target. */
  tab?: string
  /** True while the draft view is in front. The first-use notice closes and nothing starts while it is folded. */
  inFront?: boolean
  /** True while a draft switch's save is pending: only a recorder already recording is kept while it waits. */
  switchSavingNow?: boolean
  onShowTarget?(tab: string | undefined, boxKey: string): void
  recoveredParts?: readonly RecoveredFailedPart[]
  /** Late bar text kept by the outer provider for this bar key; read into the bar once when it mounts (OP M2). */
  pendingText?: string
  onPendingTextTaken?(): void
  onRecoveredTaken?(): void
  onFailedKept?(parts: RecoveredFailedPart[]): void
  /** Called with the text and the account that recorded it, captured at start (OP L3). */
  onLateText?(text: string, accountKey?: string): void
  /** Called when a new recording starts (asking for the microphone or recording). */
  onListening?(): void
  /** Guards the text sent beside the sound (the word list) with the case register names: the map to hide them with,
   *  or null when nothing may be sent. The sound itself is never searched. Read at the moment of sending. Absent:
   *  today's request. */
  guardTexts?(texts: readonly string[]): MaskMap | null
  /** Plain sentence shown while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null
  /** Filled with the guard's answer and stop for the outer provider's draft guard. */
  pendingRef: RefObject<(() => boolean) | null>
  stopRef: RefObject<(() => void) | null>
  children?: ReactNode
}

interface InnerProviderProps extends DictationBarProviderProps {
  discardKeyRef: RefObject<string | null>
  closeKey: string
}

interface TargetInfo {
  boxKey: string
  label: string
  tab?: string
}

interface RegisteredBox {
  registration: DictationTargetRegistration
  element: BoxElement | null
  detach: () => void
}

interface CaretSnapshot {
  value: string
  start: number
  end: number
}

interface UndoRecord {
  boxKey: string
  label: string
  before: string
  after: string
  caret: number
}

const BROWSER_TIMERS = {
  setInterval: (callback: () => void, ms: number): unknown => globalThis.setInterval(callback, ms),
  clearInterval: (handle: unknown): void => {
    globalThis.clearInterval(handle as ReturnType<typeof setInterval>)
  },
}

const toBarLanguage = (language: DictationLanguage): DictationBarLanguage =>
  language === 'mix' ? 'mixed' : language

const toCoreLanguage = (language: DictationBarLanguage): DictationLanguage =>
  language === 'mixed' ? 'mix' : language

const isBarLanguage = (value: unknown): value is DictationBarLanguage =>
  value === 'en' || value === 'hi' || value === 'mixed'

const textToInsert = (text: string): string => stripFailedMarkers(text)

/** The box's value as it stands in the DOM when the element is there, else the value React last saw. */
const boxValueNow = (entry: RegisteredBox): string => {
  const el = entry.registration.ref.current ?? entry.element
  return el !== null ? el.value : entry.registration.value
}

const isRetryable = (error: DictationPart['error']): boolean =>
  error !== 'piece_charged' && error !== 'part_too_long'

/**
 * Moves each gap anchor across the advocate's edit to the review text (retry placement).
 *
 * When the textarea's caret after the edit is given, the edit is taken as the contiguous replacement that ends at
 * the caret: old[oldEditEnd, oldLen) is kept as the unchanged suffix of new[caret, newLen), the common prefix p is
 * capped at min(caret, oldEditEnd), anchors before p stay, anchors after oldEditEnd shift by the length change, and
 * anchors in [p, oldEditEnd] move to the caret. So text typed at a gap's place stays in front of the recovered piece.
 *
 * Without a caret, the common prefix p and common suffix s bound the edited region old[p, oldLen-s), replaced by
 * new[p, newLen-s). Anchors before p stay, anchors after oldLen-s move by the length change, and anchors inside the
 * edited region move to the end of the replacement. At a tie (anchor at p and p at oldLen-s, a pure insertion there)
 * the anchor moves past the insertion when the character before p in the new text is not whitespace, so a letter
 * typed onto the end of the earlier word does not put the recovered piece inside that word. Every walk steps whole
 * code points so a surrogate pair is never split.
 */
const mapAnchorsAcrossEdit = (
  anchors: Map<number, number>,
  oldText: string,
  newText: string,
  caret?: number,
): void => {
  if (anchors.size === 0 || oldText === newText) return
  const oldLen = oldText.length
  const newLen = newText.length
  const minLen = Math.min(oldLen, newLen)
  let prefix = 0
  while (prefix < minLen) {
    const a = oldText.codePointAt(prefix)
    const b = newText.codePointAt(prefix)
    if (a !== b) break
    prefix += a !== undefined && a > 0xffff ? 2 : 1
  }
  const delta = newLen - oldLen
  if (caret !== undefined && caret >= 0 && caret <= newLen) {
    const oldEditEnd = oldLen - (newLen - caret)
    // The caret is the end of the edit only when the text after it is the old text's unchanged suffix (under the
    // old length). Undo, redo and drop leave the inserted text selected, so selectionStart is not that end there.
    // Otherwise fall through to the prefix and suffix path.
    if (oldEditEnd >= 0 && newText.slice(caret) === oldText.slice(oldEditEnd)) {
      const newEditEnd = caret
      const p = Math.max(0, Math.min(prefix, newEditEnd, oldEditEnd))
      for (const [id, anchor] of [...anchors]) {
        const next = anchor < p ? anchor : anchor > oldEditEnd ? anchor + delta : newEditEnd
        anchors.set(id, Math.max(0, Math.min(newLen, next)))
      }
      return
    }
  }
  const p = prefix
  const prevStart = (text: string, end: number): number => {
    const last = text.charCodeAt(end - 1)
    if (last >= 0xdc00 && last <= 0xdfff && end >= 2) {
      const before = text.charCodeAt(end - 2)
      if (before >= 0xd800 && before <= 0xdbff) return end - 2
    }
    return end - 1
  }
  let s = 0
  while (s < minLen - p) {
    const oEnd = oldLen - s
    const nEnd = newLen - s
    const oStart = prevStart(oldText, oEnd)
    const nStart = prevStart(newText, nEnd)
    if (oStart < p || nStart < p) break
    if (oldText.slice(oStart, oEnd) !== newText.slice(nStart, nEnd)) break
    s += oEnd - oStart
  }
  const editEndOld = oldLen - s
  const replacementEnd = newLen - s
  const tieMoves = p > 0 && p === editEndOld && !/\s/.test(newText[p - 1] ?? ' ')
  for (const [id, anchor] of [...anchors]) {
    const next =
      anchor < p
        ? anchor
        : anchor === p
          ? tieMoves
            ? replacementEnd
            : anchor
          : anchor >= editEndOld
            ? anchor + delta
            : replacementEnd
    anchors.set(id, Math.max(0, Math.min(newLen, next)))
  }
}

const startErrorOf = (error: unknown): RecorderStartFailure | null =>
  error instanceof RecorderStartError ? error.code : null

const tooLongText = (uiLang: string, n: number): string =>
  uiLang === 'hi'
    ? `यह पाठ इस बॉक्स के लिए ${n} अक्षर लंबा है। जोड़ने के लिए ${n} अक्षर हटाएँ।`
    : `This text is ${n} ${n === 1 ? 'character' : 'characters'} too long for this box. Remove ${n} ${
        n === 1 ? 'character' : 'characters'
      } to insert it.`

export const DictationBarProvider: FC<DictationBarProviderProps> = (props) => {
  // The inner hook remounts on an account or draft change (DS L3, DS L4): recovered failed parts for the new account
  // are taken in and the bar text, target and undo start fresh.
  const key = `${props.accountKey}\u0000${props.draftKey}`
  const keyRef = useRef(key)
  const discardKeyRef = useRef<string | null>(null)
  if (keyRef.current !== key) {
    discardKeyRef.current = keyRef.current
    keyRef.current = key
  }
  return <DictationBarProviderInner key={key} {...props} discardKeyRef={discardKeyRef} closeKey={key} />
}

const DictationBarProviderInner: FC<InnerProviderProps> = ({
  enabled,
  secondsLeft,
  reportSecondsLeft,
  language,
  setLanguage,
  getIdToken,
  relayBaseUrl,
  fetchImpl,
  accountKey,
  tab,
  inFront = true,
  switchSavingNow,
  onShowTarget,
  recoveredParts,
  pendingText,
  onPendingTextTaken,
  onRecoveredTaken,
  onFailedKept,
  onLateText,
  onListening,
  guardTexts,
  caseBlockedMessage,
  pendingRef,
  stopRef,
  discardKeyRef,
  closeKey,
  children,
}) => {
  const t = useT()
  const uiLang = useUiLang()

  // ---- the one recorder -----------------------------------------------------------------------------------
  const startErrorRef = useRef<RecorderStartFailure | null>(null)
  // The guard of the newest render, read at the moment of sending: the client holds one wrapper for its whole life
  // and never an older copy of the guard or its skip list.
  const guardTextsRef = useRef(guardTexts)
  guardTextsRef.current = guardTexts
  const hasGuardTexts = guardTexts !== undefined
  const blockedSentence =
    typeof caseBlockedMessage === 'string' && caseBlockedMessage !== '' ? caseBlockedMessage : null
  const client = useMemo(
    () => createDictationClient({
      baseUrl: relayBaseUrl, getIdToken, language,
      ...(fetchImpl === undefined ? {} : { fetchImpl }),
      ...(hasGuardTexts
        ? { guardTexts: (texts: readonly string[]): MaskMap | null => guardTextsRef.current?.(texts) ?? null }
        : {}),
      ...(blockedSentence === null ? {} : { caseBlockedMessage: blockedSentence }),
    }),
    [relayBaseUrl, getIdToken, language, fetchImpl, hasGuardTexts, blockedSentence],
  )
  const createRecorder = useCallback((options: RecorderOptions): DictationRecorder => {
    const inner = createBrowserRecorder({
      ...options,
      onError: (code) => {
        startErrorRef.current = code
        options.onError?.(code)
      },
    })
    return {
      get mime(): string | null {
        return inner.mime
      },
      start: async (): Promise<void> => {
        try {
          await inner.start()
        } catch (error) {
          const code = startErrorOf(error)
          if (code !== null) startErrorRef.current = code
          throw error
        }
      },
      stop: (): Promise<void> => inner.stop(),
    }
  }, [])

  const onLateTextRef = useRef(onLateText)
  onLateTextRef.current = onLateText
  const onFailedKeptRef = useRef(onFailedKept)
  onFailedKeptRef.current = onFailedKept
  const onRecoveredTakenRef = useRef(onRecoveredTaken)
  onRecoveredTakenRef.current = onRecoveredTaken
  const onShowTargetRef = useRef(onShowTarget)
  onShowTargetRef.current = onShowTarget
  const onPendingTextTakenRef = useRef(onPendingTextTaken)
  onPendingTextTakenRef.current = onPendingTextTaken
  const setLanguageOuterRef = useRef(setLanguage)
  setLanguageOuterRef.current = setLanguage
  const accountKeyRef = useRef(accountKey)
  accountKeyRef.current = accountKey
  /** The account the current recording started under, so its late text is stored under that account (OP L3). */
  const accountAtStartRef = useRef<string | undefined>(undefined)

  const handleLateText = useCallback((partText: string): void => {
    onLateTextRef.current?.(partText, accountAtStartRef.current)
  }, [])
  const handleFailedKept = useCallback((parts: RecoveredFailedPart[]): void => {
    onFailedKeptRef.current?.(parts)
  }, [])
  const handleRecoveredTaken = useCallback((): void => {
    onRecoveredTakenRef.current?.()
  }, [])
  // True while words are still on their way. The guard counts them by the phase, but switch-off leaves a review with
  // a piece not yet answered, and an Insert then would clear the bar without it.
  const [draining, setDraining] = useState(false)
  const drainingRef = useRef(false)
  const handleDraining = useCallback((owed: boolean): void => {
    drainingRef.current = owed
    setDraining(owed)
  }, [])

  // The bar reads the sound level (OP M2), and gap timings
  // run on across the recordings of one review session (DS L1).
  const hookDeps: UseDictationDeps = {
    createRecorder,
    client,
    secondsLeftToday: secondsLeft,
    timers: BROWSER_TIMERS,
    onSecondsLeft: reportSecondsLeft,
    onText: handleLateText,
    onDrainingChange: handleDraining,
    onFailedKept: handleFailedKept,
    onRecoveredTaken: handleRecoveredTaken,
    ...(recoveredParts === undefined ? {} : { recoveredFailed: recoveredParts }),
    trackLevel: true,
    resetTimeline: false,
  }
  const dict = useDictation(hookDeps) as unknown as BarDictationApi

  const dictRef = useRef(dict)
  dictRef.current = dict

  // The outer provider hears about every new recording start, so a bounded sign-out waiting on a save can be
  // called off instead of signing out in the middle of a new recording.
  const wasListeningRef = useRef(false)
  const listeningNow = dict.state === 'asking' || dict.state === 'recording'
  useEffect(() => {
    if (listeningNow && !wasListeningRef.current) onListening?.()
    wasListeningRef.current = listeningNow
  }, [listeningNow, onListening])

  // ---- state ----------------------------------------------------------------------------------------------
  const [text, setTextState] = useState('')
  const textRef = useRef('')
  const [newest, setNewest] = useState<{ start: number; end: number } | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const startedAtRef = useRef<number | null>(null)
  const [target, setTarget] = useState<TargetInfo | null>(null)
  const targetRef = useRef<TargetInfo | null>(target)
  targetRef.current = target
  const [tick, setTick] = useState(0)
  const bump = useCallback((): void => {
    setTick((value) => value + 1)
  }, [])
  const [reviewing, setReviewing] = useState(false)
  /** True while the review bar's textarea has an IME composition open: arriving pieces wait until it ends (OP M3). */
  const [composing, setComposing] = useState(false)
  const beginComposition = useCallback((): void => {
    setComposing(true)
  }, [])
  const [undo, setUndo] = useState<UndoRecord | null>(null)
  // One more for every Insert: the foot mic starts its Undo window on each new record (AJ M1).
  const undoSerialRef = useRef(0)
  const undoRef = useRef(undo)
  undoRef.current = undo
  const renderedUndoRef = useRef<UndoRecord | null>(null)
  const [tooLongError, setTooLongError] = useState<string | null>(null)
  /** Insert could not reveal its target box: the review stays and the bar says the box is unavailable. */
  const [insertUnavailable, setInsertUnavailable] = useState(false)
  const lockedRef = useRef(false)
  const entriesRef = useRef(new Map<string, RegisteredBox>())
  const caretRef = useRef(new Map<string, CaretSnapshot>())
  const pendingFocusRef = useRef<{ boxKey: string; expected: string; caret: number } | null>(null)
  /** The target box an Insert is waiting to write into until it is shown and focused (SB M3). */
  const pendingInsertRef = useRef<string | null>(null)
  const insertExpiryRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commitInsertRef = useRef<() => void>(() => undefined)
  /** Where each failed part's text belongs: the review-text offset of its gap, moved along with the advocate's edits. */
  const gapAnchorsRef = useRef(new Map<number, number>())
  const tabRef = useRef(tab)
  tabRef.current = tab
  const inFrontRef = useRef(inFront)
  inFrontRef.current = inFront
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const uiLangRef = useRef(uiLang)
  uiLangRef.current = uiLang
  const phaseRef = useRef<DictationBarPhase>('idle')
  const gapsRef = useRef<readonly DictationBarGap[]>([])
  const revealersRef = useRef(new Map<string, Set<DictationRevealer>>())
  const revealPendingRef = useRef<{ boxKey: string; timer: ReturnType<typeof setTimeout> } | null>(null)
  const noticeAcceptedRef = useRef(false)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const noticeOpenRef = useRef(false)
  noticeOpenRef.current = noticeOpen

  const clearInsertExpiry = useCallback((): void => {
    if (insertExpiryRef.current === null) return
    globalThis.clearTimeout(insertExpiryRef.current)
    insertExpiryRef.current = null
  }, [])

  /** Drops a deferred Insert (the review text stays) and its expiry timer. */
  const clearPendingInsert = useCallback((): void => {
    pendingInsertRef.current = null
    clearInsertExpiry()
  }, [clearInsertExpiry])

  /** A deferred Insert commits only if its box is shown and focused within the short bound (N4). */
  const armInsertExpiry = useCallback(
    (boxKey: string): void => {
      clearInsertExpiry()
      const timer = globalThis.setTimeout(() => {
        if (insertExpiryRef.current !== timer) return
        insertExpiryRef.current = null
        if (pendingInsertRef.current === boxKey) pendingInsertRef.current = null
      }, PENDING_INSERT_MS)
      insertExpiryRef.current = timer
    },
    [clearInsertExpiry],
  )

  // Late bar text kept by the outer provider under this bar key is appended when it arrives: once on mount and also
  // when a late reply lands while the bar is already mounted (OP M2). Then the kept copy is cleared. The effect
  // waits for review like any text that arrived before the bar came back.
  const lastPendingRef = useRef('')
  useEffect(() => {
    const pending = pendingText ?? ''
    if (pending === lastPendingRef.current) return
    lastPendingRef.current = pending
    if (pending.trim() === '') return
    const base = textRef.current
    const next = base === '' ? pending : /\s$/.test(base) ? base + pending : `${base} ${pending}`
    textRef.current = next
    setTextState(next)
    setNewest(null)
    setReviewing(true)
    onPendingTextTakenRef.current?.()
  }, [pendingText])

  // The bar's text, edits included, is handed to the outer provider's kept store when the bar unmounts, so a
  // remount shows it again and the draft guard counts it (OP M2). A key change (account or draft) is a reset
  // (DS L3, DS L4), not a hand-over.
  useEffect(() => {
    return () => {
      if (discardKeyRef.current === closeKey) {
        discardKeyRef.current = null
        return
      }
      const remaining = textRef.current
      if (remaining.trim() === '') return
      onLateTextRef.current?.(remaining, accountAtStartRef.current)
    }
  }, [discardKeyRef, closeKey])

  // ---- target registry ------------------------------------------------------------------------------------
  const recordSelection = useCallback((boxKey: string): void => {
    const entry = entriesRef.current.get(boxKey)
    if (entry === undefined) return
    const el = entry.registration.ref.current ?? entry.element
    if (el === null) return
    const value = el.value
    const rawStart = typeof el.selectionStart === 'number' ? el.selectionStart : value.length
    const rawEnd = typeof el.selectionEnd === 'number' ? el.selectionEnd : rawStart
    caretRef.current.set(boxKey, {
      value,
      start: Math.max(0, Math.min(rawStart, value.length)),
      end: Math.max(0, Math.min(rawEnd, value.length)),
    })
  }, [])

  const focusBox = useCallback((boxKey: string): void => {
    if (lockedRef.current) return
    const entry = entriesRef.current.get(boxKey)
    if (entry === undefined) return
    const r = entry.registration
    setTarget((current) =>
      current !== null && current.boxKey === boxKey && current.label === r.label && current.tab === r.tab
        ? current
        : { boxKey, label: r.label, ...(r.tab === undefined ? {} : { tab: r.tab }) },
    )
  }, [])

  const checkUndoStillValid = useCallback((boxKey: string): void => {
    const record = undoRef.current
    if (record === null || record.boxKey !== boxKey) return
    const entry = entriesRef.current.get(boxKey)
    if (entry === undefined) return
    if (boxValueNow(entry) === record.after) return
    undoRef.current = null
    setUndo(null)
  }, [])

  const attachElement = useCallback(
    (boxKey: string, el: BoxElement | null): (() => void) => {
      if (el === null) return () => undefined
      const onFocus = (): void => {
        recordSelection(boxKey)
        focusBox(boxKey)
        // A deferred Insert writes only once the revealed box has focus (SB M3).
        if (pendingInsertRef.current === boxKey) {
          clearPendingInsert()
          commitInsertRef.current()
        }
      }
      const onSelect = (): void => {
        recordSelection(boxKey)
      }
      const onValueChange = (): void => {
        checkUndoStillValid(boxKey)
      }
      // Known as a Dictate box, so the mic can tell it from a field Dictate does not write in.
      dictationBoxes.add(el)
      el.addEventListener('focus', onFocus)
      el.addEventListener('blur', onSelect)
      el.addEventListener('select', onSelect)
      el.addEventListener('keyup', onSelect)
      el.addEventListener('mouseup', onSelect)
      el.addEventListener('input', onValueChange)
      el.addEventListener('change', onValueChange)
      return () => {
        el.removeEventListener('focus', onFocus)
        el.removeEventListener('blur', onSelect)
        el.removeEventListener('select', onSelect)
        el.removeEventListener('keyup', onSelect)
        el.removeEventListener('mouseup', onSelect)
        el.removeEventListener('input', onValueChange)
        el.removeEventListener('change', onValueChange)
        dictationBoxes.delete(el)
      }
    },
    [checkUndoStillValid, clearPendingInsert, focusBox, recordSelection],
  )

  const register = useCallback(
    (registration: DictationTargetRegistration): (() => void) => {
      const boxKey = registration.boxKey
      const previous = entriesRef.current.get(boxKey)
      const element = registration.ref.current ?? null
      let detach = previous?.detach ?? (() => undefined)
      let elementChanged = false
      if (previous === undefined || previous.element !== element) {
        previous?.detach()
        detach = attachElement(boxKey, element)
        elementChanged = true
      }
      const changed =
        elementChanged ||
        previous === undefined ||
        previous.registration.label !== registration.label ||
        previous.registration.disabled !== registration.disabled ||
        previous.registration.tab !== registration.tab ||
        previous.registration.maxLength !== registration.maxLength
      entriesRef.current.set(boxKey, { registration, element, detach })
      const current = targetRef.current
      if (current !== null && current.boxKey === boxKey) {
        if (current.label !== registration.label || current.tab !== registration.tab) {
          const next: TargetInfo = {
            boxKey,
            label: registration.label,
            ...(registration.tab === undefined ? {} : { tab: registration.tab }),
          }
          targetRef.current = next
          setTarget(next)
        }
      }
      if (changed) bump()
      let active = true
      return () => {
        if (!active) return
        active = false
        const held = entriesRef.current.get(boxKey)
        if (held !== undefined && held.detach === detach) {
          held.detach()
          entriesRef.current.delete(boxKey)
          bump()
        }
      }
    },
    [attachElement, bump],
  )

  const registerRevealer = useCallback(
    (prefix: string, reveal: DictationRevealer): (() => void) => {
      const set = revealersRef.current.get(prefix) ?? new Set<DictationRevealer>()
      set.add(reveal)
      revealersRef.current.set(prefix, set)
      return () => {
        const current = revealersRef.current.get(prefix)
        if (current === undefined) return
        current.delete(reveal)
        if (current.size === 0) revealersRef.current.delete(prefix)
      }
    },
    [],
  )

  const targetKey = target === null ? null : target.boxKey
  const registry = useMemo<DictationTargetRegistry>(
    () => ({ register, registerRevealer, targetKey }),
    [register, registerRevealer, targetKey],
  )

  const clearRevealPending = useCallback((): void => {
    const pending = revealPendingRef.current
    if (pending === null) return
    revealPendingRef.current = null
    globalThis.clearTimeout(pending.timer)
  }, [])

  const focusRevealedTarget = useCallback((el: BoxElement, boxKey: string): void => {
    scrollAndFocusBox(el)
    // A pending Insert waits until the box is shown and focused, then writes and clears the review (SB M3).
    if (pendingInsertRef.current === boxKey && document.activeElement === el) {
      clearPendingInsert()
      commitInsertRef.current()
    }
  }, [clearPendingInsert])

  // Reveals the target the way the header's Show does: tells the workspace, asks the matching revealers in turn
  // (longest prefix first) and waits a bounded time for the box to be shown and focused (OP M2, QR N1). Returns
  // false when nothing can reveal it.
  const revealTarget = useCallback((): boolean => {
    const currentTarget = targetRef.current
    if (currentTarget === null) return false
    const boxKey = currentTarget.boxKey
    onShowTargetRef.current?.(currentTarget.tab, boxKey)
    const entry = entriesRef.current.get(boxKey)
    const el = entry?.registration.ref.current ?? entry?.element ?? null
    if (entry !== undefined && isBoxShown(el)) {
      clearRevealPending()
      focusRevealedTarget(el, boxKey)
      return true
    }
    // Not mounted, inside [hidden] or without a box: the matching revealers are asked until one says it will open it.
    clearRevealPending()
    const willReveal = matchingRevealers(revealersRef.current, boxKey).some((reveal) => {
      try {
        return reveal(boxKey)
      } catch {
        return false
      }
    })
    // A box that was mounted all along (inside [hidden]) may be visible already; otherwise wait for it.
    const shownEntry = entriesRef.current.get(boxKey)
    const shownEl = shownEntry?.registration.ref.current ?? shownEntry?.element ?? null
    if (shownEntry !== undefined && isBoxShown(shownEl)) {
      focusRevealedTarget(shownEl, boxKey)
      return true
    }
    // The workspace callback may show the box on its next render, so the bounded focus request is armed for it as
    // well as for a matching revealer (SB M3).
    if (!willReveal && onShowTargetRef.current === undefined) return false
    const timer = globalThis.setTimeout(() => {
      if (revealPendingRef.current?.timer === timer) {
        revealPendingRef.current = null
        if (pendingInsertRef.current === boxKey) clearPendingInsert()
      }
    }, REVEAL_WAIT_MS)
    revealPendingRef.current = { boxKey, timer }
    bump()
    return true
  }, [bump, clearPendingInsert, clearRevealPending, focusRevealedTarget])

  // A tab change while idle clears the target; while a session is on it stays, with Show.
  const lastTabRef = useRef(tab)
  useEffect(() => {
    if (lastTabRef.current === tab) return
    lastTabRef.current = tab
    if (!lockedRef.current && targetRef.current !== null) {
      targetRef.current = null
      setTarget(null)
      clearRevealPending()
      clearPendingInsert()
    }
  }, [tab, clearPendingInsert, clearRevealPending])

  // A revealed box registers (or becomes visible) and the pending Show scrolls to it and focuses it (OP M2).
  useEffect(() => {
    const pending = revealPendingRef.current
    if (pending === null) return
    const entry = entriesRef.current.get(pending.boxKey)
    if (entry === undefined) return
    const el = entry.registration.ref.current ?? entry.element
    if (!isBoxShown(el)) return
    clearRevealPending()
    focusRevealedTarget(el, pending.boxKey)
  }, [tick, target, clearRevealPending, focusRevealedTarget])

  useEffect(() => clearRevealPending, [clearRevealPending])
  useEffect(() => clearInsertExpiry, [clearInsertExpiry])

  // The first-use notice closes while dictation is switched off or the draft is not in front, as it always has.
  useEffect(() => {
    if (!enabled || !inFront) {
      noticeOpenRef.current = false
      setNoticeOpen(false)
    }
  }, [enabled, inFront])

  // ---- phases ---------------------------------------------------------------------------------------------
  const hasContent =
    textToInsert(text).trim() !== '' ||
    dict.parts.some((part) => part.state === 'failed' || (part.state === 'done' && part.text.trim() !== ''))
  const phase: DictationBarPhase = (() => {
    // Dictation switched off under the bar: nothing new is recorded, but text or gaps already held stay in review
    // so the bar and the header stay visible and Insert or Discard can clear the guard (NEW-1, OP M3).
    if (!enabled) return hasContent ? 'review' : 'idle'
    if (dict.state === 'asking' || dict.state === 'recording') return 'listening'
    if (dict.state === 'finishing') return 'writing'
    // Text can always be inserted once recording has ended, whatever ended it (DS H3, OP M3): paused (time up or a
    // paused refusal) and error (a queue-stopping refusal) with content are a locked review phase that keeps the
    // error line; halt() on switch-off leaves idle with the text still waiting for review.
    if (hasContent && (reviewing || dict.state === 'paused' || dict.state === 'error')) return 'review'
    if (dict.state === 'paused') return 'paused'
    if (dict.state === 'error') return 'error'
    // A recording that heard nothing at all keeps the bar up with its error line instead of going back to idle
    // without a word; Dictate starts a new recording as usual and clears it. A lost microphone does the same.
    if (dict.noSpeech || dict.micLost) return 'error'
    return 'idle'
  })()
  phaseRef.current = phase

  useEffect(() => {
    // Lock only a real target: restored bar text after a remount has no target yet, so focusing a box picks one.
    lockedRef.current =
      (phase === 'listening' || phase === 'writing' || phase === 'review' || phase === 'paused') &&
      targetRef.current !== null
  }, [phase, target])

  // Recording ended by anything (Stop, time up, a queue-stopping refusal, switch-off): with content it is a review.
  const prevStateRef = useRef(dict.state)
  const partsForState = dict.parts
  useEffect(() => {
    const previous = prevStateRef.current
    prevStateRef.current = dict.state
    if (previous !== 'recording' && previous !== 'asking') return
    if (dict.state === 'recording' || dict.state === 'asking') return
    const hasReviewable =
      textToInsert(textRef.current).trim() !== '' ||
      partsForState.some(
        (part) => part.state === 'failed' || (part.state === 'done' && part.text.trim() !== ''),
      )
    // Entering finishing is already the end of recording; the text arrives while it is writing.
    if (dict.state === 'finishing' || hasReviewable) setReviewing(true)
  }, [dict.state, partsForState])

  // ---- gaps -----------------------------------------------------------------------------------------------
  const parts = dict.parts
  const gaps: DictationBarGap[] = useMemo(
    () =>
      parts
        .filter((part) => part.state === 'failed')
        .map((part) => ({
          id: part.id,
          startMs: part.startMs ?? 0,
          endMs: part.endMs ?? 0,
          retryable: isRetryable(part.error),
        })),
    [parts],
  )
  gapsRef.current = gaps

  // ---- arriving text: append after the advocate's edits, never over them -----------------------------------
  // A gap remembers where its piece belonged as an anchor offset in the review text. Every advocate's edit maps
  // the anchors with the edited text (mapAnchorsAcrossEdit), and each piece the provider inserts moves later
  // anchors along with it. A recovered piece is placed at its anchor, so spoken order is kept whatever order gaps
  // are retried in and however many parts arrive in one update (N1, NEW). Pieces are numbered in spoken order
  // (part ids grow with every piece), so equal anchors are ordered by piece id.
  const prevPartsRef = useRef<readonly BarPart[]>([])
  // Places every piece that has arrived since its last run into textRef at its anchor, synchronously. The effect
  // below runs it when no composition is open. end() and Insert also call it directly, so a piece held during a
  // composition is never left out of the text Insert writes when compositionend never comes (Opus H1, H2).
  const placeArrived = useCallback((): void => {
    const parts = dictRef.current.parts
    const previous = prevPartsRef.current
    if (previous === parts) return
    prevPartsRef.current = parts
    const doneBefore = new Set<number>()
    const failedBefore = new Set<number>()
    for (const part of previous) {
      if (part.state === 'done') doneBefore.add(part.id)
      if (part.state === 'failed') failedBefore.add(part.id)
    }
    const liveIds = new Set<number>()
    for (const part of parts) liveIds.add(part.id)
    for (const id of [...gapAnchorsRef.current.keys()]) {
      if (!liveIds.has(id)) gapAnchorsRef.current.delete(id)
    }
    let nextText = textRef.current
    const outcome: { range: { start: number; end: number } | null } = { range: null }

    const placeText = (pieceId: number, phrase: string, pos: number): void => {
      const at = Math.max(0, Math.min(pos, nextText.length))
      const prefix = nextText.slice(0, at)
      const suffix = nextText.slice(at)
      // A space joins the recovered piece unless the neighbour on that side is already whitespace or starts with
      // closing or trailing punctuation. Opening punctuation, quotes and dashes keep the space before them.
      const joinsTight = /^(?:\p{Pe}|\p{Pf}|[,.:!?\u003b।॥])/u
      const sepBefore = prefix === '' || /\s$/.test(prefix) || joinsTight.test(phrase) ? '' : ' '
      const sepAfter = suffix === '' || /^\s/.test(suffix) || joinsTight.test(suffix) ? '' : ' '
      const start = prefix.length + sepBefore.length
      const inserted = sepBefore + phrase + sepAfter
      nextText = prefix + inserted + suffix
      outcome.range = { start, end: start + phrase.length }
      // Gaps that sit after this spot move along with the text; a gap at the same spot moves only when its piece
      // is later in spoken order, so an earlier gap stays in front of the recovered piece (N1).
      for (const [otherId, otherAnchor] of [...gapAnchorsRef.current]) {
        const after = otherAnchor > at || (otherAnchor === at && otherId > pieceId)
        if (!after) continue
        gapAnchorsRef.current.set(otherId, otherAnchor + inserted.length)
      }
    }

    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      if (part === undefined) continue
      if (part.state === 'failed') {
        if (!failedBefore.has(part.id) && !gapAnchorsRef.current.has(part.id)) {
          // Anchored after every part earlier in this same update has been placed, so done text published with
          // the failure sits in front of its gap (NEW).
          gapAnchorsRef.current.set(part.id, nextText.length)
        }
        continue
      }
      if (part.state !== 'done' || doneBefore.has(part.id)) continue
      const phrase = part.text.trim()
      const anchor = gapAnchorsRef.current.get(part.id)
      gapAnchorsRef.current.delete(part.id)
      if (phrase === '') continue
      placeText(part.id, phrase, anchor ?? nextText.length)
    }
    if (outcome.range !== null) {
      textRef.current = nextText
      setTextState(nextText)
      setNewest(outcome.range)
    }
  }, [])

  const endComposition = useCallback((): void => {
    // Clear the flag first so the effect below does not place a second time, then place any held piece now.
    setComposing(false)
    placeArrived()
  }, [placeArrived])

  const composition = useMemo<DictationComposition>(
    () => ({ begin: beginComposition, end: endComposition }),
    [beginComposition, endComposition],
  )

  useEffect(() => {
    // OP M3 (option B): while the bar's composition is open it holds only its own draft, so a retried piece is held
    // here too and placed once the composition ends, after the composed text has been applied with its caret.
    if (composing) return
    placeArrived()
  }, [parts, composing, placeArrived])

  // ---- the clock: runs while listening, freezes at Stop ---------------------------------------------------
  useEffect(() => {
    if (dict.state === 'recording') {
      const startedAt = Date.now()
      startedAtRef.current = startedAt
      setElapsedMs(0)
      const handle = globalThis.setInterval(() => {
        setElapsedMs(Date.now() - startedAt)
      }, 250)
      return () => {
        globalThis.clearInterval(handle)
      }
    }
    if (dict.state === 'finishing') {
      const startedAt = startedAtRef.current
      if (startedAt !== null) setElapsedMs(Date.now() - startedAt)
    }
    return undefined
  }, [dict.state])

  // ---- focus and caret back into the box after Insert or Undo ---------------------------------------------
  useEffect(() => {
    const pending = pendingFocusRef.current
    if (pending === null) return
    const entry = entriesRef.current.get(pending.boxKey)
    if (entry === undefined) return
    if (entry.registration.value !== pending.expected) return
    pendingFocusRef.current = null
    const el = entry.registration.ref.current ?? entry.element
    if (el === null) return
    try {
      el.scrollIntoView?.({ block: 'center' })
    } catch {
      // A browser without scrollIntoView still focuses the box.
    }
    try {
      el.focus()
      el.setSelectionRange(pending.caret, pending.caret)
    } catch {
      // A box that refuses the selection still holds the text.
    }
    // undo changes on every Insert and Undo and triggers the focus pass now that boxes no longer bump per keystroke.
  }, [tick, target, undo])

  // ---- actions --------------------------------------------------------------------------------------------
  const beginStart = useCallback((): void => {
    if (!enabledRef.current) return
    // No recorder starts while the draft is not shown, even during a pending switch save.
    if (!inFrontRef.current) return
    const currentTarget = targetRef.current
    if (currentTarget === null) return
    const state = dictRef.current.state
    if (state === 'asking' || state === 'recording' || state === 'finishing') return
    setTooLongError(null)
    setInsertUnavailable(false)
    startErrorRef.current = null
    setReviewing(false)
    // The composition flag is not cleared here: the textarea can stay shown from review into listening, and its
    // compositionend still places a held piece. commitInsert, discard and the bar's hide cleanup end it (SV-opus).
    lockedRef.current = true
    startedAtRef.current = null
    setElapsedMs(0)
    // Keep a kept caret with the value it belonged to; if the box changed since, insert stays at the end.
    const entry = entriesRef.current.get(currentTarget.boxKey)
    const el = entry?.registration.ref.current ?? entry?.element ?? null
    const kept = caretRef.current.get(currentTarget.boxKey)
    if (el !== null && (kept === undefined || kept.value === el.value)) recordSelection(currentTarget.boxKey)
    accountAtStartRef.current = accountKeyRef.current
    void dictRef.current.start()
  }, [recordSelection])

  // H1: the first start on a device asks the shared first-use notice first; no microphone before Continue.
  // SB M4: an ordinary start is refused while the notice is open, whatever the stored seen flag now says.
  const start = useCallback((): void => {
    if (!enabledRef.current) return
    if (!inFrontRef.current) return
    if (targetRef.current === null) return
    if (noticeOpenRef.current) return
    const state = dictRef.current.state
    if (state === 'asking' || state === 'recording' || state === 'finishing') return
    if (!noticeAcceptedRef.current && !noticeSeenOnDevice()) {
      noticeOpenRef.current = true
      setNoticeOpen(true)
      return
    }
    beginStart()
  }, [beginStart])

  const acceptNotice = useCallback((): void => {
    // Continue does nothing while the draft is not shown: it neither starts a recorder nor remembers the notice.
    if (!inFrontRef.current) return
    noticeAcceptedRef.current = true
    rememberNoticeOnDevice()
    noticeOpenRef.current = false
    setNoticeOpen(false)
    beginStart()
  }, [beginStart])

  const cancelNotice = useCallback((): void => {
    noticeOpenRef.current = false
    setNoticeOpen(false)
  }, [])

  const stop = useCallback((): void => {
    const state = dictRef.current.state
    if (state === 'asking' || state === 'recording') void dictRef.current.stop()
  }, [])

  // The draft view is no longer the one in front, or the draft has closed: the recording stops at once, as the Stop
  // button does, and the bar keeps every word already in it. During a switch save only a recorder already recording
  // is kept, so the late guard can ask before leaving; a start still asking for the microphone (or in any other
  // state) stops as soon as the draft is not shown, so the microphone never goes live behind the Drafts list.
  useEffect(() => {
    if (inFront) return
    if (switchSavingNow && dict.state === 'recording') return
    stop()
  }, [inFront, switchSavingNow, dict.state, stop])

  const discard = useCallback((): void => {
    setTooLongError(null)
    setInsertUnavailable(false)
    setReviewing(false)
    setComposing(false)
    setNewest(null)
    setElapsedMs(0)
    startedAtRef.current = null
    textRef.current = ''
    setTextState('')
    lockedRef.current = false
    accountAtStartRef.current = undefined
    clearPendingInsert()
    gapAnchorsRef.current.clear()
    void dictRef.current.discard()
  }, [clearPendingInsert])

  const targetEntry = target === null ? undefined : entriesRef.current.get(target.boxKey)
  // Visibility is read from the DOM on every render: a box can be hidden without registering again (a card
  // switched to the sheet view, a panel folded by [hidden]), so the memo compares the fresh answer.
  const targetVisible =
    target !== null &&
    targetEntry !== undefined &&
    (tab === undefined || target.tab === undefined || target.tab === tab) &&
    isBoxShown(targetEntry.registration.ref.current ?? targetEntry.element)
  const targetInfo = useMemo<DictationBarTarget | null>(() => {
    // tick re-evaluates after a box registers, unregisters or changes its label (the entries live in a ref).
    void tick
    if (target === null) return null
    return {
      boxKey: target.boxKey,
      label: target.label,
      ...(target.tab === undefined ? {} : { tab: target.tab }),
      visible: targetVisible,
    }
  }, [target, targetVisible, tick])

  // A parent can hide or show the box in the same commit that re-renders the provider (the cards/sheet switch,
  // a folded panel), so the DOM answer read during render may be one commit old. After every commit compare it
  // and render once more when it changed; the second pass matches and stops.
  const renderedVisibleRef = useRef<boolean>(false)
  renderedVisibleRef.current = targetVisible
  const renderedUndoConnectedRef = useRef<boolean>(false)
  useEffect(() => {
    if (target !== null) {
      const entry = entriesRef.current.get(target.boxKey)
      const shown =
        entry !== undefined &&
        (tab === undefined || target.tab === undefined || target.tab === tab) &&
        isBoxShown(entry.registration.ref.current ?? entry.element)
      if (shown !== renderedVisibleRef.current) bump()
    }
    // The undo record's box can leave the page without unregistering (its element is detached); the foot Undo
    // must not stand beside the mic for a box that is no longer there.
    const undoNow = undoRef.current
    const undoEntryNow = undoNow === null ? undefined : entriesRef.current.get(undoNow.boxKey)
    const undoElNow = undoEntryNow?.registration.ref.current ?? undoEntryNow?.element ?? null
    const connectedNow = undoNow !== null && undoElNow !== null && undoElNow.isConnected
    if (connectedNow !== renderedUndoConnectedRef.current) bump()
  })

  // Inserting text already in the bar needs no service, so Insert stays open after dictation is switched off
  // (NEW-1, OP M3); the target must still exist and be visible.
  // A part still on its way (switch-off leaves one in review) would be dropped by the Insert that clears the bar.
  // A missing part the advocate can retry also counts as owed; it has its own line on the bar.
  const wordsDue = phase === 'review' && draining && gaps.length === 0
  const canInsert =
    phase === 'review' &&
    gaps.length === 0 &&
    !draining &&
    targetEntry !== undefined &&
    targetInfo !== null &&
    targetInfo.visible &&
    targetEntry.registration.disabled !== true &&
    textToInsert(text).trim() !== ''

  const undoEntry = undo === null ? undefined : entriesRef.current.get(undo.boxKey)
  // The record set by this render's insert is trusted once: the box's DOM value catches up in the same commit.
  // On every later render of the provider the box's current value is compared with it, so a programmatic change
  // with no input or change event disables Undo insert too (R3 undo invalidation).
  const undoIsNew = undo !== null && renderedUndoRef.current !== undo
  renderedUndoRef.current = undo
  // Read where the record is read, so a new record and its number arrive in the same render.
  const undoSerial = undo === null ? 0 : undoSerialRef.current
  const canUndo =
    undo !== null &&
    undoEntry !== undefined &&
    (undoIsNew || boxValueNow(undoEntry) === undo.after)
  const undoElement =
    undoEntry === undefined ? null : (undoEntry.registration.ref.current ?? undoEntry.element)
  const undoBoxConnected = undo !== null && undoElement !== null && undoElement.isConnected
  renderedUndoConnectedRef.current = undoBoxConnected
  const undoLabel = undo === null ? null : undo.label

  // Undo is offered only while the box still holds exactly the inserted value (DDEC 6). The box's input/change
  // listeners clear it on typing; this after-commit pass catches a mismatch the render that created the record
  // could not see yet.
  useEffect(() => {
    if (undo === null) return
    const entry = entriesRef.current.get(undo.boxKey)
    if (entry !== undefined && boxValueNow(entry) === undo.after) return
    undoRef.current = null
    setUndo(null)
  }, [undo])

  /** Writes the review text into the target box and clears the review. The caller has checked the target. */
  const commitInsert = useCallback((): void => {
    // A piece held for a composition that never ended is placed now, so Insert never writes without it (H1).
    placeArrived()
    const currentTarget = targetRef.current
    if (currentTarget === null) return
    if (phaseRef.current !== 'review' || gapsRef.current.length > 0) return
    if (drainingRef.current) return
    const entry = entriesRef.current.get(currentTarget.boxKey)
    if (entry === undefined) return
    const r = entry.registration
    if (r.disabled === true) return
    if (tabRef.current !== undefined && currentTarget.tab !== undefined && currentTarget.tab !== tabRef.current) return
    const toInsert = textToInsert(textRef.current)
    if (toInsert.trim() === '') return
    const el = r.ref.current ?? entry.element
    // A word typed and still waiting is converted before the dictated text is written after it.
    if (el !== null) el.dispatchEvent(new Event(HINDI_SHUSHA_SETTLE_EVENT, { bubbles: true }))
    const current = el !== null ? el.value : r.value
    const kept = caretRef.current.get(currentTarget.boxKey)
    const at = kept !== undefined && kept.value === current ? kept : { start: current.length, end: current.length }
    const result = insertDictatedText(current, at.start, at.end, toInsert)
    if (r.maxLength !== undefined && result.value.length > r.maxLength) {
      // Too long: both texts stay and the message says how many characters to remove.
      setTooLongError(tooLongText(uiLangRef.current, result.value.length - r.maxLength))
      return
    }
    setTooLongError(null)
    setInsertUnavailable(false)
    const record = { boxKey: currentTarget.boxKey, label: entry.registration.label, before: current, after: result.value, caret: at.start }
    undoRef.current = record
    undoSerialRef.current += 1
    setUndo(record)
    pendingFocusRef.current = { boxKey: currentTarget.boxKey, expected: result.value, caret: result.caret }
    r.onChange(result.value)
    setReviewing(false)
    // The review ends here whatever the bar's composition state was: a flag left set holds the next session's text.
    setComposing(false)
    setNewest(null)
    setElapsedMs(0)
    startedAtRef.current = null
    textRef.current = ''
    setTextState('')
    lockedRef.current = false
    accountAtStartRef.current = undefined
    clearPendingInsert()
    clearRevealPending()
    void dictRef.current.discard()
  }, [clearPendingInsert, clearRevealPending, placeArrived])
  commitInsertRef.current = commitInsert

  const insert = useCallback((): void => {
    // A piece held for a composition that never ended is placed before anything is read or inserted (H1).
    placeArrived()
    const currentTarget = targetRef.current
    if (currentTarget === null) return
    if (phaseRef.current !== 'review' || gapsRef.current.length > 0) return
    if (drainingRef.current) return
    const entry = entriesRef.current.get(currentTarget.boxKey)
    if (entry === undefined) return
    const r = entry.registration
    if (r.disabled === true) return
    if (tabRef.current !== undefined && currentTarget.tab !== undefined && currentTarget.tab !== tabRef.current) return
    const toInsert = textToInsert(textRef.current)
    if (toInsert.trim() === '') return
    const el = r.ref.current ?? entry.element
    // Read the DOM now, never the cached header answer: a child-only fold has not rendered the provider (SB M3).
    if (el === null || !isBoxShown(el)) {
      // Hidden: reveal it as Show does and write nothing, nor clear the review, until it is shown and focused.
      const previous = pendingInsertRef.current
      pendingInsertRef.current = currentTarget.boxKey
      if (!revealTarget()) {
        pendingInsertRef.current = previous
        // Nothing can reveal the box: the review stays and the bar says the box is unavailable (LOW).
        setInsertUnavailable(true)
        return
      }
      setInsertUnavailable(false)
      if (pendingInsertRef.current === currentTarget.boxKey) armInsertExpiry(currentTarget.boxKey)
      return
    }
    commitInsert()
  }, [armInsertExpiry, commitInsert, revealTarget, placeArrived])

  const undoInsert = useCallback((): void => {
    const record = undoRef.current
    if (record === null) return
    const entry = entriesRef.current.get(record.boxKey)
    if (entry === undefined) return
    if (boxValueNow(entry) !== record.after) return
    pendingFocusRef.current = { boxKey: record.boxKey, expected: record.before, caret: record.caret }
    entry.registration.onChange(record.before)
    undoRef.current = null
    setUndo(null)
  }, [])

  const retry = useCallback((gapId: number): void => {
    // Retry sends the sound to the speech service, so it does nothing while dictation is switched off (R3).
    if (!enabledRef.current) return
    const current = phaseRef.current
    if (current === 'listening' || current === 'writing') return
    void dictRef.current.retryFailed(gapId)
  }, [])

  const dropGap = useCallback((gapId: number): void => {
    const current = phaseRef.current
    if (current === 'listening' || current === 'writing') return
    dictRef.current.dropFailed(gapId)
  }, [])

  const showTarget = useCallback((): void => {
    if (revealTarget()) setInsertUnavailable(false)
  }, [revealTarget])

  const setText = useCallback((next: string, caret?: number): void => {
    const previous = textRef.current
    if (next !== previous) mapAnchorsAcrossEdit(gapAnchorsRef.current, previous, next, caret)
    textRef.current = next
    setTextState(next)
    setNewest(null)
    setTooLongError(null)
  }, [])

  const setLanguageAction = useCallback((next: DictationBarLanguage): void => {
    if (!isBarLanguage(next)) return
    const current = phaseRef.current
    if (current === 'listening' || current === 'writing') return
    setLanguageOuterRef.current(toCoreLanguage(next))
  }, [])

  // ---- account and draft changes reset the bar through the keyed inner provider (DS L3, DS L4) -----------------

  // Dictation switched off under us: stop the microphone and keep what was said for Insert or Discard.
  useEffect(() => {
    if (!enabled) dictRef.current.halt()
  }, [enabled])

  // ---- the draft guard reads this state, never the DOM -----------------------------------------------------
  // Bar text and gaps count even when enabled turns false (OP M4): turning the switch off never hides a draft away.
  const pending =
    phase === 'listening' ||
    phase === 'writing' ||
    phase === 'review' ||
    gaps.length > 0 ||
    textToInsert(text).trim() !== ''
  useEffect(() => {
    pendingRef.current = () => pending
  }, [pendingRef, pending])
  useEffect(() => {
    return () => {
      pendingRef.current = () => false
    }
  }, [pendingRef])
  useEffect(() => {
    stopRef.current = () => {
      void dictRef.current.stop()
    }
  }, [stopRef])

  // ---- error words ----------------------------------------------------------------------------------------
  let errorText: string | null = null
  let errorKey: string | null = null
  const setErrorWord = (key: string): void => {
    errorKey = key
    errorText = t(key)
  }
  if (!enabled) {
    // R3 NEW-1: the bar stays in review with what was said; say why nothing new can be dictated.
    if (phase === 'review') setErrorWord('dictation.bar.switched_off')
  } else {
    if (tooLongError !== null) errorText = tooLongError
    else if (insertUnavailable && phase === 'review') setErrorWord('dictation.bar.box_unavailable')
    else if (dict.state === 'paused' || dict.error === 'paused') setErrorWord('dictation.error.paused')
    else if (dict.error === 'case_blocked') {
      // The register's own sentence for this refusal, as the client gave it; the plain one when it gave none.
      const fromPart = dict.parts.find(
        (part) => part.state === 'failed' && typeof part.blockedMessage === 'string' && part.blockedMessage !== '',
      )?.blockedMessage
      errorText = fromPart ?? blockedSentence ?? t('case_names.answer_first')
    }
    else if (dict.error === 'signed_out') setErrorWord('dictation.error.signed_out')
    else if (dict.error === 'not_allowed') setErrorWord('dictation.error.not_allowed')
    else if (dict.error === 'too_long') setErrorWord('dictation.error.too_long')
    else if (dict.error === 'not_configured') setErrorWord('dictation.error.unavailable')
    else if (dict.micLost) {
      // The microphone track ended or the device went away: say so plainly, with the words already sent kept.
      // Refusals above keep their own sentence; a passing part failure does not hide it, since retrying cannot bring it back.
      setErrorWord('dictation.error.mic_lost')
    }
    else if (dict.error === 'offline') setErrorWord('dictation.error.offline')
    else if (dict.error === 'service_busy') setErrorWord('dictation.error.service_busy')
    else if (dict.error === 'still_recording') setErrorWord('dictation.error.still_recording')
    else if (dict.state === 'error' && startErrorRef.current === 'mic_denied') {
      setErrorWord('dictation.error.mic_denied')
    } else if (dict.state === 'error' && startErrorRef.current === 'no_microphone') {
      setErrorWord('dictation.error.no_microphone')
    } else if (dict.state === 'error' && startErrorRef.current === 'unsupported') {
      setErrorWord('dictation.error.unsupported')
    } else if (dict.state === 'error' && dict.failedCount === 0) {
      setErrorWord('dictation.error.unavailable')
    } else if (dict.noSpeech && dict.failedCount === 0 && text.trim() === '') {
      setErrorWord('dictation.error.no_speech')
    }
    // OP M3: Insert is held back because the target box is disabled; say why.
    else if (
      phase === 'review' &&
      targetEntry?.registration.disabled === true &&
      targetInfo !== null &&
      targetInfo.visible &&
      textToInsert(text).trim() !== ''
    ) {
      setErrorWord('dictation.bar.box_unavailable')
    }
  }

  // Stable while nothing changes: every consumer of the bar re-renders only when this object changes (OP M5).
  const bar = useMemo<DictationBar>(
    () => ({
      enabled,
      phase,
      target: targetInfo,
      elapsedMs,
      micStarting: dict.state === 'asking',
      level: Math.max(0, Math.min(1, dict.level ?? 0)),
      secondsLeftToday: dict.secondsLeft,
      text,
      newest,
      gaps,
      canInsert,
      wordsDue,
      canUndo,
      undoSerial,
      undoLabel,
      undoBoxConnected,
      language: toBarLanguage(language),
      errorText,
      errorKey,
      start,
      stop,
      insert,
      discard,
      undo: undoInsert,
      retry,
      dropGap,
      showTarget,
      setText,
      setLanguage: setLanguageAction,
    }),
    [
      enabled,
      phase,
      targetInfo,
      elapsedMs,
      dict.state,
      dict.level,
      dict.secondsLeft,
      text,
      newest,
      gaps,
      canInsert,
      wordsDue,
      canUndo,
      undoSerial,
      undoLabel,
      undoBoxConnected,
      language,
      errorText,
      errorKey,
      start,
      stop,
      insert,
      discard,
      undoInsert,
      retry,
      dropGap,
      showTarget,
      setText,
      setLanguageAction,
    ],
  )

  const firstUse = useMemo<DictationFirstUseNotice>(
    () => ({ open: noticeOpen, accept: acceptNotice, cancel: cancelNotice }),
    [noticeOpen, acceptNotice, cancelNotice],
  )

  return (
    <DictationCompositionContext.Provider value={composition}>
      <DictationFirstUseNoticeContext.Provider value={firstUse}>
        <DictationTargetContext.Provider value={registry}>
          <DictationBarContext.Provider value={bar}>{children}</DictationBarContext.Provider>
        </DictationTargetContext.Provider>
      </DictationFirstUseNoticeContext.Provider>
    </DictationCompositionContext.Provider>
  )
}
