// The Dictate button and its preview, ready to sit beside any text box. It is not placed in a box here.
//
// Decisions taken here, and why.
// 1. Hidden while /v1/me says dictation is off (status.enabled false).
// 2. A first-use notice stands before the microphone is asked for, and is remembered on this device. The notice is
//    the only gate: the language choice and the button wait until it is read or dismissed.
// 3. The language choice starts with the language of the draft and is remembered; Mixed is a choice of its own.
// 4. Nothing is put in by itself: the preview is editable, and only Insert sends the edited text out through onInsert.
// 5. Plain words for every failure; the relay's answer and the recorder's error code are never shown.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FC } from 'react'
import { DICTATION_LANGUAGES } from '@arzi/core/apiDictation'
import type { DictationLanguage, DictationStatus } from '@arzi/core/apiDictation'
import { safeStorage } from '../../auth/safeStorage'
import { useT } from '../../i18n/language'
import { createDictationClient } from './dictationClient'
import { useDictation } from './useDictation'
import { RecorderStartError } from './recorder'
import type { DictationRecorder, RecorderOptions, RecorderStartFailure } from './recorder'
import { createBrowserRecorder } from './browserRecorder'
import { DictationPreview } from './DictationPreview'
import './dictation.css'

export const DICTATION_NOTICE_KEY = 'arzi.dictation.notice'
export const DICTATION_LANGUAGE_KEY = 'arzi.dictation.language'

export interface DictateButtonProps {
  /** /v1/me's dictation block. enabled false hides the button. */
  status: DictationStatus
  /** The language of the draft: the starting language when this device remembers no choice. */
  language: DictationLanguage
  /** The edited preview text, handed over only when the advocate presses Insert. */
  onInsert(text: string): void
  getIdToken(): string | null
  relayBaseUrl: string
  fetchImpl?: typeof fetch
  /** The signed-in account (null when signed out). The kept preview text is wiped only when this changes. */
  accountKey?: string | null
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

/** Steps forward one whole character (a code point, not half a surrogate pair). */
const nextSearchFrom = (text: string, at: number): number => at + ((text.codePointAt(at) ?? 0) > 0xffff ? 2 : 1)

/** Applies a change in the dictated text to what the advocate has edited: a late part goes into its place. */
const applyDictText = (previous: string, next: string, current: string): string => {
  if (current === previous) return next
  if (next.startsWith(previous)) return current + next.slice(previous.length)
  if (previous.startsWith(next)) return next
  const maxPrefix = Math.min(previous.length, next.length)
  let prefix = 0
  while (prefix < maxPrefix && previous[prefix] === next[prefix]) prefix += 1
  let suffix = 0
  const maxSuffix = maxPrefix - prefix
  while (suffix < maxSuffix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1
  const inserted = next.slice(prefix, next.length - suffix)
  if (inserted === '') return current
  // Find the unchanged context around the new part in the edited text; if it has been rewritten, put the new part at the end.
  const before = previous.slice(0, prefix)
  const after = suffix > 0 ? previous.slice(previous.length - suffix) : ''
  const places: number[] = []
  if (before === '') {
    if (after === '') return inserted + current
    let at = current.indexOf(after)
    while (at >= 0) {
      places.push(at)
      at = current.indexOf(after, nextSearchFrom(current, at))
    }
  } else {
    let found = current.indexOf(before)
    while (found >= 0) {
      const at = found + before.length
      if (after === '' || current.indexOf(after, at) >= 0) places.push(at)
      found = current.indexOf(before, nextSearchFrom(current, found))
    }
  }
  if (places.length === 0) return current + inserted
  if (places.length === 1) {
    const only = places[0] as number
    return current.slice(0, only) + inserted + current.slice(only)
  }
  // The words around the part occur more than once: take the place nearest to where the part belonged.
  const expected: number[] = []
  if (previous !== '') {
    let at = current.indexOf(previous)
    while (at >= 0) {
      expected.push(at + prefix)
      at = current.indexOf(previous, nextSearchFrom(current, at))
    }
  }
  const targets = expected.length > 0 ? expected : [prefix]
  let best = places[0] as number
  let bestDistance = Number.POSITIVE_INFINITY
  for (const place of places) {
    for (const target of targets) {
      const distance = Math.abs(place - target)
      if (distance < bestDistance) {
        bestDistance = distance
        best = place
      }
    }
  }
  return current.slice(0, best) + inserted + current.slice(best)
}

export const DictateButton: FC<DictateButtonProps> = ({
  status,
  language,
  onInsert,
  getIdToken,
  relayBaseUrl,
  fetchImpl,
  accountKey = null,
}) => {
  const t = useT()
  const radioName = `${useId()}-lang`
  const noticeTitleId = `${radioName}-notice`
  const [acknowledged, setAcknowledged] = useState<boolean>(() => readLocal(DICTATION_NOTICE_KEY) === 'seen')
  const [showNotice, setShowNotice] = useState(false)
  const [selected, setSelected] = useState<DictationLanguage>(() => initialLanguage(language))
  const [edited, setEdited] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const startErrorRef = useRef<RecorderStartFailure | null>(null)
  const syncedTextRef = useRef('')
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const noticeTitleRef = useRef<HTMLParagraphElement | null>(null)
  const focusStopRef = useRef(false)
  const accountKeyRef = useRef(accountKey)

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
    secondsLeftToday: status.secondsLeftToday,
    timers,
  })

