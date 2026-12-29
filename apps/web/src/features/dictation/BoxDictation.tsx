// The draft's dictation provider: it hosts the one Dictate bar for the open draft, and BoxDictation, which only
// registers a text box as a target the bar can dictate into.
//
// Decisions taken here, and why.
// 1. One language and one kept text live in the provider; the bar's text, including a late reply that lands after
//    dictation is switched off, is kept there, keyed by account and draft, and shown in a small card at the top.
// 2. When the document is hidden or being left the bar's recording stops at once; the bar keeps its text.
// 3. The workspace's Close asks the guard: it reads the bar's state first, then this draft's kept and recovered
//    speech; Discard drops the bar's text and this draft's kept and recovered parts.
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { FC, ReactNode, RefObject } from 'react'
import { DICTATION_LANGUAGES } from '@arzi/core/apiDictation'
import type { DictationLanguage, DictationStatus } from '@arzi/core/apiDictation'
import type { UiLang } from '@arzi/core/signaturesNext'
import type { MaskMap } from '@arzi/core/masking'
import { safeStorage } from '../../auth/safeStorage'
import { useT, useUiLang } from '../../i18n/language'
import {
  DICTATION_LANGUAGE_KEY,
  FAILED_PART_MARKER,
  stripFailedMarkers as stripLiveMarkers,
} from './dictationText'
import type { RecoveredFailedPart } from './useDictation'
import { useDictationBar, useDictationTarget } from './dictationBar'
import { DictationBarProvider } from './dictationBarProvider'
import './boxDictation.css'

const NO_SUBSCRIBE = (): (() => void) => () => undefined

/** One language for the whole workspace; the same device key the bar reads. */
export const BOX_LANGUAGE_KEY = DICTATION_LANGUAGE_KEY

export interface KeptText {
  text: string
  label: string
  cursor: { start: number; end: number } | null
}

interface BoxWords {
  keptTitle: string
  copy: string
  copied: string
}

const BOX_WORDS: Record<UiLang, BoxWords> = {
  en: {
    keptTitle: 'Dictated text not yet inserted',
    copy: 'Copy',
    copied: 'Copied',
  },
  hi: {
    keptTitle: 'बोलकर लिखा पाठ अभी जोड़ा नहीं गया',
    copy: 'कॉपी करें',
    copied: 'कॉपी हो गया',
  },
}

const wordsFor = (lang: UiLang): BoxWords => BOX_WORDS[lang] ?? BOX_WORDS.en

const isDictationLanguage = (value: unknown): value is DictationLanguage =>
  typeof value === 'string' && (DICTATION_LANGUAGES as readonly string[]).includes(value)

/** The account part of a kept key: account, draft and field joined by NUL. */
const accountOfKey = (key: string): string => {
  const at = key.indexOf('\u0000')
  return at < 0 ? '' : key.slice(0, at)
}

/** Joins newly arrived dictation after text already there, as the live preview joins its parts. */
const appendChunkText = (base: string, chunk: string): string => {
  const trimmed = chunk.trim()
  if (trimmed === '') return base
  if (base === '') return trimmed
  return /\s$/.test(base) ? base + trimmed : `${base} ${trimmed}`
}

/**
 * Removes the markers of failed parts from the moved text helpers (which match only the private-use markers, never
 * an advocate's own brackets), plus the legacy literal '[not transcribed]' that older kept text may still hold.
 */
const stripFailedMarkers = (text: string): string => {
  const result = stripLiveMarkers(text)
  if (!result.includes(FAILED_PART_MARKER)) return result
  return result.split(FAILED_PART_MARKER).join(' ').replace(/[ \t]+/g, ' ').trim()
}

const readLocal = (key: string): string | null => {
  try {
    return safeStorage('local').getItem(key)
  } catch {
    return null
  }
}

const writeLocal = (key: string, value: string): void => {
  try {
    safeStorage('local').setItem(key, value)
  } catch {
    // A browser that refuses site data keeps the state for this visit only.
  }
}

