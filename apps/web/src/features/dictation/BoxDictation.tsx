// Dictation under any text box: one provider for the open draft and one row of Dictate under each box that takes it.
//
// Decisions taken here, and why.
// 1. No provider, or dictation off with nothing kept, draws nothing at all: no wrapper, no space, no margin.
// 2. The provider holds the one recording owner: taken in canStart before the microphone is asked for and released
//    on onRecordingChange(false). The owner can always stop, whatever its box's disabled state.
// 3. The cursor or selection the box held when Dictate was pressed is kept, and follows later typing in the box.
//    It is captured only when recording starts, never when Stop is pressed.
// 4. Insert goes through the box's own change handler once, with one space where words would touch, and the focus
//    returns to the box with the cursor after the inserted text. With maxLength, an insert that would exceed it
//    is refused: both texts stay and the message says how many characters to remove.
// 5. If the box has closed meanwhile, Insert is held back so the preview stays and nothing is lost.
// 6. One language, one notice state and one allowance live in the provider; pending previews of a box that goes
//    away (or of dictation switched off) are kept there, keyed by account, draft and the field's stable boxKey,
//    and shown again when the box returns or in a small card at the top of the workspace.
// 7. When the owner's control strip leaves the visible viewport (IntersectionObserver, visibilitychange, pagehide), the
//    provider sends its stopSignal and the preview is kept.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { FC, MouseEvent, ReactNode, RefObject } from 'react'
import { DICTATION_LANGUAGES } from '@arzi/core/apiDictation'
import type { DictationLanguage, DictationStatus } from '@arzi/core/apiDictation'
import type { UiLang } from '@arzi/core/signaturesNext'
import { safeStorage } from '../../auth/safeStorage'
import { useT, useUiLang } from '../../i18n/language'
import { DictateButton, FAILED_PART_MARKER, stripFailedMarkers as stripLiveMarkers } from './DictateButton'
import type { RecoveredFailedPart } from './useDictation'
import { DICTATION_BAR_ON, useDictationBar, useDictationTarget } from './dictationBar'
import { DictationBarProvider } from './dictationBarProvider'
import './boxDictation.css'

/** Kept in step with DictateButton's own keys: one notice state and one language for the whole workspace. */
export const BOX_NOTICE_KEY = 'arzi.dictation.notice'
export const BOX_LANGUAGE_KEY = 'arzi.dictation.language'

export interface KeptText {
  text: string
  label: string
  cursor: { start: number; end: number } | null
}

interface BoxWords {
  languageLabel: string
  keptTitle: string
  keptLabel: string
  copy: string
  copied: string
  insertUnavailable: string
  tooLong(n: number): string
}