  const recording = dict.state === 'recording'
  const asking = dict.state === 'asking'
  // Recording, asking for the microphone and finishing all wait: no insert, discard or language change then.
  const busy = asking || recording || dict.state === 'finishing'

  // The text arrives piece by piece: put a new part in its place and keep what the advocate has edited.
  useEffect(() => {
    const previous = syncedTextRef.current
    if (dict.text === previous) return
    syncedTextRef.current = dict.text
    setEdited((current) => applyDictText(previous, dict.text, current))
  }, [dict.text])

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

  // Account change or sign-out (accountKey null): let the kept text and sound go.
  const discardDict = dict.discard
  useEffect(() => {
    if (accountKeyRef.current === accountKey) return
    accountKeyRef.current = accountKey
    setEdited('')
    syncedTextRef.current = ''
    discardDict()
  }, [accountKey, discardDict])

  // Dictation turned off under the mounted button (the server says it is off): stop the microphone and take
  // no new sound, but keep the text to check and its Insert and Discard until the advocate presses one.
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

  const beginRecording = (): void => {
    startErrorRef.current = null
    void dict.start()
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
    writeLocal(DICTATION_NOTICE_KEY, 'seen')
    setAcknowledged(true)
    setShowNotice(false)
    focusStopRef.current = true
    beginRecording()
  }

  const chooseLanguage = (next: DictationLanguage): void => {
    setSelected(next)
    writeLocal(DICTATION_LANGUAGE_KEY, next)
  }

  const insert = (): void => {
    const text = edited
    setEdited('')
    syncedTextRef.current = ''
    dict.discard()
    onInsert(text)
  }

  const discard = (): void => {
    setEdited('')
    syncedTextRef.current = ''
    dict.discard()
  }

  if (!status.enabled) {
    if (edited === '' && dict.failedCount === 0) return null
    return (
      <div className="dictate">
        <DictationPreview
          text={edited}
          onChange={setEdited}
          onInsert={insert}
          onDiscard={discard}
          failedCount={dict.failedCount}
          onRetry={() => {
            void dict.retryFailed()
          }}
          onDrop={dict.dropFailed}
        />
      </div>
    )
  }

  const startFailure = dict.state === 'error' ? startErrorRef.current : null
  let errorText: string | null = null
  if (dict.state === 'paused' || dict.error === 'paused') errorText = t('dictation.error.paused')
  else if (dict.error === 'offline') errorText = t('dictation.error.offline')
  else if (dict.error === 'signed_out') errorText = t('dictation.error.signed_out')
  else if (dict.error === 'not_configured') errorText = t('dictation.error.unavailable')
  else if (startFailure === 'mic_denied') errorText = t('dictation.error.mic_denied')
  else if (startFailure === 'no_microphone') errorText = t('dictation.error.no_microphone')
  else if (startFailure === 'unsupported') errorText = t('dictation.error.unsupported')
  else if (dict.state === 'error' && dict.failedCount === 0) errorText = t('dictation.error.unavailable')

  const minutesLeft = Math.max(0, Math.ceil(dict.secondsLeft / 60))
  const showPreview =
    dict.text !== '' ||
    dict.failedCount > 0 ||
    dict.state === 'recording' ||
    dict.state === 'finishing'

  return (
    <div className="dictate">
      <div className="dictate__row">
        <button
          ref={buttonRef}
          type="button"
          className="dictate__button"
          aria-pressed={recording}
          onClick={handleToggle}
          disabled={dict.state === 'finishing'}
        >
          {recording || asking ? t('dictation.button.stop') : t('dictation.button.dictate')}
        </button>

        <p className="dictate__status" role="status" aria-live="polite" aria-atomic="true">
          {recording ? (
            <>
              <span className="dictate__recording">{t('dictation.button.recording')}</span>
              <span className="dictate__timer" aria-hidden="true">
                {' '}
                {formatClock(elapsed)}
              </span>
            </>
          ) : asking ? (
            t('dictation.live.waiting_mic')
          ) : dict.state === 'finishing' ? (
            t('dictation.live.stopped')
          ) : null}
        </p>
      </div>

      {recording ? (
        <p className="dictate__minutes">
          {t(minutesLeft === 1 ? 'dictation.minutes_left_one' : 'dictation.minutes_left', { minutes: minutesLeft })}
        </p>
      ) : null}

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
          failedCount={dict.failedCount}
          onRetry={() => {
            void dict.retryFailed()
          }}
          onDrop={dict.dropFailed}
          busy={busy}
          failedBusy={busy}
        />
      ) : null}
    </div>
  )
}