interface Coordinator {
  /** Adds newly arrived text after the entry kept for this key, or creates it; never replaces an edited entry. */
  appendPending(key: string, text: string, label: string, cursor: { start: number; end: number } | null): void
  removeKept(key: string): void
  /** Stores failed parts with their sound handed over by a box that is going away. */
  keepRecovered(key: string, parts: readonly RecoveredFailedPart[]): void
  /** Removes a box's recovered failed parts without wiping their sound (the box has taken them back). */
  takeRecovered(key: string): void
  /** Removes and wipes a box's recovered failed parts (explicit Discard). */
  discardRecovered(key: string): void
}

export interface BoxDictationProviderProps {
  /** /v1/me's dictation block. Missing (an older relay) means off. */
  status?: DictationStatus
  /** A second name for the same block, for callers that name the field as the answer does. */
  dictation?: DictationStatus
  /** The language of the draft: the starting language when this device remembers no choice. */
  language?: DictationLanguage
  /** The open draft, so kept previews stay with it. */
  draftKey?: string
  getIdToken(): string | null
  relayBaseUrl: string
  accountKey?: string
  fetchImpl?: typeof fetch
  /** Filled with the open draft's dictation state, for the workspace's Close to ask before leaving. */
  guardRef?: RefObject<DictationDraftGuard | null>
  /** The tab on screen: a change while idle clears the target (DDEC 2). */
  tab?: string
  /** True while the draft view is the one in front. When false the bar's recording stops at once and keeps its text. */
  inFront?: boolean
  /** True while a draft switch's save is pending: the still-mounted draft is treated as in front by dictation. */
  switchSaving?: () => boolean
  /** Subscribes to the switch save's end: the keep-while-saving effect re-runs when the save answers. */
  subscribeSwitchSaving?: (listener: () => void) => () => void
  /** Called by the bar's Show before it scrolls to and focuses the target box. */
  onShowTarget?(tab: string | undefined, boxKey: string): void
  /** Guards the text sent beside the sound (the word list) with the case register names: the map to hide them with,
   *  or null when nothing may be sent. The sound itself is never searched. Absent: today's request. */
  guardTexts?(texts: readonly string[]): MaskMap | null
  /** Plain sentence shown while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null
  children?: ReactNode
}

/** What the workspace's Close asks: is any dictated text waiting or being recorded, stop the microphone, and drop it. */
export interface DictationDraftGuard {
  hasPending(): boolean
  stopRecording(): void
  /** Drops the bar's held text and this draft's kept and recovered parts, as "Close anyway" chooses. */
  discardPending(): void
  /** Called when a new recording starts in this draft; returns its unsubscribe. */
  onStart(listener: () => void): () => void
}

/** Inside the one bar's provider: hands the bar's own Discard to the draft guard. */
const BarDiscardBridge: FC<{ discardRef: RefObject<(() => void) | null> }> = ({ discardRef }) => {
  const bar = useDictationBar()
  const discard = bar === null ? null : bar.discard
  useEffect(() => {
    discardRef.current = discard
    return () => {
      discardRef.current = null
    }
  }, [discard, discardRef])
  return null
}

export const BoxDictationProvider: FC<BoxDictationProviderProps> = ({
  status,
  dictation,
  language = 'en',
  draftKey = '',
  getIdToken,
  relayBaseUrl,
  accountKey = '',
  fetchImpl,
  guardRef,
  tab,
  inFront = true,
  switchSaving,
  subscribeSwitchSaving,
  onShowTarget,
  guardTexts,
  caseBlockedMessage,
  children,
}) => {
  const block = status ?? dictation
  const enabled = block?.enabled === true
  const statusSeconds = enabled ? Math.max(0, Math.floor(block?.secondsLeftToday ?? 0)) : 0
  const barPendingRef = useRef<(() => boolean) | null>(null)
  const barStopRef = useRef<(() => void) | null>(null)
  const barDiscardRef = useRef<(() => void) | null>(null)
  const startListenersRef = useRef<Set<() => void>>(new Set())
  const handleBarListening = useCallback((): void => {
    for (const listener of [...startListenersRef.current]) listener()
  }, [])

  const [languageChoice, setLanguageChoice] = useState<DictationLanguage>(() => {
    const remembered = readLocal(BOX_LANGUAGE_KEY)
    return isDictationLanguage(remembered) ? remembered : language
  })
  const [secondsLeft, setSecondsLeft] = useState<number>(statusSeconds)
  const [kept, setKept] = useState<Record<string, KeptText>>({})
  const [recovered, setRecovered] = useState<Record<string, readonly RecoveredFailedPart[]>>({})

  const recoveredRef = useRef<Record<string, readonly RecoveredFailedPart[]>>(recovered)
  recoveredRef.current = recovered
  const accountRef = useRef(accountKey)
  const draftRef = useRef(draftKey)
  // The account of this very render, so a late reply from a previous account is refused before any effect runs.
  const currentAccountRef = useRef(accountKey)
  currentAccountRef.current = accountKey
  const keptRef = useRef(kept)
  keptRef.current = kept

  // /v1/me is the authority for the allowance when it changes; every relay answer updates the same one.
  useEffect(() => {
    setSecondsLeft(statusSeconds)
  }, [statusSeconds])

  const setLanguage = useCallback((next: DictationLanguage): void => {
    if (!isDictationLanguage(next)) return
    setLanguageChoice(next)
    writeLocal(BOX_LANGUAGE_KEY, next)
  }, [])

  const reportSecondsLeft = useCallback((seconds: number): void => {
    if (!Number.isFinite(seconds)) return
    const value = Math.max(0, Math.floor(seconds))
    setSecondsLeft((current) => (current === value ? current : value))
  }, [])

  const coordinatorRef = useRef<Coordinator | null>(null)
  if (coordinatorRef.current === null) {
    const coordinator: Coordinator = {
      appendPending: (key, text, label, cursor) => {
        if (text.trim() === '') return
        if (accountOfKey(key) !== currentAccountRef.current) return
        setKept((previous) => {
          const old = previous[key]
          if (old === undefined) return { ...previous, [key]: { text, label, cursor } }
          const joined = appendChunkText(old.text, text)
          if (joined === old.text) return previous
          return { ...previous, [key]: { ...old, text: joined } }
        })
      },
      removeKept: (key) => {
        setKept((previous) => {
          if (!(key in previous)) return previous
          const next = { ...previous }
          delete next[key]
          return next
        })
      },
      keepRecovered: (key, parts) => {
        if (parts.length === 0) return
        if (accountOfKey(key) !== currentAccountRef.current) {
          // A signed-out or previous account's speech is never kept.
          for (const part of parts) part.piece.bytes.fill(0)
          return
        }
        setRecovered((previous) => {
          const existing = previous[key] ?? []
          return { ...previous, [key]: [...existing, ...parts] }
        })
      },
      takeRecovered: (key) => {
        setRecovered((previous) => {
          if (!(key in previous)) return previous
          const next = { ...previous }
          delete next[key]
          return next
        })
      },
      discardRecovered: (key) => {
        const parts = recoveredRef.current[key]
        if (parts !== undefined) {
          for (const part of parts) part.piece.bytes.fill(0)
        }
        setRecovered((previous) => {
          if (!(key in previous)) return previous
          const next = { ...previous }
          delete next[key]
          return next
        })
      },
    }
    coordinatorRef.current = coordinator
  }
  const coordinator = coordinatorRef.current

  // A sign-out or another account lets every kept preview and recovered speech go.
  useEffect(() => {
    if (accountRef.current === accountKey) return
    accountRef.current = accountKey
    setKept({})
    for (const parts of Object.values(recoveredRef.current)) {
      for (const part of parts) part.piece.bytes.fill(0)
    }
    setRecovered({})
  }, [accountKey])

  // A new open draft starts as fresh as a new account (DS L4): an earlier draft's kept text and recovered speech do
  // not belong to it, and the recovered sound is wiped.
  useEffect(() => {
    if (draftRef.current === draftKey) return
    draftRef.current = draftKey
    setKept({})
    for (const parts of Object.values(recoveredRef.current)) {
      for (const part of parts) part.piece.bytes.fill(0)
    }
    setRecovered({})
  }, [draftKey])

  // The workspace's Close asks this draft whether any dictation is still recording or waiting to be inserted.
  useEffect(() => {
    if (guardRef === undefined || guardRef === null) return undefined
    const api: DictationDraftGuard = {
      hasPending: () => {
        // The guard reads the bar's state (DDEC 7), never the DOM.
        if (barPendingRef.current !== null && barPendingRef.current()) return true
        const prefix = `${currentAccountRef.current}\u0000${draftKey}\u0000`
        // Failed parts with their sound kept for Try again count as pending too.
        for (const [key, parts] of Object.entries(recoveredRef.current)) {
          if (key.startsWith(prefix) && parts.length > 0) return true
        }
        return Object.entries(keptRef.current).some(([key, entry]) => {
          if (!key.startsWith(prefix)) return false
          const stripped = stripFailedMarkers(entry.text)
          // Text that is not blank is pending; so is a failed-part marker alone, which keeps its speech for Try again.
          return stripped.trim() !== '' || stripped !== entry.text
        })
      },
      stopRecording: () => {
        barStopRef.current?.()
      },
      onStart: (listener: () => void) => {
        startListenersRef.current.add(listener)
        return () => {
          startListenersRef.current.delete(listener)
        }
      },
      discardPending: () => {
        // The bar holds its own text and gaps: discard them and make the guard see nothing pending at once, before
        // the bar's next render carries the empty state to pendingRef.
        barDiscardRef.current?.()
        barPendingRef.current = () => false
        const prefix = `${currentAccountRef.current}\u0000${draftKey}\u0000`
        const nextKept: Record<string, KeptText> = { ...keptRef.current }
        let keptChanged = false
        for (const key of Object.keys(nextKept)) {
          if (!key.startsWith(prefix)) continue
          delete nextKept[key]
          keptChanged = true
        }
        if (keptChanged) {
          keptRef.current = nextKept
          setKept(nextKept)
        }
        const droppedRecovered = Object.keys(recoveredRef.current).filter((key) => key.startsWith(prefix))
        if (droppedRecovered.length > 0) {
          const nextRecovered = { ...recoveredRef.current }
          for (const key of droppedRecovered) {
            for (const part of nextRecovered[key] ?? []) part.piece.bytes.fill(0)
            delete nextRecovered[key]
          }
          recoveredRef.current = nextRecovered
          setRecovered(nextRecovered)
        }
      },
    }
    guardRef.current = api
    return () => {
      if (guardRef.current === api) guardRef.current = null
    }
  }, [guardRef, draftKey])

  // The draft view is no longer the one in front, or the draft has closed: the recording stops at once, as the Stop
  // button does, and the bar keeps every word already in it. A recording already running when a draft switch save
  // begins is kept while that save is pending, and stops as soon as the save ends if the draft is still not shown:
  // the save's end arrives through the subscription, so the stop does not wait for another state change.
  const getSwitchSaving = useCallback((): boolean => switchSaving?.() ?? false, [switchSaving])
  const switchSavingNow = useSyncExternalStore(
    subscribeSwitchSaving ?? NO_SUBSCRIBE,
    getSwitchSaving,
  )
  useEffect(() => {
    if (!inFront && !switchSavingNow) barStopRef.current?.()
  }, [inFront, switchSavingNow])
  useEffect(
    () => () => {
      barStopRef.current?.()
    },
    [],
  )

  // A document that is hidden or being left stops the recording at once; the bar keeps its text.
  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden' || document.hidden === true) {
        barStopRef.current?.()
      }
    }
    const handlePageHide = (): void => {
      barStopRef.current?.()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [])

  const barKey = `${accountKey}\u0000${draftKey}\u0000bar`
  const handleBarRecoveredTaken = useCallback((): void => {
    coordinator.takeRecovered(barKey)
  }, [coordinator, barKey])
  const handleBarFailedKept = useCallback(
    (parts: RecoveredFailedPart[]): void => {
      coordinator.keepRecovered(barKey, parts)
    },
    [coordinator, barKey],
  )
  const handleBarLateText = useCallback(
    (text: string, account?: string): void => {
      // A reply that arrives after the bar's own hook let go is kept by account, draft and field, never shown
      // for another account. When the hook names the account it recorded under, that account's key is used, so a
      // late reply after a switch is refused by the coordinator instead of being kept under the new account (OP L3).
      if (text.trim() === '') return
      const key = account === undefined ? barKey : `${account}\u0000${draftKey}\u0000bar`
      coordinator.appendPending(key, text, '', null)
    },
    [coordinator, barKey, draftKey],
  )
  const handleBarPendingTaken = useCallback((): void => {
    coordinator.removeKept(barKey)
  }, [coordinator, barKey])

  const uiLang = useUiLang()
  const words = wordsFor(uiLang)
  // Only this account and draft's entries are ever drawn: a late reply from a previous account or an earlier
  // draft never shows here.
  const keptPrefix = `${currentAccountRef.current}\u0000${draftKey}\u0000`
  const keptEntries = Object.entries(kept).filter(([key]) => key.startsWith(keptPrefix))

  return (
    <>
      {keptEntries.length === 0 ? null : (
        <div className="box-dictation__kept-area">
          {keptEntries.map(([key, entry]) => (
            <KeptCard
              key={key}
              entry={entry}
              words={words}
              onDiscard={() => {
                coordinator.removeKept(key)
                coordinator.discardRecovered(key)
              }}
            />
          ))}
        </div>
      )}
      <DictationBarProvider
        enabled={enabled}
        secondsLeft={secondsLeft}
        reportSecondsLeft={reportSecondsLeft}
        language={languageChoice}
        setLanguage={setLanguage}
        getIdToken={getIdToken}
        relayBaseUrl={relayBaseUrl}
        fetchImpl={fetchImpl}
        accountKey={accountKey}
        draftKey={draftKey}
        tab={tab}
        inFront={inFront}
        switchSavingNow={switchSavingNow}
        onShowTarget={onShowTarget}
        {...(guardTexts === undefined ? {} : { guardTexts })}
        {...(caseBlockedMessage === undefined ? {} : { caseBlockedMessage })}
        recoveredParts={recovered[barKey]}
        pendingText={kept[barKey]?.text ?? ''}
        onPendingTextTaken={handleBarPendingTaken}
        onRecoveredTaken={handleBarRecoveredTaken}
        onFailedKept={handleBarFailedKept}
        onLateText={handleBarLateText}
        pendingRef={barPendingRef}
        stopRef={barStopRef}
        onListening={handleBarListening}
      >
        <BarDiscardBridge discardRef={barDiscardRef} />
        {children}
      </DictationBarProvider>
    </>
  )
}

