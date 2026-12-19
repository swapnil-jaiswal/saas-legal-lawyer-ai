// The Dictate button and its preview, ready to sit beside any text box. It is not placed in a box here.
//
// Decisions taken here, and why.
// 1. Hidden while /v1/me says dictation is off (status.enabled false).
// 2. A first-use notice stands before the microphone is asked for, and is remembered on this device unless a
//    shared notice state is given. The notice is the only gate: the language choice and the button wait until it
//    is read or dismissed.
// 3. The language choice starts with the language of the draft and is remembered; Mixed is a choice of its own.
//    When a controlled language is given, no fieldset is drawn and that language is used.
// 4. Nothing is put in by itself: the preview is editable, and only Insert sends the edited text out through onInsert.
// 5. Plain words for every failure; the relay's answer and the recorder's error code are never shown.
// 6. A failed piece has its own visible marker in the preview and its own Try again / Leave it out; a new recording
//    keeps the text and edits already there and continues after them.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FC } from 'react'
import { DICTATION_LANGUAGES } from '@arzi/core/apiDictation'
import type { DictationLanguage, DictationStatus } from '@arzi/core/apiDictation'
import { safeStorage } from '../../auth/safeStorage'
import { useT } from '../../i18n/language'
import { createDictationClient } from './dictationClient'
import { useDictation } from './useDictation'
import type { DictationPart, RecoveredFailedPart } from './useDictation'
import { RecorderStartError } from './recorder'
import type { DictationRecorder, RecorderOptions, RecorderStartFailure } from './recorder'
import { createBrowserRecorder } from './browserRecorder'
import { DictationPreview } from './DictationPreview'
import './dictation.css'

export const DICTATION_NOTICE_KEY = 'arzi.dictation.notice'
export const DICTATION_LANGUAGE_KEY = 'arzi.dictation.language'

/** The words of a failed piece's marker; the id keeps it tied to its own part. */
export const FAILED_PART_MARKER = '[not transcribed]';

// A failed part's marker is wrapped in private-use characters the advocate cannot type, so it never matches
// their own bracketed text such as "[Exhibit #4]".
const MARKER_START = '\uE000';
const MARKER_END = '\uE001';

export const partMarker = (id: number, label: string): string => `${MARKER_START}${label} #${id}${MARKER_END}`;

const markerRange = (text: string, id: number): { start: number; end: number } => {
  const match = new RegExp(`\\uE000[^\\uE000\\uE001]*#${id}\\uE001`).exec(text);
  if (match === null) return { start: -1, end: -1 };
  return { start: match.index, end: match.index + match[0].length };
};

/** Widens a span over one neighbouring space on the same line, never over a line break. */
const spanWithSpace = (text: string, start: number, end: number): { start: number; end: number } => {
  if (text[end] === ' ') return { start, end: end + 1 };
  if (start > 0 && text[start - 1] === ' ') return { start: start - 1, end };
  return { start, end };
};

/** Removes only failed-part markers (private-use wrapped); the advocate's own brackets stay. */
export const stripFailedMarkers = (text: string): string => {
  let result = text;
  let from = 0;
  for (;;) {
    const start = result.indexOf(MARKER_START, from);
    if (start < 0) break;
    const end = result.indexOf(MARKER_END, start + 1);
    if (end < 0) {
      // An unclosed private-use character is not a marker: step past it by a whole character.
      const code = result.codePointAt(start) ?? 0;
      from = start + (code > 0xffff ? 2 : 1);
      continue;
    }
    const span = spanWithSpace(result, start, end + 1);
    result = result.slice(0, span.start) + result.slice(span.end);
    from = 0;
  }
  return result;
};

/** The text to insert: markers of failed parts never go into the document and no other spacing is touched. */
const textToInsert = (text: string): string => stripFailedMarkers(text);

/** True while real or typed preview text exists; a failed part's marker alone is not text. */
const hasPreviewText = (text: string): boolean => stripFailedMarkers(text).trim() !== '';