const BOX_WORDS: Record<UiLang, BoxWords> = {
  en: {
    languageLabel: 'Dictation language',
    keptTitle: 'Dictated text not yet inserted',
    keptLabel: 'Dictated text',
    copy: 'Copy',
    copied: 'Copied',
    insertUnavailable: 'This box is unavailable right now, so dictated text cannot be inserted.',
    tooLong: (n) =>
      `This text is ${n} ${n === 1 ? 'character' : 'characters'} too long for this box. Remove ${n} ${
        n === 1 ? 'character' : 'characters'
      } to insert it.`,
  },
  hi: {
    languageLabel: 'बोलकर लिखने की भाषा',
    keptTitle: 'बोलकर लिखा पाठ अभी जोड़ा नहीं गया',
    keptLabel: 'बोलकर लिखा पाठ',
    copy: 'कॉपी करें',
    copied: 'कॉपी हो गया',
    insertUnavailable: 'यह बॉक्स अभी उपलब्ध नहीं है, इसलिए बोलकर लिखा पाठ जोड़ा नहीं जा सकता।',
    tooLong: (n) => `यह पाठ इस बॉक्स के लिए ${n} अक्षर लंबा है। जोड़ने के लिए ${n} अक्षर हटाएँ।`,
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
 * Removes the markers of failed parts exactly as the live preview's Insert does (DictateButton's own function, which
 * matches only its private-use markers, never an advocate's own brackets), plus the legacy literal '[not transcribed]'
 * that older kept text may still hold.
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

export interface BoxDictationContextValue {
  status: DictationStatus
  language: DictationLanguage
  setLanguage(language: DictationLanguage): void
  noticeAccepted: boolean
  acceptNotice(): void
  secondsLeft: number
  reportSecondsLeft(seconds: number): void
  recording: boolean
  /** Per-box stop request counters; each new value stops that box's recording at once. */
  stopSignals: Readonly<Record<string, number>>
  kept: Readonly<Record<string, KeptText>>
  /** Failed parts with their sound kept per box while the box is off the screen, so Try again still works. */
  recovered: Readonly<Record<string, readonly RecoveredFailedPart[]>>
  getIdToken(): string | null
  relayBaseUrl: string
  accountKey: string
  draftKey: string
  fetchImpl?: typeof fetch
}

interface Coordinator {
  owner(): string | null
  /** Takes the one recording slot before the microphone is asked for. False: another box holds it. */
  canStart(id: string): boolean
  /** Called by the button: true from asking for the microphone until fully stopped. */
  recordingChanged(id: string, recording: boolean): void
  /** Bumps the stopSignal of the box that holds the recording slot. */
  stopOwner(): void
  setLiveText(key: string, text: string): void
  clearLiveText(key: string): void
  liveText(key: string): string
  clearAllLiveText(): void
  keepPending(key: string, text: string, label: string, cursor: { start: number; end: number } | null): void
  /** Adds newly arrived text after the entry kept for this key, or creates it; never replaces an edited entry. */
  appendPending(key: string, text: string, label: string, cursor: { start: number; end: number } | null): void
  updateKept(key: string, text: string): void
  removeKept(key: string): void
  /**
   * Holds one mounted box's detached drain (a final piece, a reply still on its way or a retryable failed part's
   * sound) until it arrives, fails or is left out. The key stays pending while any hook's token remains: an old
   * hook finishing after a new one mounted on the same box key removes only its own token.
   */
  setDraining(key: string, token: number, draining: boolean): void
  /** Stores failed parts with their sound handed over by a box that is going away. */
  keepRecovered(key: string, parts: readonly RecoveredFailedPart[]): void
  /** Removes a box's recovered failed parts without wiping their sound (the box has taken them back). */
  takeRecovered(key: string): void
  /** Removes and wipes a box's recovered failed parts (explicit Discard). */
  discardRecovered(key: string): void
  /** Forgets every detached drain entry (account change or sign-out). */
  clearDraining(): void
  /** Registers the one mounted box's live preview, so a late reply appends into it rather than replacing it (PR 47). */
  setLiveAppender(key: string, append: ((text: string) => void) | null): void
  /** Appends a late reply to the mounted live preview for this key; false when no live preview is on screen. */
  appendToLive(key: string, text: string): boolean
  claim(key: string): void
  unclaim(key: string): void
}

const Ctx = createContext<{ value: BoxDictationContextValue; coordinator: Coordinator } | null>(null)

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
  /** Builds the single-provider bar state (DDEC 1-3, 6, 7, 9) even while the build-time switch is off; tests only. */
  barOn?: boolean
  /** The tab on screen: a change while idle clears the target (DDEC 2). */
  tab?: string
  /** Called by the bar's Show before it scrolls to and focuses the target box. */
  onShowTarget?(tab: string | undefined, boxKey: string): void
  children?: ReactNode
}

/** What the workspace's Close asks: is any dictated text waiting or being recorded, stop the microphone, and drop it. */
export interface DictationDraftGuard {
  hasPending(): boolean
  stopRecording(): void
  /** Drops the bar's held text and this draft's kept and recovered parts, as "Close anyway" chooses. */
  discardPending(): void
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
  barOn = false,
  tab,
  onShowTarget,
  children,
}) => {
  const block = status ?? dictation
  const enabled = block?.enabled === true
  const statusSeconds = enabled ? Math.max(0, Math.floor(block?.secondsLeftToday ?? 0)) : 0
  const barActive = DICTATION_BAR_ON || barOn === true
  const barPendingRef = useRef<(() => boolean) | null>(null)
  const barStopRef = useRef<(() => void) | null>(null)
  const barDiscardRef = useRef<(() => void) | null>(null)

  const [languageChoice, setLanguageChoice] = useState<DictationLanguage>(() => {
    const remembered = readLocal(BOX_LANGUAGE_KEY)
    return isDictationLanguage(remembered) ? remembered : language
  })
  const [noticeAccepted, setNoticeAccepted] = useState<boolean>(() => readLocal(BOX_NOTICE_KEY) === 'seen')
  const [secondsLeft, setSecondsLeft] = useState<number>(statusSeconds)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [stopSignals, setStopSignals] = useState<Readonly<Record<string, number>>>({})
  const [kept, setKept] = useState<Record<string, KeptText>>({})
  const [recovered, setRecovered] = useState<Record<string, readonly RecoveredFailedPart[]>>({})
  const [claimed, setClaimed] = useState<ReadonlySet<string>>(() => new Set())

  const ownerRef = useRef<string | null>(null)
  const liveTextRef = useRef<Map<string, string>>(new Map())
  const claimedRef = useRef<Set<string>>(new Set())
  const drainingRef = useRef<Map<string, Set<number>>>(new Map())
  const liveAppenderRef = useRef<Map<string, (text: string) => void>>(new Map())
  const recoveredRef = useRef<Record<string, readonly RecoveredFailedPart[]>>(recovered)
  recoveredRef.current = recovered
  const accountRef = useRef(accountKey)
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

  const acceptNotice = useCallback((): void => {
    writeLocal(BOX_NOTICE_KEY, 'seen')
    setNoticeAccepted(true)
  }, [])

  const reportSecondsLeft = useCallback((seconds: number): void => {
    if (!Number.isFinite(seconds)) return
    const value = Math.max(0, Math.floor(seconds))
    setSecondsLeft((current) => (current === value ? current : value))
  }, [])

  const coordinatorRef = useRef<Coordinator | null>(null)
  if (coordinatorRef.current === null) {
    const coordinator: Coordinator = {
      owner: () => ownerRef.current,
      canStart: (id) => {
        if (ownerRef.current !== null && ownerRef.current !== id) return false
        ownerRef.current = id
        setOwnerId(id)
        return true
      },
      recordingChanged: (id, recording) => {
        if (recording) {
          if (ownerRef.current === null || ownerRef.current === id) {
            ownerRef.current = id
            setOwnerId(id)
          }
          return
        }
        if (ownerRef.current === id) {
          ownerRef.current = null
          setOwnerId(null)
        }
      },
      stopOwner: () => {
        const owner = ownerRef.current
        if (owner === null) return
        setStopSignals((previous) => ({ ...previous, [owner]: (previous[owner] ?? 0) + 1 }))
      },
      setLiveText: (key, text) => {
        if (text.trim() === '') liveTextRef.current.delete(key)
        else liveTextRef.current.set(key, text)
      },
      clearLiveText: (key) => {
        liveTextRef.current.delete(key)
      },
      liveText: (key) => liveTextRef.current.get(key) ?? '',
      clearAllLiveText: () => {
        liveTextRef.current.clear()
      },
      keepPending: (key, text, label, cursor) => {
        if (text.trim() === '') return
        if (accountOfKey(key) !== currentAccountRef.current) return
        setKept((previous) => {
          const old = previous[key]
          if (old !== undefined && old.text === text && old.label === label) return previous
          return { ...previous, [key]: { text, label, cursor } }
        })
      },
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
      updateKept: (key, text) => {
        setKept((previous) => {
          const old = previous[key]
          if (old === undefined) return previous
          return { ...previous, [key]: { ...old, text } }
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
      setDraining: (key, token, draining) => {
        if (draining) {
          if (accountOfKey(key) !== currentAccountRef.current) return
          const tokens = drainingRef.current.get(key)
          if (tokens === undefined) drainingRef.current.set(key, new Set([token]))
          else tokens.add(token)
        } else {
          const tokens = drainingRef.current.get(key)
          if (tokens === undefined) return
          tokens.delete(token)
          if (tokens.size === 0) drainingRef.current.delete(key)
        }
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
      clearDraining: () => {
        drainingRef.current.clear()
      },
      setLiveAppender: (key, append) => {
        if (append === null) liveAppenderRef.current.delete(key)
        else liveAppenderRef.current.set(key, append)
      },
      appendToLive: (key, text) => {
        const append = liveAppenderRef.current.get(key)
        if (append === undefined) return false
        append(text)
        return true
      },
      claim: (key) => {
        if (claimedRef.current.has(key)) return
        claimedRef.current.add(key)
        setClaimed(new Set(claimedRef.current))
      },
      unclaim: (key) => {
        if (!claimedRef.current.has(key)) return
        claimedRef.current.delete(key)
        setClaimed(new Set(claimedRef.current))
      },
    }
    coordinatorRef.current = coordinator
  }
  const coordinator = coordinatorRef.current

  // A sign-out or another account lets every kept preview, live preview, detached drain and recovered speech go.
  useEffect(() => {
    if (accountRef.current === accountKey) return
    accountRef.current = accountKey
    coordinator.clearAllLiveText()
    liveAppenderRef.current.clear()
    ownerRef.current = null
    setOwnerId(null)
    setStopSignals({})
    setKept({})
    coordinator.clearDraining()
    for (const parts of Object.values(recoveredRef.current)) {
      for (const part of parts) part.piece.bytes.fill(0)
    }
    setRecovered({})
  }, [accountKey, coordinator])

  // The workspace's Close asks this draft whether any dictation is still recording or waiting to be inserted.
  useEffect(() => {
    if (guardRef === undefined || guardRef === null) return undefined
    const api: DictationDraftGuard = {
      hasPending: () => {
        // With the bar on, the guard reads the bar's state (DDEC 7), never the DOM.
        if (barPendingRef.current !== null && barPendingRef.current()) return true
        if (ownerRef.current !== null) return true
        if (liveTextRef.current.size > 0) return true
        const account = currentAccountRef.current
        // A detached drain (Stop or unmount with the final piece or a reply still on its way, or a retryable failed
        // part's sound) holds the draft while any mounted or unmounted hook owns a token for the key.
        for (const [key, tokens] of drainingRef.current) {
          if (tokens.size > 0 && accountOfKey(key) === account) return true
        }
        // Failed parts with their sound kept for Try again count as pending too.
        for (const [key, parts] of Object.entries(recoveredRef.current)) {
          if (accountOfKey(key) === account && parts.length > 0) return true
        }
        return Object.entries(keptRef.current).some(([key, entry]) => {
          if (accountOfKey(key) !== account) return false
          const stripped = stripFailedMarkers(entry.text)
          // Text that is not blank is pending; so is a failed-part marker alone, which keeps its speech for Try again.
          return stripped.trim() !== '' || stripped !== entry.text
        })
      },
      stopRecording: () => {
        coordinator.stopOwner()
        barStopRef.current?.()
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
        for (const key of Array.from(liveTextRef.current.keys())) {
          if (key.startsWith(prefix)) liveTextRef.current.delete(key)
        }
      },
    }
    guardRef.current = api
    return () => {
      if (guardRef.current === api) guardRef.current = null
    }
  }, [guardRef, coordinator, draftKey])

  // A document that is hidden or being left stops the recording at once; the preview stays.
  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden' || document.hidden === true) {
        coordinator.stopOwner()
        // With the bar on the one recorder lives in DictationBarProvider (DS H2).
        barStopRef.current?.()
      }
    }
    const handlePageHide = (): void => {
      coordinator.stopOwner()
      barStopRef.current?.()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [coordinator])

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

  const value = useMemo<BoxDictationContextValue>(
    () => ({
      status: { enabled, secondsLeftToday: secondsLeft },
      language: languageChoice,
      setLanguage,
      noticeAccepted,
      acceptNotice,
      secondsLeft,
      reportSecondsLeft,
      recording: ownerId !== null,
      stopSignals,
      kept,
      recovered,
      getIdToken,
      relayBaseUrl,
      accountKey,
      draftKey,
      fetchImpl,
    }),
    [
      enabled,
      secondsLeft,
      languageChoice,
      setLanguage,
      noticeAccepted,
      acceptNotice,
      reportSecondsLeft,
      ownerId,
      stopSignals,
      kept,
      recovered,
      getIdToken,
      relayBaseUrl,
      accountKey,
      draftKey,
      fetchImpl,
    ],
  )

  const context = useMemo(() => ({ value, coordinator }), [value, coordinator])

  const uiLang = useUiLang()
  const words = wordsFor(uiLang)
  // Only the current account's entries are ever drawn: a late reply from a previous account never shows here.
  const keptEntries = Object.entries(kept).filter(
    ([key]) => !claimed.has(key) && accountOfKey(key) === currentAccountRef.current,
  )

  return (
    <Ctx.Provider value={context}>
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
      {barActive ? (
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
          onShowTarget={onShowTarget}
          recoveredParts={recovered[barKey]}
          pendingText={kept[barKey]?.text ?? ''}
          onPendingTextTaken={handleBarPendingTaken}
          onRecoveredTaken={handleBarRecoveredTaken}
          onFailedKept={handleBarFailedKept}
          onLateText={handleBarLateText}
          pendingRef={barPendingRef}
          stopRef={barStopRef}
        >
          <BarDiscardBridge discardRef={barDiscardRef} />
          {children}
        </DictationBarProvider>
      ) : (
        children
      )}
    </Ctx.Provider>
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

/** The one language choice for the workspace: a labelled select, hidden when dictation is off. */
export const DictationLanguageSelect: FC = () => {
  const ctx = useContext(Ctx)
  const uiLang = useUiLang()
  const t = useT()
  if (ctx === null) return null
  const { value, coordinator } = ctx
  if (!value.status.enabled) return null
  const words = wordsFor(uiLang)
  const recording = value.recording || coordinator.owner() !== null
  return (
    <label className="box-dictation__lang">
      <span>{words.languageLabel}</span>
      <select
        className="box-dictation__lang-select"
        value={value.language}
        disabled={recording}
        onChange={(event) => {
          value.setLanguage(event.currentTarget.value as DictationLanguage)
        }}
      >
        {DICTATION_LANGUAGES.map((option) => (
          <option key={option} value={option}>
            {t(`dictation.language.${option}`)}
          </option>
        ))}
      </select>
    </label>
  )
}

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && ch !== '' && /[\p{L}\p{N}\p{M}]/u.test(ch)

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch)
const OPENS = /^[([{"'“‘/-]$/
const CLOSES = /^[.,;:!?)\]}>»"'”’।॥]$/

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
  if (prevChar !== undefined && !isSpace(prevChar) && !OPENS.test(prevChar) && isWordChar(insert[0])) {
    insert = ` ${insert}`
  }
  if (nextChar !== undefined && !isSpace(nextChar) && !CLOSES.test(nextChar) && isWordChar(insert[insert.length - 1])) {
    insert = `${insert} `
  }
  return { value: before + insert + after, caret: before.length + insert.length }
}

/** Removes the markers of failed parts the same way the live preview's Insert does. */
const textToInsert = (text: string): string => stripFailedMarkers(text)

type BoxElement = HTMLTextAreaElement | HTMLInputElement

export interface BoxDictationProps {
  boxRef: RefObject<BoxElement | null>
  value: string
  onChange(next: string): void
  /** Stable id of this field (kind plus section / paragraph / row / question / diary entry id); never the label. */
  boxKey: string
  disabled?: boolean
  /** "under" (default) sits under the box; "bar" joins the box's own action row. */
  placement?: 'under' | 'bar'
  /** Names the box for the button and its preview, e.g. "Fact 3". Display only. */
  label?: string
  /** The tab this box sits on, for the bar's target visibility (DDEC 2). */
  tab?: string
  /** The longest value the box accepts; an insert past it is refused with both texts kept. */
  maxLength?: number
}

interface PendingCaret {
  expected: string
  caret: number
}

type ContractDictateButtonProps = {
  status: DictationStatus
  language?: DictationLanguage
  onInsert(text: string): void
  getIdToken(): string | null
  relayBaseUrl: string
  fetchImpl?: typeof fetch
  accountKey?: string | null
  noticeAccepted?: boolean
  onNoticeAccepted?(): void
  secondsLeft?: number
  onSecondsLeft?(seconds: number): void
  label?: string
  canStart?(): boolean
  onRecordingChange?(recording: boolean): void
  onPendingChange?(hasText: boolean, lateText?: string): void
  stopSignal?: number
  recoveredParts?: readonly RecoveredFailedPart[]
  initialText?: string
  onRecoveredTaken?(): void
  onFailedKept?(parts: RecoveredFailedPart[]): void
  onDrainChange?(draining: boolean): void
  lateTexts?: readonly string[]
}

const ContractDictateButton = DictateButton as unknown as FC<ContractDictateButtonProps>

/**
 * One mounted Dictate button owns one drain token. A box that unmounts mid-drain and mounts again gets a new
 * token, so the old hook's later "drained" call removes only its own token and the provider keeps the key pending
 * while any hook instance still owes a piece or holds retryable failed sound.
 */
let nextDrainToken = 1

const DrainScope: FC<{
  coordinator: Coordinator
  boxKeyRef: RefObject<string>
  children: (onDrainChange: (draining: boolean) => void) => ReactNode
}> = ({ coordinator, boxKeyRef, children }) => {
  const tokenRef = useRef<number | null>(null)
  if (tokenRef.current === null) {
    nextDrainToken += 1
    tokenRef.current = nextDrainToken
  }
  const token = tokenRef.current
  const onDrainChange = useCallback(
    (draining: boolean): void => {
      coordinator.setDraining(boxKeyRef.current, token, draining)
    },
    [coordinator, boxKeyRef, token],
  )
  return <>{children(onDrainChange)}</>
}

export const BoxDictation: FC<BoxDictationProps> = ({
  boxRef,
  value,
  onChange,
  boxKey,
  disabled = false,
  placement = 'under',
  label,
  tab,
  maxLength,
}) => {
  const ctx = useContext(Ctx)
  const t = useT()
  const uiLang = useUiLang()
  const words = wordsFor(uiLang)
  const id = useId()
  const boxLabel = label ?? ''
  const keyPart = boxKey === '' ? id : boxKey
  // With the bar on, a box only registers as a target; the bar owns the button, the text and the recorder.
  const bar = useDictationBar()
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
  const rowRef = useRef<HTMLDivElement | null>(null)
  const cursorRef = useRef<{ start: number; end: number } | null>(null)
  const activeRef = useRef(false)
  const prevValueRef = useRef(value)
  const pendingRef = useRef<PendingCaret | null>(null)
  const timerRef = useRef<number | null>(null)
  const enabledRef = useRef(false)
  const leavingRef = useRef(false)
  const labelRef = useRef<string | undefined>(label)
  labelRef.current = label
  const [blocked, setBlocked] = useState(false)
  const [tooLong, setTooLong] = useState<number | null>(null)
  const [liveInsertBlocked, setLiveInsertBlocked] = useState(false)
  // Late replies that landed while this box was on screen (PR 47): appended to the live preview, never kept
  // as a separate entry that would replace the preview and the advocate's newer words.
  const [lateTexts, setLateTexts] = useState<readonly string[]>([])
  const lateTextsRef = useRef<readonly string[]>([])
  const reasonId = `${id}-insert-reason`

  const coordinator = ctx?.coordinator ?? null
  const direct = ctx === null ? null : ctx.value
  const stopSignals = direct?.stopSignals
  const enabled = direct !== null && direct.status.enabled
  enabledRef.current = enabled
  const myKey = direct === null ? '' : `${direct.accountKey}\u0000${direct.draftKey}\u0000${keyPart}`
  const keyRef = useRef(myKey)
  keyRef.current = myKey

  // Claim this box's kept preview while the row is mounted.
  useEffect(() => {
    if (coordinator === null || direct === null) return undefined
    coordinator.claim(myKey)
    return () => {
      coordinator.unclaim(myKey)
    }
  }, [coordinator, myKey, direct])

  const readPreviewText = (): string => {
    const row = rowRef.current
    if (row === null) return ''
    const field = row.querySelector<HTMLTextAreaElement>('.dictate-preview textarea')
    return field !== null ? field.value : ''
  }

  const captureKeep = useCallback((): void => {
    if (coordinator === null) return
    const key = keyRef.current
    const live = coordinator.liveText(key)
    const text = live !== '' ? live : readPreviewText()
    if (text.trim() === '') {
      coordinator.clearLiveText(key)
      return
    }
    coordinator.keepPending(key, text, labelRef.current ?? '', cursorRef.current)
    coordinator.clearLiveText(key)
  }, [coordinator])

  // Dictation turned off or the row unmounted while a preview was waiting: the provider keeps the text.
  useLayoutEffect(() => {
    return () => {
      leavingRef.current = true
      captureKeep()
      if (coordinator !== null && coordinator.owner() === id) coordinator.recordingChanged(id, false)
    }
  }, [captureKeep, coordinator, enabled, id])

  useEffect(() => {
    leavingRef.current = false
  }, [enabled, myKey])

  // The owner's control strip leaving the visible viewport (minus the phone's sticky footer) stops its recording at once;
  // the preview stays.
  useEffect(() => {
    if (coordinator === null || direct === null || !enabled) return undefined
    const row = rowRef.current
    if (row === null || typeof IntersectionObserver === 'undefined') return undefined
    const strip = row.querySelector<HTMLElement>('.dictate__button') ?? row.querySelector<HTMLElement>('.dictate__row') ?? row
    // Under the phone breakpoint the sticky bottom bar is measured, not guessed: the strip must stay above it.
    const bottomInset = (): number => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 0
      if (!window.matchMedia('(max-width: 639px)').matches) return 0
      const footer = document.querySelector<HTMLElement>('.app-layout .app-layout__nav')
      if (footer === null) return 80
      const style = window.getComputedStyle(footer)
      if (style.position !== 'sticky' && style.position !== 'fixed') return 0
      const height = footer.getBoundingClientRect().height
      return height > 0 ? Math.ceil(height) : 80
    }
    let observer: IntersectionObserver | null = null
    const attach = (): void => {
      observer?.disconnect()
      const inset = bottomInset()
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting && coordinator.owner() === id) coordinator.stopOwner()
          }
        },
        { rootMargin: `0px 0px ${String(-inset)}px 0px` },
      )
      observer.observe(strip)
    }
    attach()
    const onResize = (): void => {
      attach()
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      observer?.disconnect()
    }
  }, [coordinator, direct, enabled, id])

  // A disabled box cannot take dictation text: the live preview's Insert is shown disabled with a reason, and its
  // Discard stays usable. The preview lives inside DictateButton, so its Insert button is kept in step here.
  useEffect(() => {
    if (!disabled || coordinator === null || direct === null) {
      setLiveInsertBlocked(false)
      return undefined
    }
    const row = rowRef.current
    if (row === null) return undefined
    // Only attributes this effect itself added are recorded; React-owned attributes are never restored overwritten.
    const disabledByUs = new Set<HTMLButtonElement>()
    const describedByUs = new Map<HTMLButtonElement, string | null>()
    const sync = (): void => {
      const actions = row.querySelector<HTMLElement>(
        '.dictate-preview:not(.box-dictation__kept) .dictate-preview__actions',
      )
      const insert = actions?.querySelector<HTMLButtonElement>('button') ?? null
      setLiveInsertBlocked(insert !== null)
      if (insert === null) return
      if (!insert.disabled) {
        insert.disabled = true
        disabledByUs.add(insert)
      }
      // Kept in disabledByUs: our own attribute change triggers this observer again, and it stays our doing.
      if (insert.getAttribute('aria-describedby') !== reasonId) {
        if (!describedByUs.has(insert)) describedByUs.set(insert, insert.getAttribute('aria-describedby'))
        insert.setAttribute('aria-describedby', reasonId)
      }
    }
    sync()
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(sync)
    observer?.observe(row, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-describedby'],
    })
    return () => {
      observer?.disconnect()
      for (const button of disabledByUs) {
        if (button.disabled) button.disabled = false
      }
      for (const [button, prev] of describedByUs) {
        if (button.getAttribute('aria-describedby') !== reasonId) continue
        if (prev === null) button.removeAttribute('aria-describedby')
        else button.setAttribute('aria-describedby', prev)
      }
    }
  }, [disabled, coordinator, direct, reasonId])

  // The cursor follows typing in the box while a dictation is waiting to be inserted.
  useEffect(() => {
    const prev = prevValueRef.current
    prevValueRef.current = value
    if (!activeRef.current || prev === value) return
    const cur = cursorRef.current
    if (cur === null) return
    let prefix = 0
    const minLen = Math.min(prev.length, value.length)
    while (prefix < minLen && prev[prefix] === value[prefix]) prefix += 1
    let suffix = 0
    const maxSuffix = minLen - prefix
    while (suffix < maxSuffix && prev[prev.length - 1 - suffix] === value[value.length - 1 - suffix]) suffix += 1
    const changeStart = prefix
    const changeEnd = prev.length - suffix
    const delta = value.length - prev.length
    if (changeEnd <= cur.start) {
      cursorRef.current = { start: Math.max(0, cur.start + delta), end: Math.max(0, cur.end + delta) }
    } else if (changeStart < cur.end && changeEnd > cur.start) {
      const at = Math.max(0, changeStart + Math.max(0, value.length - suffix - prefix))
      cursorRef.current = { start: at, end: at }
    }
  }, [value])

  // The focus goes back to the box with the cursor after the new text, once the box holds it.
  useEffect(() => {
    const pending = pendingRef.current
    if (pending === null || value !== pending.expected) return
    const el = boxRef.current
    if (el === null) return
    pendingRef.current = null
    try {
      el.focus()
      el.setSelectionRange(pending.caret, pending.caret)
    } catch {
      // A box that refuses the selection still has the text.
    }
  }, [value, boxRef])

  const captureCursor = useCallback(() => {
    const el = boxRef.current
    const start = el !== null && typeof el.selectionStart === 'number' ? el.selectionStart : value.length
    const end = el !== null && typeof el.selectionEnd === 'number' ? el.selectionEnd : start
    cursorRef.current = {
      start: Math.max(0, Math.min(start, value.length)),
      end: Math.max(0, Math.min(end, value.length)),
    }
    activeRef.current = true
  }, [boxRef, value])

  const scheduleBlocked = (): void => {
    setBlocked(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      setBlocked(false)
      timerRef.current = null
    }, 4000)
  }

  const onClickCapture = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target as Element | null
    if (target === null || typeof target.closest !== 'function') return
    const button = target.closest('button')
    if (button === null) return
    if (button.closest('.box-dictation__kept') !== null) return
    const preview = button.closest('.dictate-preview')
    if (preview !== null) {
      const actions = button.closest('.dictate-preview__actions')
      const isInsert = actions !== null && actions.querySelector('button') === button
      // The box has closed (or is busy): hold Insert where it is, so nothing is lost. Discard stays usable.
      if (isInsert && (disabled || boxRef.current === null)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    if (button.closest('.dictate__notice') !== null) return
    // Every other button in the row is DictateButton's own toggle, whatever its wording or class.
    const isOwner = coordinator !== null && coordinator.owner() === id
    if (isOwner) {
      // The owner can always stop, whatever the box's disabled state; its insertion point stays as captured.
      return
    }
    if (disabled) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (coordinator !== null && coordinator.owner() !== null) {
      event.preventDefault()
      event.stopPropagation()
      scheduleBlocked()
      return
    }
    setBlocked(false)
    captureCursor()
  }

  // A new box, account or draft starts with no pending late replies.
  useEffect(() => {
    if (lateTextsRef.current.length === 0) return
    lateTextsRef.current = []
    setLateTexts([])
  }, [myKey])

  const handlePendingChange = (hasText: boolean, lateText?: string): void => {
    if (coordinator === null) return
    const key = keyRef.current
    if (lateText !== undefined) {
      if (lateText.trim() === '') return
      // PR 47: when the box is on screen with a live Dictate button (possibly newer words), append the late
      // reply to that preview instead of creating a kept entry that would replace the button and its text.
      if (coordinator.appendToLive(key, lateText)) return
      // A reply that arrived after the box left the screen: keep it after anything already kept, never over an edit.
      coordinator.appendPending(key, lateText, labelRef.current ?? '', cursorRef.current)
      return
    }
    if (hasText) {
      const text = readPreviewText()
      if (text !== '') coordinator.setLiveText(key, text)
      return
    }
    if (!enabledRef.current || leavingRef.current) return
    const remaining = readPreviewText()
    if (remaining.trim() === '') coordinator.clearLiveText(key)
  }

  const syncPreviewText = (): void => {
    if (coordinator === null) return
    const text = readPreviewText()
    const key = keyRef.current
    if (text.trim() === '') coordinator.clearLiveText(key)
    else coordinator.setLiveText(key, text)
  }

  const keptEntry = direct === null ? undefined : direct.kept[myKey]
  const recoveredParts = direct === null ? undefined : direct.recovered[myKey]
  const hasRecovered = recoveredParts !== undefined && recoveredParts.length > 0

  // Once the kept preview is on screen the live preview is gone: its late-reply buffer starts fresh.
  useEffect(() => {
    if (keptEntry === undefined || lateTextsRef.current.length === 0) return
    lateTextsRef.current = []
    setLateTexts([])
  }, [keptEntry])

  // PR 47: while the live Dictate button is the one on screen for this box, a late reply for the same box key
  // is appended into its preview (after the advocate's latest words) instead of replacing it with a kept entry.
  const showingKept = keptEntry !== undefined && !(hasRecovered && direct?.status.enabled === true)
  const liveShown = bar === null && direct !== null && direct.status.enabled && !showingKept
  const appendLateToPreview = useCallback(
    (text: string): void => {
      if (coordinator === null) return
      const key = keyRef.current
      const base = readPreviewText() || coordinator.liveText(key)
      coordinator.setLiveText(key, appendChunkText(base, text))
      const next = [...lateTextsRef.current, text]
      lateTextsRef.current = next
      setLateTexts(next)
    },
    [coordinator],
  )
  useEffect(() => {
    if (coordinator === null || !liveShown) return undefined
    const key = myKey
    coordinator.setLiveAppender(key, appendLateToPreview)
    return () => {
      // Only this very handler is removed: a newer mount for the same key keeps its own.
      coordinator.setLiveAppender(key, null)
    }
  }, [appendLateToPreview, coordinator, liveShown, myKey])

  const insertNow = (current: string, cur: { start: number; end: number }, text: string): boolean => {
    const result = insertDictatedText(current, cur.start, cur.end, text)
    if (maxLength !== undefined && result.value.length > maxLength) {
      setTooLong(result.value.length - maxLength)
      return false
    }
    setTooLong(null)
    activeRef.current = false
    pendingRef.current = { expected: result.value, caret: result.caret }
    onChange(result.value)
    return true
  }

  const handleInsert = (text: string): void => {
    if (disabled) return
    const el = boxRef.current
    const current = el !== null ? el.value : value
    const cur = cursorRef.current ?? { start: current.length, end: current.length }
    if (insertNow(current, cur, text)) {
      if (coordinator !== null) {
        coordinator.clearLiveText(keyRef.current)
        coordinator.removeKept(keyRef.current)
        coordinator.discardRecovered(keyRef.current)
      }
      return
    }
    // Too long: keep both texts, and keep the dictated text where the advocate can shorten it.
    if (coordinator !== null) coordinator.keepPending(keyRef.current, text, boxLabel, cur)
  }

  const handleKeptInsert = (): void => {
    if (disabled || keptEntry === undefined) return
    const el = boxRef.current
    // The box has closed meanwhile: hold Insert back so the kept preview stays and nothing is lost.
    if (el === null) return
    const text = textToInsert(keptEntry.text)
    if (text.trim() === '') return
    const current = value
    const stored = keptEntry.cursor
    let cur = stored
    if (cur === null) {
      const start = typeof el.selectionStart === 'number' ? el.selectionStart : current.length
      const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : start
      cur = {
        start: Math.max(0, Math.min(start, current.length)),
        end: Math.max(0, Math.min(end, current.length)),
      }
    }
    if (insertNow(current, cur, text)) {
      if (coordinator !== null) {
        coordinator.clearLiveText(keyRef.current)
        coordinator.removeKept(keyRef.current)
        coordinator.discardRecovered(keyRef.current)
      }
    }
  }

  const handleKeptDiscard = (): void => {
    setTooLong(null)
    if (coordinator !== null) {
      coordinator.clearLiveText(keyRef.current)
      coordinator.removeKept(keyRef.current)
      coordinator.discardRecovered(keyRef.current)
    }
  }

  if (bar !== null) return null
  if (direct === null || coordinator === null) return null

  const rowClass =
    placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation'
  const keptText = keptEntry === undefined ? '' : textToInsert(keptEntry.text)

  if (keptEntry !== undefined && !(hasRecovered && direct.status.enabled)) {
    return (
      <div
        ref={rowRef}
        className={rowClass}
        onInputCapture={(event) => {
          const target = event.target as Element | null
          if (target === null || typeof target.closest !== 'function' || target.closest('.dictate-preview') === null) return
          coordinator.updateKept(keyRef.current, (target as HTMLTextAreaElement).value)
          setTooLong(null)
        }}
      >
        <section className="dictate-preview box-dictation__kept" aria-label={words.keptTitle}>
          <h3 className="dictate-preview__heading">{words.keptTitle}</h3>
          {boxLabel === '' ? null : <p className="box-dictation__kept-label">{boxLabel}</p>}
          <label className="dictate-preview__label" htmlFor={`${id}-kept`}>
            {t('dictation.preview.label')}
          </label>
          <textarea
            id={`${id}-kept`}
            className="dictate-preview__text"
            value={keptEntry.text}
            rows={4}
            onChange={(event) => {
              coordinator.updateKept(keyRef.current, event.currentTarget.value)
              setTooLong(null)
            }}
          />
          {tooLong === null ? null : (
            <p className="dictate__error" role="alert">
              {words.tooLong(tooLong)}
            </p>
          )}
          <div className="dictate-preview__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={handleKeptInsert}
              disabled={disabled || keptText.trim() === ''}
              aria-describedby={disabled ? reasonId : undefined}
            >
              {t('dictation.preview.insert')}
            </button>
            <button type="button" onClick={handleKeptDiscard}>
              {t('dictation.preview.discard')}
            </button>
          </div>
          {disabled ? (
            <p id={reasonId} className="box-dictation__reason" role="status">
              {words.insertUnavailable}
            </p>
          ) : null}
        </section>
      </div>
    )
  }

  if (!direct.status.enabled) return null

  return (
    <div
      ref={rowRef}
      className={rowClass}
      onClickCapture={onClickCapture}
      onInputCapture={(event) => {
        const target = event.target as Element | null
        if (target === null || typeof target.closest !== 'function' || target.closest('.dictate-preview') === null) return
        syncPreviewText()
      }}
      onChangeCapture={(event) => {
        const target = event.target as Element | null
        if (target === null || typeof target.closest !== 'function' || target.closest('.dictate-preview') === null) return
        syncPreviewText()
      }}
      onMouseDownCapture={(event) => {
        const target = event.target as Element | null
        if (target === null || typeof target.closest !== 'function') return
        const button = target.closest('button')
        if (button === null) return
        if (
          button.closest('.dictate-preview') !== null ||
          button.closest('.dictate__notice') !== null ||
          button.closest('.box-dictation__kept') !== null
        ) {
          return
        }
        // The selection is captured only when recording starts, never when Stop is pressed.
        if (coordinator.owner() === id) return
        if (disabled || coordinator.owner() !== null) return
        captureCursor()
      }}
    >
      <DrainScope coordinator={coordinator} boxKeyRef={keyRef}>
        {(onDrainChange) => (
          <ContractDictateButton
            status={direct.status}
            language={direct.language}
            noticeAccepted={direct.noticeAccepted}
            onNoticeAccepted={direct.acceptNotice}
            secondsLeft={direct.secondsLeft}
            onSecondsLeft={direct.reportSecondsLeft}
            label={label}
            canStart={() => {
              if (!enabled || disabled) return false
              if (direct.secondsLeft <= 0) {
                // A start refused at 0 seconds never becomes active; never keep the one recording slot for it.
                if (coordinator.owner() === id) coordinator.recordingChanged(id, false)
                return coordinator.owner() === null
              }
              return coordinator.canStart(id)
            }}
            onRecordingChange={(recording) => {
              coordinator.recordingChanged(id, recording)
            }}
            onPendingChange={handlePendingChange}
            stopSignal={stopSignals?.[id] ?? 0}
            onInsert={handleInsert}
            getIdToken={direct.getIdToken}
            relayBaseUrl={direct.relayBaseUrl}
            fetchImpl={direct.fetchImpl}
            {...{ accountKey: direct.accountKey }}
            {...(recoveredParts === undefined ? {} : { recoveredParts })}
            {...(keptEntry === undefined ? {} : { initialText: keptEntry.text })}
            onRecoveredTaken={() => {
              // The hook has taken the recovered failed parts: the provider lets its copy and the marker-only kept text go.
              coordinator.takeRecovered(keyRef.current)
              coordinator.removeKept(keyRef.current)
            }}
            onFailedKept={(parts) => {
              coordinator.keepRecovered(keyRef.current, parts)
            }}
            onDrainChange={onDrainChange}
            lateTexts={lateTexts}
          />
        )}
      </DrainScope>
      {disabled && liveInsertBlocked ? (
        <p id={reasonId} className="box-dictation__reason" role="status">
          {words.insertUnavailable}
        </p>
      ) : null}
      {blocked ? (
        <p role="alert" className="box-dictation__notice">
          {t('dictation_box.busy')}
        </p>
      ) : null}
      {tooLong === null ? null : (
        <p className="dictate__error" role="alert">
          {words.tooLong(tooLong)}
        </p>
      )}
    </div>
  )
}