const KeptCard: FC<{
  entry: KeptText
  words: BoxWords
  onDiscard(): void
}> = ({ entry, words, onDiscard }) => {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clipboard === undefined || typeof clipboard.writeText !== 'function') return
    void clipboard.writeText(stripFailedMarkers(entry.text)).then(
      () => {
        setCopied(true)
      },
      () => undefined,
    )
  }
  return (
    <section className="box-dictation__kept-card" aria-label={words.keptTitle}>
      <h3 className="box-dictation__kept-title">{words.keptTitle}</h3>
      {entry.label === '' ? null : <p className="box-dictation__kept-label">{entry.label}</p>}
      <p className="box-dictation__kept-text">{entry.text}</p>
      <div className="box-dictation__kept-actions">
        <button type="button" onClick={copy}>
          {copied ? words.copied : words.copy}
        </button>
        <button type="button" onClick={onDiscard}>
          {t('dictation.preview.discard')}
        </button>
      </div>
    </section>
  )
}

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && ch !== '' && /[\p{L}\p{N}\p{M}]/u.test(ch)

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)
const OPENS = /^[([{"'“‘/-]$/
const CLOSES = /^[.,;:!?)\]}>»"'”’।॥]$/
// A rupee sign or an opening quotation mark starts a new word; a bracket does not ("138(2)").
const STARTS_APART = /^(?:[₹“‘]|"(?=[\p{L}\p{M}\p{N}₹]))/u
const AFTER_WORD = /^[\p{L}\p{M}\p{N}.,;:!?)\]%”’"।]$/u
const ENDS_APART = /(?:[%)”’]|\S")$/
// "plaintiffs’" before "s" is one word, and so is "18%" or "138(2)" before a bracket, a dash or a stroke.
const wantsSpaceAfter = (insert: string, after: string): boolean =>
  ENDS_APART.test(insert) && /^(?:[\p{L}\p{N}₹“‘]|"[\p{L}\p{N}₹])/u.test(after) && !/^s(?![\p{L}\p{M}\p{N}])/iu.test(after)
// A dictated sentence or clause ending in a sign of punctuation is followed by one space before the next word.
const ENDS_SIGN = /[.,:;?!।॥]$/u
// A spoken number joins typed digits without a space only here: the caret stands inside a typed number or a
// replaced selection was a part of one; the typed part is an unfinished date and the piece finishes it; the
// typed part is an unfinished sum after Rs, Rs., ₹, रु or रुपये ending in a comma; or the piece stands directly
// after ₹, an opening bracket, a slash, a plus, or a dash that touches a digit. Every other case gets one space.
const SPOKEN_NUMBER = /^(?:[.,]|[.,]?\p{N}[\p{N}.,/]*)$/u
const TYPED_NUMBER = /\p{N}+(?:[.,/\u2010-\u2015\u2212-]\p{N}+)*/gu
const DASH = /^[\u2010-\u2015\u2212-]$/u
const UNFINISHED_DATE = /(?:^|[^\p{L}\p{M}\p{N}])(\p{N}{1,2})([./\u2010-\u2015\u2212-])(\p{N}{1,2})\2$/u
const DAY_STOP = /(?:^|[^\p{L}\p{M}\p{N}])(\p{N}{1,2})\.$/u
const MONTH_YEAR = /^(\p{N}{1,2})\.(\p{N}{4})$/u
const TWO_OR_FOUR_DIGITS = /^(?:\p{N}{2}|\p{N}{4})$/u
const SUM_TAIL = /(?:^|[^\p{L}\p{M}])(?:Rs\.?|₹|रुपये|रु)\s*[\p{N}.,]*,$/iu
const toAsciiDigits = (s: string): string =>
  s.replace(/[०-९]/g, (d) => String((d.codePointAt(0) ?? 0) - 0x0966))
const smallNumber = (s: string): number => {
  const ascii = toAsciiDigits(s)
  return /^\d+$/.test(ascii) ? Number(ascii) : Number.NaN
}
const between = (s: string, lo: number, hi: number): boolean => {
  const n = smallNumber(s)
  return Number.isFinite(n) && n >= lo && n <= hi
}
const joinsUnfinishedDate = (before: string, spoken: string): boolean => {
  const full = UNFINISHED_DATE.exec(before)
  if (full !== null && between(full[1] ?? '', 1, 31) && between(full[3] ?? '', 1, 12)
    && TWO_OR_FOUR_DIGITS.test(spoken)) {
    return true
  }
  const day = DAY_STOP.exec(before)
  if (day === null || !between(day[1] ?? '', 1, 31)) return false
  const monthYear = MONTH_YEAR.exec(spoken)
  return monthYear !== null && between(monthYear[1] ?? '', 1, 12)
}
const joinsAfterSign = (before: string, after: string): boolean => {
  const prev = before.slice(-1)
  if (prev === '₹' || prev === '(' || prev === '[' || prev === '{' || prev === '/' || prev === '+') return true
  if (!DASH.test(prev)) return false
  return /\p{N}$/u.test(before.slice(0, -1)) || /^\p{N}/u.test(after)
}

/** Places the dictated text at [start, end) of value, with one space where words would touch. */
export const insertDictatedText = (
  value: string,
  start: number,
  end: number,
  text: string,
): { value: string; caret: number } => {
  const s = Math.max(0, Math.min(Math.trunc(start), value.length))
  const e = Math.max(s, Math.min(Math.trunc(end), value.length))
  const before = value.slice(0, s)
  const after = value.slice(e)
  let insert = text
  if (insert === '') return { value, caret: e }
  const prevChar = before.length > 0 ? before[before.length - 1] : undefined
  const nextChar = after.length > 0 ? after[0] : undefined
  // "Section 138." with ".5" keeps one stop and a space, never a doubled stop.
  if (prevChar === '.' && insert[0] === '.') {
    insert = insert.slice(1)
    if (insert === '') return { value, caret: e }
  }
  // A straight quotation mark looks the same at both ends of a phrase, so its other neighbour says which end it is.
  // An even number of double marks before the words means that the last one closes.
  const prevCloses = /[^\s([{/“‘:=–—"'-]["']$/.test(before) && (prevChar !== '"' || (before.split('"').length - 1) % 2 === 0)
  const nextOpens = nextChar === '"' && isWordChar(after[1])
  const numberPiece = SPOKEN_NUMBER.test(insert)
  const spans: Array<[number, number]> = []
  for (const match of value.matchAll(TYPED_NUMBER)) {
    const at = match.index ?? 0
    spans.push([at, at + match[0].length])
  }
  const partOfNumber = numberPiece && (s === e
    ? spans.some(([a, b]) => a < s && s < b)
    : spans.some(([a, b]) => a <= s && e <= b && (a < s || e < b)))
  const againstPrev = partOfNumber || (numberPiece
    && (joinsUnfinishedDate(before, insert) || SUM_TAIL.test(before) || joinsAfterSign(before, after)))
  if (prevChar !== undefined && !isSpace(prevChar) && !againstPrev
    && (!OPENS.test(prevChar) || prevCloses) && (isWordChar(insert[0]) || (AFTER_WORD.test(prevChar) && STARTS_APART.test(insert)))) {
    insert = ` ${insert}`
  }
  // "No. |/2024", "Rs |/-" and "@ |%": the figure dictated into the blank stays against its stroke or percent sign.
  // A piece put inside a typed number joins the digits on the far side too; nothing else joins on that side.
  const againstNext = (nextChar === '/' && /^\/\S/u.test(after)) || (nextChar === '%' && /\p{N}$/u.test(insert))
    || partOfNumber
  if (nextChar !== undefined && !isSpace(nextChar) && !againstNext && (!CLOSES.test(nextChar) || nextOpens) && (isWordChar(insert[insert.length - 1]) || ENDS_SIGN.test(insert) || wantsSpaceAfter(insert, after))) {
    insert = `${insert} `
  }
  return { value: before + insert + after, caret: before.length + insert.length }
}

type BoxElement = HTMLTextAreaElement | HTMLInputElement

export interface BoxDictationProps {
  boxRef: RefObject<BoxElement | null>
  value: string
  onChange(next: string): void
  /** Stable id of this field (kind plus section / paragraph / row / question / diary entry id); never the label. */
  boxKey: string
  disabled?: boolean
  /** Names the box for the bar and its preview, e.g. "Fact 3". Display only. */
  label?: string
  /** The tab this box sits on, for the bar's target visibility (DDEC 2). */
  tab?: string
  /** The longest value the box accepts; an insert past it is refused with both texts kept. */
  maxLength?: number
}

/**
 * Registers the box as a target of the single Dictate bar; it draws nothing itself. boxKey '' takes a stable id
 * from this mount so an unnamed box is still addressable.
 */
export const BoxDictation: FC<BoxDictationProps> = ({
  boxRef,
  value,
  onChange,
  boxKey,
  disabled = false,
  label,
  tab,
  maxLength,
}) => {
  const id = useId()
  const boxLabel = label ?? ''
  const keyPart = boxKey === '' ? id : boxKey
  useDictationTarget({
    boxKey: keyPart,
    label: boxLabel,
    ...(tab === undefined ? {} : { tab }),
    ref: boxRef,
    value,
    onChange,
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(disabled ? { disabled } : {}),
  })
  return null
}