export interface DictateButtonProps {
  /** /v1/me's dictation block. enabled false hides the button. */
  status: DictationStatus
  /** Controlled language: when given, the per-button language fieldset is not drawn and this language is used. */
  language?: DictationLanguage
  /** Shared first-use notice state: when given, it decides whether the notice is shown. */
  noticeAccepted?: boolean
  onNoticeAccepted?(): void
  /** Shared balance, in seconds: when given, it is shown and kept in step with every relay answer. */
  secondsLeft?: number
  onSecondsLeft?(seconds: number): void
  /** Names the box this button fills, for the button name and the preview heading. */
  label?: string
  /** Asked before the microphone is requested (also after Continue on the notice); false means do nothing. */
  canStart?(): boolean
  /** True from the moment it asks for the microphone until fully stopped. */
  onRecordingChange?(recording: boolean): void
  /** True while unchecked or edited preview text exists, received or typed. */
  onPendingChange?(hasText: boolean, lateText?: string): void
  /** Each new value stops recording at once and keeps the preview. */
  stopSignal?: number
  /** The edited preview text, handed over only when the advocate presses Insert. */
  onInsert(text: string): void
  getIdToken(): string | null
  relayBaseUrl: string
  fetchImpl?: typeof fetch
  /** The signed-in account (null when signed out). The kept preview text is wiped only when this changes. */
  accountKey?: string | null
  /** Failed parts with their sound, handed back by the provider when this box mounts again. */
  recoveredParts?: readonly RecoveredFailedPart[]
  /** Text to start the preview with, e.g. a kept preview restored with its failed parts. */
  initialText?: string
  /** Called once the recovered failed parts have been taken into the preview. */
  onRecoveredTaken?(): void
  /** Called with failed parts that still have their sound as the button unmounts, so Try again works later. */
  onFailedKept?(parts: RecoveredFailedPart[]): void
  /** Called when a piece is on its way or owed after Stop/unmount, and again when no reply is outstanding. */
  onDrainChange?(draining: boolean): void
  /**
   * Late replies for this box that landed while it stayed on screen (PR 47). The preview appends each entry
   * once, after anything the advocate already has, so an older reply never replaces newer words.
   */
  lateTexts?: readonly string[]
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
    // A browser that refuses site data keeps the choice for this visit only.
  }
}

const isDictationLanguage = (value: unknown): value is DictationLanguage =>
  typeof value === 'string' && (DICTATION_LANGUAGES as readonly string[]).includes(value)

const initialLanguage = (draft: DictationLanguage): DictationLanguage => {
  const remembered = readLocal(DICTATION_LANGUAGE_KEY)
  return isDictationLanguage(remembered) ? remembered : draft
}

const formatClock = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Reads the start failure the recorder reports, so each one gets its own plain words. */
const startErrorOf = (error: unknown): RecorderStartFailure | null =>
  error instanceof RecorderStartError ? error.code : null

const appendChunk = (base: string, chunk: string): string => {
  const trimmed = chunk.trim()
  if (trimmed === '') return base
  if (base === '') return trimmed
  return /\s$/.test(base) ? base + trimmed : `${base} ${trimmed}`
}

/**
 * Applies the hook's part changes to what the advocate has edited: a retried part replaces its own marker in
 * place, a left-out part loses its marker, a new part continues after the edited text, and a new failure leaves
 * its marker where its words belong.
 */
const reconcileParts = (
  current: string,
  prevParts: readonly DictationPart[],
  nextParts: readonly DictationPart[],
  markerLabel: string,
): string => {
  const prevById = new Map(prevParts.map((part) => [part.id, part]));
  const nextById = new Map(nextParts.map((part) => [part.id, part]));
  const prevFailed = prevParts.filter((part) => part.state === 'failed');
  const handled = new Set<number>();
  const changes: { start: number; end: number; replacement: string }[] = [];

  for (const part of prevFailed) {
    const range = markerRange(current, part.id);
    if (range.start < 0) continue;
    const next = nextById.get(part.id);
    if (next === undefined) {
      const span = spanWithSpace(current, range.start, range.end);
      changes.push({ start: span.start, end: span.end, replacement: '' });
      handled.add(part.id);
    } else if (next.state === 'done') {
      changes.push({ start: range.start, end: range.end, replacement: next.text.trim() });
      handled.add(part.id);
    }
  }

  let result = current;
  for (const change of changes.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, change.start) + change.replacement + result.slice(change.end);
  }

  for (const part of nextParts) {
    if (handled.has(part.id)) continue;
    const before = prevById.get(part.id);
    if (part.state === 'done' && part.text.trim() !== '' && before?.state !== 'done') {
      result = appendChunk(result, part.text);
    } else if (part.state === 'failed' && before?.state !== 'failed') {
      // A restored part's marker may already be in the kept text under the same id: never double it.
      if (markerRange(result, part.id).start < 0) result = appendChunk(result, partMarker(part.id, markerLabel));
    }
  }
  return result;
};

export const DictateButton: FC<DictateButtonProps> = ({
  status,
  language,
  noticeAccepted,
  onNoticeAccepted,
  secondsLeft,
  onSecondsLeft,
  label,
  canStart,
  onRecordingChange,
  onPendingChange,
  stopSignal,
  onInsert,
  getIdToken,
  relayBaseUrl,
  fetchImpl,
  accountKey = null,
  recoveredParts,
  initialText,
  onRecoveredTaken,
  onFailedKept,
  onDrainChange,
  lateTexts,
}) => {
  const t = useT()
  const radioName = `${useId()}-lang`
  const noticeTitleId = `${radioName}-notice`
  const [localAcknowledged, setLocalAcknowledged] = useState<boolean>(
    () => readLocal(DICTATION_NOTICE_KEY) === 'seen',
  )
  const acknowledged = noticeAccepted !== undefined ? noticeAccepted : localAcknowledged
  const [showNotice, setShowNotice] = useState(false)
  const [localSelected, setLocalSelected] = useState<DictationLanguage>(() => initialLanguage(language ?? 'en'))
  const selected = language !== undefined ? language : localSelected
  const [edited, setEdited] = useState(() => initialText ?? '')
  const [elapsed, setElapsed] = useState(0)
  const [live, setLive] = useState<'none' | 'waiting' | 'recording' | 'text_ready' | 'stopped'>('none')
  const startErrorRef = useRef<RecorderStartFailure | null>(null)
  const partsRef = useRef<readonly DictationPart[]>([])
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const noticeTitleRef = useRef<HTMLParagraphElement | null>(null)
  const focusStopRef = useRef(false)
  const accountKeyRef = useRef(accountKey)
  const phaseSeenRef = useRef<string>('idle')
  const stopSignalRef = useRef(stopSignal)
  const recordingCbRef = useRef(onRecordingChange)
  recordingCbRef.current = onRecordingChange
  const pendingCbRef = useRef(onPendingChange)
  pendingCbRef.current = onPendingChange
  const canStartRef = useRef(canStart)
  canStartRef.current = canStart
  const activeSeenRef = useRef(false)
  const pendingSeenRef = useRef(false)
  const onNoticeAcceptedRef = useRef(onNoticeAccepted)
  onNoticeAcceptedRef.current = onNoticeAccepted
  const mountedRef = useRef(true)
  const lastEditedRef = useRef('')
  const markerLabelRef = useRef('')
  markerLabelRef.current = t('dictation.failed.marker')
  const recoveredTakenRef = useRef(onRecoveredTaken)
  recoveredTakenRef.current = onRecoveredTaken
  const failedKeptRef = useRef(onFailedKept)
  failedKeptRef.current = onFailedKept
  const drainChangeRef = useRef(onDrainChange)
  drainChangeRef.current = onDrainChange

  const handleRecoveredTaken = useCallback((): void => {
    recoveredTakenRef.current?.()
  }, [])

  const handleFailedKept = useCallback((parts: RecoveredFailedPart[]): void => {
    failedKeptRef.current?.(parts)
  }, [])

  const handleDrainChange = useCallback((draining: boolean): void => {
    drainChangeRef.current?.(draining)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const deliverLateText = useCallback((partText: string): void => {
    if (mountedRef.current) return
    const trimmed = partText.trim()
    const hasText = trimmed !== '' || pendingSeenRef.current
    pendingSeenRef.current = hasText
    // The box is gone: hand only this newly arrived part's text to the provider so it can append it.
    pendingCbRef.current?.(hasText, trimmed === '' ? '' : partText)
  }, [])

  const client = useMemo(
    () => createDictationClient({ baseUrl: relayBaseUrl, getIdToken, language: selected, fetchImpl }),
    [relayBaseUrl, getIdToken, selected, fetchImpl],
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

  const timers = useMemo(
    () => ({
      setInterval: (callback: () => void, ms: number): unknown => window.setInterval(callback, ms),
      clearInterval: (handle: unknown): void => {
        window.clearInterval(handle as number)
      },
    }),
    [],
  )

  const dict = useDictation({
    createRecorder,
    client,
    secondsLeftToday: secondsLeft ?? status.secondsLeftToday,
    timers,
    ...(onSecondsLeft === undefined ? {} : { onSecondsLeft }),
    onText: deliverLateText,
    ...(onDrainChange === undefined ? {} : { onDrainingChange: handleDrainChange }),
    ...(onFailedKept === undefined ? {} : { onFailedKept: handleFailedKept }),
    ...(onRecoveredTaken === undefined ? {} : { onRecoveredTaken: handleRecoveredTaken }),
    ...(recoveredParts === undefined ? {} : { recoveredFailed: recoveredParts }),
  })

  const recording = dict.state === 'recording'
  const asking = dict.state === 'asking'
  const failedParts = dict.parts.filter((part) => part.state === 'failed')
  const failedIds = failedParts.map((part) => part.id)
  const nonRetryableIds: number[] = []
  const failedMessages: Record<number, string> = {}
  for (const part of failedParts) {
    if (part.error === 'piece_charged') {
      nonRetryableIds.push(part.id)
      failedMessages[part.id] = t('dictation.error.piece_charged')
    } else if (part.error === 'part_too_long') {
      nonRetryableIds.push(part.id)
      failedMessages[part.id] = t('dictation.error.part_too_long')
    } else if (part.error === 'body_unreadable') {
      failedMessages[part.id] = t('dictation.error.body_unreadable')
    } else if (part.error === 'service_busy') {
      failedMessages[part.id] = t('dictation.error.service_busy')
    }
  }
  // Recording, asking for the microphone and finishing all wait: no insert, discard or language change then.
  const busy = asking || recording || dict.state === 'finishing'

  // Part-by-part reconciliation of arrived text, retried text, left-out text and failed markers.
  useEffect(() => {
    const previous = partsRef.current
    const next = dict.parts
    if (previous === next) return
    partsRef.current = next
    const arrived = next.some(
      (part) =>
        part.state === 'done' &&
        part.text.trim() !== '' &&
        !previous.some((before) => before.id === part.id && before.state === 'done'),
    )
    setEdited((current) => reconcileParts(current, previous, next, markerLabelRef.current))
    if (arrived) setLive('text_ready')
  }, [dict.parts])

  // PR 47: a late reply for this box that lands while the box is on screen is appended to the preview after
  // the advocate's words, never turned into a kept entry that would replace them.
  const lateAppliedRef = useRef(0)
  useEffect(() => {
    const list = lateTexts ?? []
    // BoxDictation clears the list to [] on a key change while this child stays mounted: start counting again
    // so the next late chunk is shown instead of being taken for one already applied (SG4).
    if (list.length < lateAppliedRef.current) lateAppliedRef.current = 0
    if (list.length <= lateAppliedRef.current) return
    const fresh = list.slice(lateAppliedRef.current)
    lateAppliedRef.current = list.length
    setEdited((current) => fresh.reduce((text, chunk) => appendChunk(text, chunk), current))
    setLive('text_ready')
  }, [lateTexts])

  // The visible timer while recording.
  useEffect(() => {
    if (!recording) return
    setElapsed(0)
    const handle = window.setInterval(() => {
      setElapsed((seconds) => seconds + 1)
    }, 1000)
    return () => {
      window.clearInterval(handle)
    }
  }, [recording])

  // The one live status line: waiting, Recording, Text ready to check, Stopped. Never the dictated words.
  useEffect(() => {
    const previous = phaseSeenRef.current
    const current = dict.state
    if (previous === current) return
    phaseSeenRef.current = current
    if (current === 'asking') setLive('waiting')
    else if (current === 'recording') setLive('recording')
    else if (current === 'finishing') setLive('stopped')
    else if (previous === 'recording' || previous === 'asking' || previous === 'finishing') setLive('stopped')
  }, [dict.state])

  // Tell the provider while a recording holds the microphone, and while unchecked text waits in the preview.
  const active = asking || recording || dict.state === 'finishing'
  useEffect(() => {
    if (activeSeenRef.current === active) return
    activeSeenRef.current = active
    recordingCbRef.current?.(active)
  }, [active])

  const pendingText = hasPreviewText(edited)
  useEffect(() => {
    if (lastEditedRef.current === edited) return
    lastEditedRef.current = edited
    pendingSeenRef.current = pendingText
    pendingCbRef.current?.(pendingText)
  }, [edited, pendingText])

  // A new stop signal stops recording at once and keeps the preview.
  const stopDict = dict.stop
  useEffect(() => {
    if (stopSignalRef.current === stopSignal) return
    stopSignalRef.current = stopSignal
    void stopDict()
  }, [stopSignal, stopDict])

  // Account change or sign-out (accountKey null): let the kept text and sound go.
  const discardDict = dict.discard
  useEffect(() => {
    if (accountKeyRef.current === accountKey) return
    accountKeyRef.current = accountKey
    setEdited('')
    setLive('none')
    discardDict()
  }, [accountKey, discardDict])

  // Dictation turned off under the mounted button: stop the microphone and take no new sound, but keep the text
  // to check and its Insert and Discard until the advocate presses one.
  const haltDict = dict.halt
  useEffect(() => {
    if (status.enabled) return
    haltDict()
  }, [status.enabled, haltDict])

  // The notice takes the focus to its heading when it opens.
  useEffect(() => {
    if (showNotice) noticeTitleRef.current?.focus()
  }, [showNotice])

  // After Continue on the notice, focus goes to Stop as soon as it is there (or back to the button if it fails).
  useEffect(() => {
    if (!focusStopRef.current) return
    if (recording || asking) {
      focusStopRef.current = false
      buttonRef.current?.focus()
    } else if (dict.state === 'error' || dict.state === 'idle') {
      focusStopRef.current = false
      buttonRef.current?.focus()
    }
  }, [recording, asking, dict.state])

  const startDict = (): void => {
    startErrorRef.current = null
    void dict.start()
  }

  const beginRecording = (): void => {
    if (dict.secondsLeft <= 0) {
      // Refused before taking the microphone slot; the slot is handed back to whoever holds it.
      recordingCbRef.current?.(false)
      startDict()
      return
    }
    if (canStartRef.current !== undefined && !canStartRef.current()) return
    startDict()
  }

  const handleToggle = (): void => {
    if (recording || dict.state === 'asking') {
      void dict.stop()
      return
    }
    if (dict.state === 'finishing') return
    if (!acknowledged) {
      setShowNotice(true)
      return
    }
    beginRecording()
  }

  const continueAfterNotice = (): void => {
    if (dict.secondsLeft <= 0) {
      if (noticeAccepted === undefined) {
        writeLocal(DICTATION_NOTICE_KEY, 'seen')
        setLocalAcknowledged(true)
      }
      onNoticeAcceptedRef.current?.()
      setShowNotice(false)
      recordingCbRef.current?.(false)
      startDict()
      return
    }
    if (canStartRef.current !== undefined && !canStartRef.current()) return
    if (noticeAccepted === undefined) {
      writeLocal(DICTATION_NOTICE_KEY, 'seen')
      setLocalAcknowledged(true)
    }
    onNoticeAcceptedRef.current?.()
    setShowNotice(false)
    focusStopRef.current = true
    startDict()
  }

  const chooseLanguage = (next: DictationLanguage): void => {
    setLocalSelected(next)
    writeLocal(DICTATION_LANGUAGE_KEY, next)
  }

  const insert = (): void => {
    const text = textToInsert(edited)
    if (text.trim() === '') return
    setEdited('')
    setLive('none')
    dict.discard()
    onInsert(text)
  }

  const discard = (): void => {
    setEdited('')
    setLive('none')
    dict.discard()
  }

  const dictateName = label === undefined ? t('dictation.button.dictate') : t('dictation.button.dictate_labeled', { label })
  const stopName = label === undefined ? t('dictation.button.stop') : t('dictation.button.stop_labeled', { label })

  if (!status.enabled) {
    if (edited === '' && dict.failedCount === 0) return null
    return (
      <div className="dictate">
        <DictationPreview
          text={edited}
          onChange={setEdited}
          onInsert={insert}
          onDiscard={discard}
          failedIds={failedIds}
          nonRetryableIds={nonRetryableIds}
          failedMessages={failedMessages}
          onRetry={(id) => {
            void dict.retryFailed(id)
          }}
          onDrop={(id) => {
            dict.dropFailed(id)
          }}
          {...(label === undefined ? {} : { label })}
        />
      </div>
    )
  }

  const startFailure = dict.state === 'error' ? startErrorRef.current : null
  let errorText: string | null = null
  if (dict.state === 'paused' || dict.error === 'paused') errorText = t('dictation.error.paused')
  else if (dict.error === 'offline') errorText = t('dictation.error.offline')
  else if (dict.error === 'signed_out') errorText = t('dictation.error.signed_out')
  else if (dict.error === 'not_allowed') errorText = t('dictation.error.not_allowed')
  else if (dict.error === 'too_long') errorText = t('dictation.error.too_long')
  else if (dict.error === 'not_configured') errorText = t('dictation.error.unavailable')
  else if (startFailure === 'mic_denied') errorText = t('dictation.error.mic_denied')
  else if (startFailure === 'no_microphone') errorText = t('dictation.error.no_microphone')
  else if (startFailure === 'unsupported') errorText = t('dictation.error.unsupported')
  else if (dict.state === 'error' && dict.failedCount === 0) errorText = t('dictation.error.unavailable')

  const secondsLeftToday = Math.max(0, Math.floor(dict.secondsLeft))
  const minutesLeft = Math.floor(secondsLeftToday / 60)
  const showPreview =
    edited !== '' ||
    dict.failedCount > 0 ||
    dict.state === 'recording' ||
    dict.state === 'finishing'

  const statusText =
    live === 'waiting'
      ? t('dictation.live.waiting_mic')
      : live === 'recording'
        ? t('dictation.button.recording')
        : live === 'text_ready'
          ? t('dictation.live.text_ready')
          : live === 'stopped'
            ? t('dictation.live.stopped')
            : ''

  return (
    <div className="dictate">
      <div className="dictate__row">
        <button
          ref={buttonRef}
          type="button"
          className="dictate__button"
          aria-label={recording || asking ? stopName : dictateName}
          aria-pressed={recording || asking}
          onClick={handleToggle}
          disabled={dict.state === 'finishing'}
        >
          {recording || asking ? t('dictation.button.stop') : t('dictation.button.dictate')}
        </button>

        <p className="dictate__status" role="status" aria-live="polite" aria-atomic="true">
          {statusText}
        </p>
        {recording && live !== 'recording' ? (
          <span className="dictate__recording" aria-hidden="true">
            {t('dictation.button.recording')}
          </span>
        ) : null}
        {recording ? (
          <span className="dictate__timer" aria-hidden="true">
            {formatClock(elapsed)}
          </span>
        ) : null}
      </div>

      {/* The minutes left today stand under the button, before and while recording: whole minutes rounded down,
          and plain words under a minute. */}
      <p className="dictate__minutes">
        {secondsLeftToday < 60
          ? t('dictation.less_than_a_minute')
          : t(minutesLeft === 1 ? 'dictation.minutes_left_one' : 'dictation.minutes_left', { minutes: minutesLeft })}
      </p>

      {language === undefined ? (
        <fieldset className="dictate__langs">
          <legend>{t('dictation.language.label')}</legend>
          {DICTATION_LANGUAGES.map((option) => (
            <label key={option} className="dictate__lang">
              <input
                type="radio"
                name={radioName}
                value={option}
                checked={selected === option}
                disabled={busy}
                onChange={() => {
                  chooseLanguage(option)
                }}
              />
              <span>{t(`dictation.language.${option}`)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {showNotice ? (
        <div className="dictate__notice" role="group" aria-labelledby={noticeTitleId}>
          <p id={noticeTitleId} ref={noticeTitleRef} tabIndex={-1} className="dictate__notice-title">
            {t('dictation.notice.title')}
          </p>
          <p className="dictate__note">{t('dictation.notice.text')}</p>
          <div className="dictate__notice-actions">
            <button type="button" className="btn-primary" onClick={continueAfterNotice}>
              {t('dictation.notice.continue')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNotice(false)
                buttonRef.current?.focus()
              }}
            >
              {t('dictation.notice.cancel')}
            </button>
          </div>
        </div>
      ) : null}

      {errorText === null ? null : (
        <p className="dictate__error" role="alert">
          {errorText}
        </p>
      )}

      {showPreview ? (
        <DictationPreview
          text={edited}
          onChange={setEdited}
          onInsert={insert}
          onDiscard={discard}
          failedIds={failedIds}
          nonRetryableIds={nonRetryableIds}
          failedMessages={failedMessages}
          onRetry={(id) => {
            void dict.retryFailed(id)
          }}
          onDrop={(id) => {
            dict.dropFailed(id)
          }}
          busy={busy}
          failedBusy={busy}
          {...(label === undefined ? {} : { label })}
        />
      ) : null}
    </div>
  )
}
