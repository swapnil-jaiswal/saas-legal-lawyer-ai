// The review bar at the bottom of the draft: sound bars, Listening and its frozen timer, the language select,
// one editable textarea with the fading tint of the newest range, gaps, Insert into <label> and Discard.
// Decisions 6, 9, 10, 11 and 13 (docs: r21 briefs10/out/DDEC.md):
// - shown only in listening, writing, review, paused and error; fixed at the bottom of the draft;
// - the timer is hidden from screen readers; a polite live region announces only Listening, Writing, failures
//   and "Ready to review";
// - while an IME composition runs, arriving props never overwrite the textarea; the composition holds until
//   compositionend, then the text that arrived during it follows the composed text (DS H1 + OP M1);
// - the newest range is tinted in a hidden mirror with CSS only, fading unless reduced motion is asked;
// - the advocate's caret and scroll are never moved; "Jump to latest" is offered instead;
// - Retry says it counts again; Retry and Type instead are disabled while listening or writing;
// - on a phone the bar replaces the bottom nav (body[data-dictation-bar="open"]) and is positioned from
//   window.visualViewport so it sits above the keyboard;
// - nothing renders without a provider, when dictation is disabled, or while idle and asking.
// - Undo insert lives in the header, not in the bar (DS L8).
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ChangeEvent, CompositionEvent, FC, UIEvent } from 'react'
import { useT } from '../../i18n/language'
import {
  useDictationBar,
} from './dictationBar'
import type { DictationBarLanguage, DictationBarPhase } from './dictationBar'
import { useDictationComposition } from './dictationComposition'
import { FOOT_BARS, readFootOffset, useFootMic } from './dictationScreen'
import type { FootOffset } from './dictationScreen'
import './dictationBar.css'

export interface DictationReviewBarProps {
  /** Tests only: accepted and ignored; the bar always renders when it has state to show. */
  force?: boolean
}

const SHOWN_PHASES: ReadonlySet<DictationBarPhase> = new Set<DictationBarPhase>([
  'listening',
  'writing',
  'review',
  'paused',
  'error',
])

const LANGUAGES: readonly { value: DictationBarLanguage; key: string }[] = [
  { value: 'en', key: 'en' },
  { value: 'hi', key: 'hi' },
  { value: 'mixed', key: 'mix' },
]

// Bar heights as a share of the strip at full level; at level 0 every bar is down (height 0%).
const BAR_ROWS = [0.4, 0.7, 1, 0.8, 0.5] as const

// On a phone the bar's Insert hands the foot to "Undo" for a few seconds (design item 10).
const UNDO_FOOT_MS = 5000

const formatClock = (totalMs: number): string => {
  const safe = Math.max(0, Math.floor(totalMs / 1000))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

const clampLevel = (level: number): number => {
  if (!Number.isFinite(level)) return 0
  return Math.min(1, Math.max(0, level))
}

export const DictationReviewBar: FC<DictationReviewBarProps> = () => {
  const bar = useDictationBar()
  const composition = useDictationComposition()
  const t = useT()

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const compositionStartTextRef = useRef('')
  const compositionOpenRef = useRef(false)
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState('')
  const [away, setAway] = useState(false)
  const awayRef = useRef(away)
  awayRef.current = away
  const [bottom, setBottom] = useState(0)
  const bottomRef = useRef(0)
  const footRef = useRef<FootOffset>({ px: 0, keyboard: false })
  const narrow = useFootMic()
  // Once the words' box has shown in a listening run it stays until the run ends, so clearing it never hides it
  // under the advocate's caret (PH H1 / M1).
  const editorShownRef = useRef(false)
  const stopRef = useRef<HTMLButtonElement | null>(null)
  const [undoAtFoot, setUndoAtFoot] = useState(false)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const phase: DictationBarPhase = bar?.phase ?? 'idle'
  const listening = phase === 'listening'
  // R3 NEW-1 + OP M3: switched off with text or gaps held, the bar stays in review so Insert or Discard can clear it.
  const shown = bar !== null && (bar.enabled || phase === 'review')
  const visible = shown && SHOWN_PHASES.has(phase)
  const errorMessage =
    bar === null
      ? null
      : bar.errorText !== null && bar.errorText !== ''
        ? bar.errorText
        : phase === 'paused'
          ? t('dictation.error.paused')
          : phase === 'error'
            ? t('dictation.error.unavailable')
            : null
  // Screen readers hear Listening, Writing, failures and Ready to review; never timer ticks.
  let announcement = ''
  if (bar !== null) {
    if (errorMessage !== null) announcement = errorMessage
    else if (phase === 'listening' && bar.micStarting === true) announcement = t('dictation.bar.mic_starting')
    else if (phase === 'listening') announcement = t('dictation.bar.listening')
    else if (phase === 'writing') announcement = t('dictation.bar.writing')
    else if (phase === 'review') announcement = t('dictation.bar.ready_review')
  }
  // The polite live region is mounted empty first; the message is written into that same node afterwards, so a
  // screen reader announces the first line as a change.
  const [announced, setAnnounced] = useState('')
  useEffect(() => {
    if (announced !== announcement) setAnnounced(announcement)
  }, [announced, announcement])

  const text = bar?.text ?? ''
  const newest = bar?.newest ?? null

  // OP M6 + DS L6: on a phone the bar replaces the bottom nav while it shows.
  useEffect(() => {
    if (!visible) return undefined
    document.body.dataset.dictationBar = 'open'
    return () => {
      delete document.body.dataset.dictationBar
    }
  }, [visible])

  const newestKey = newest === null ? '' : `${newest.start}:${newest.end}`

  // Stand above whatever holds the window's foot: a step footer stuck there, as the foot mic does, or the keyboard,
  // whichever needs the more room. The bar replaces the phone's bottom nav, so it counts only foot bars visible now
  // (no kept nav height) and sits flush at the foot over the keyboard gap alone. Re-measured on the mic's triggers.
  useEffect(() => {
    const measure = (): void => {
      const foot = readFootOffset(footRef.current, { keepHiddenNav: false })
      footRef.current = foot
      let keyboardGap = 0
      const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
      if (viewport !== undefined && viewport !== null) {
        keyboardGap = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
      }
      const next = Math.max(foot.px, keyboardGap)
      if (next !== bottomRef.current) {
        bottomRef.current = next
        setBottom(next)
      }
    }
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
    const update = (): void => {
      measure()
    }
    measure()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    const bodyWatch = typeof MutationObserver === 'function' ? new MutationObserver(update) : null
    bodyWatch?.observe(document.body, { attributes: true, attributeFilter: ['data-dictation-bar'] })
    const footWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    for (const footBar of Array.from(document.querySelectorAll(FOOT_BARS))) footWatch?.observe(footBar)
    // A step footer comes and goes with each step, and starts sticking when the page grows without a scroll.
    footWatch?.observe(document.querySelector('.app-layout__main') ?? document.body)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
      bodyWatch?.disconnect()
      footWatch?.disconnect()
    }
  }, [])

  // Focus follows the swap of controls on a narrow screen: from the mic to Stop when listening starts, and from Stop
  // to the words' box when it ends, so a screen reader or keyboard user does not land on <body> (PH M2).
  const stopHadFocusRef = useRef(false)
  // The bar's own Dictate (review, error, paused) unmounts when listening starts; a keyboard or screen-reader press
  // on it hands the focus to Stop, as the mic does (PI M-a).
  const dictateHadFocusRef = useRef(false)
  useEffect(() => {
    if (!visible) {
      // Stop cancelled a pending microphone request and the bar has gone: the foot mic (or the header Dictate)
      // takes the focus back instead of leaving it on <body>.
      if (!stopHadFocusRef.current) return
      stopHadFocusRef.current = false
      if (!narrow) return
      const mic = document.querySelector<HTMLElement>('.dictation-mic__button:not([disabled])')
      const header = document.querySelector<HTMLElement>(
        '.dictation-toolbar__button--dictate:not([disabled]):not([hidden])',
      )
      ;(mic ?? header)?.focus()
      return
    }
    if (!narrow) return
    if (listening) {
      const active = document.activeElement
      const fromMic = active instanceof HTMLElement && active.classList.contains('dictation-mic__button')
      if (fromMic || dictateHadFocusRef.current) stopRef.current?.focus()
      dictateHadFocusRef.current = false
      return
    }
    if (stopHadFocusRef.current) {
      stopHadFocusRef.current = false
      textareaRef.current?.focus()
    }
  }, [visible, narrow, listening])

  // Arriving phrases scroll to the bottom only while the advocate is still at the end. Never move their caret.
  useEffect(() => {
    if (!visible || newestKey === '' || composing || awayRef.current) return
    const box = textareaRef.current
    if (box === null) return
    box.scrollTop = box.scrollHeight
  }, [visible, newestKey, composing])

  // The bar closed (no longer visible, or unmounted) while a composition was open: release any piece the provider
  // held for it and drop the bar's own draft, so a textarea removed mid-composition (Insert while composing) never
  // leaves composing set into the next session (Opus H1, H2 and the LOW on the stale draft).
  useEffect(() => {
    if (!visible) return undefined
    return () => {
      if (!compositionOpenRef.current) return
      compositionOpenRef.current = false
      setComposing(false)
      composition?.end()
    }
  }, [visible, composition])

  // The foot "Undo" goes away with the bar.
  useEffect(
    () => () => {
      if (undoTimer.current !== null) clearTimeout(undoTimer.current)
    },
    [],
  )

  if (bar === null) return null

  // One empty polite live region stays mounted while the bar is idle or shown; the first message is written into
  // that same node after it mounts.
  const status = (
    <p className="dictation-bar__sr" role="status" aria-live="polite" aria-atomic="true">
      {announced}
    </p>
  )

  const clock = formatClock(bar.elapsedMs)
  const level = clampLevel(bar.level)

  const shownText = composing ? draft : text
  // While listening, no empty box: the words' box appears with the first words (owner, 19 Dec 2026).
  if (!listening) editorShownRef.current = false
  else if (shownText !== '' || composing) editorShownRef.current = true
  const showEditor = !listening || editorShownRef.current
  // A recording that heard nothing keeps the bar up for its error line only: no empty words' box to check.
  const nothingHeard =
    phase === 'error' && bar.errorText === t('dictation.error.no_speech') && text === '' && bar.gaps.length === 0
  // Below the laptop width the header's Stop and Dictate are hidden: Stop stands here while listening, where the
  // mic was, and Dictate stands beside Insert and Discard once the words are back, to say more (PH H2).
  const stopHere = narrow && listening
  const dictateHere = narrow && bar.enabled && (phase === 'review' || phase === 'error' || phase === 'paused')

  const atScrollEnd = (box: HTMLTextAreaElement): boolean =>
    box.scrollHeight - box.scrollTop - box.clientHeight <= 4

  const caretAtEnd = (box: HTMLTextAreaElement): boolean =>
    box.selectionStart >= box.value.length && box.selectionEnd >= box.value.length

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>): void => {
    setAway(!atScrollEnd(event.currentTarget))
  }

  const handleCaretMove = (event: UIEvent<HTMLTextAreaElement>): void => {
    const box = event.currentTarget
    setAway(!(atScrollEnd(box) && caretAtEnd(box)))
  }

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    const box = event.currentTarget
    const next = box.value
    // OP M1: selectionEnd is the end of the edit (undo, redo and drop leave the inserted text selected).
    if (composing) setDraft(next)
    else bar.setText(next, box.selectionEnd)
  }

  const handleCompositionStart = (event: CompositionEvent<HTMLTextAreaElement>): void => {
    // Hold the current value locally; arriving props must not overwrite the composition.
    // Remember the provider text so the phrase that arrives during the composition can be kept.
    // OP M3 (option B): the provider holds arriving pieces until the composition ends.
    setComposing(true)
    compositionOpenRef.current = true
    composition?.begin()
    compositionStartTextRef.current = text
    setDraft(event.currentTarget.value)
  }

  const handleCompositionEnd = (event: CompositionEvent<HTMLTextAreaElement>): void => {
    const box = event.currentTarget
    const next = box.value
    const startText = compositionStartTextRef.current
    // DS H1 + OP M1: keep the text that arrived during the composition after the composed text.
    const arrived = text.startsWith(startText) ? text.slice(startText.length) : ''
    setComposing(false)
    compositionOpenRef.current = false
    setDraft(next + arrived)
    // OP M2: the composition is an edit that ends at the textarea's caret, so a piece placed at that spot stays
    // after the composed word. OP M3: the provider held any piece that arrived during the composition; end lets
    // it place now, after this text and its caret have been applied.
    bar.setText(next + arrived, box.selectionEnd)
    composition?.end()
  }

  const jumpToLatest = (): void => {
    const box = textareaRef.current
    if (box === null) return
    box.scrollTop = box.scrollHeight
    box.setSelectionRange(box.value.length, box.value.length)
    box.focus()
    setAway(false)
  }

  const focusTextarea = (): void => {
    const box = textareaRef.current
    if (box === null) return
    box.focus()
  }

  const rawTargetLabel = bar.target === null ? null : bar.target.label
  const targetLabel =
    rawTargetLabel === null
      ? null
      : rawTargetLabel === ''
        ? t('dictation.bar.this_box')
        : rawTargetLabel
  const insertLabel =
    targetLabel === null
      ? t('dictation.preview.insert')
      : t('dictation.bar.insert_into', { label: targetLabel })

  const hideUndoFoot = (): void => {
    if (undoTimer.current !== null) {
      clearTimeout(undoTimer.current)
      undoTimer.current = null
    }
    setUndoAtFoot(false)
  }
  // After Insert on a phone, "Undo" stands at the foot for a few seconds and uses the provider's one undo record.
  const showUndoFoot = (): void => {
    if (!narrow) return
    setUndoAtFoot(true)
    if (undoTimer.current !== null) clearTimeout(undoTimer.current)
    undoTimer.current = setTimeout(() => {
      undoTimer.current = null
      setUndoAtFoot(false)
    }, UNDO_FOOT_MS)
  }
  const undoFoot =
    narrow && undoAtFoot && bar.canUndo ? (
      <button
        type="button"
        className="dictation-undo"
        onClick={() => {
          hideUndoFoot()
          bar.undo()
        }}
      >
        {t('dictation.bar.undo')}
      </button>
    ) : null

  if (!shown) return undoFoot

  const style = { '--dictation-bar-bottom': `${bottom}px` } as CSSProperties

  return (
    <>
      {status}
      {visible ? (
        <div className="dictation-bar" style={style} role="region" aria-label={t('dictation.button.dictate')}>
          <div className="dictation-bar__status">
        {listening ? (
          <span className="dictation-bar__bars" aria-hidden="true" data-level={String(level)}>
            {BAR_ROWS.map((row, index) => (
              <span
                key={index}
                className="dictation-bar__bar"
                style={{ height: `${Math.round(level * row * 100)}%` }}
              />
            ))}
          </span>
        ) : null}
        {listening && bar.micStarting === true ? (
          <span className="dictation-bar__listening">{t('dictation.bar.mic_starting')}</span>
        ) : null}
        {listening && bar.micStarting !== true ? (
          <span className="dictation-bar__listening">{t('dictation.bar.listening')}…</span>
        ) : null}
        {listening && bar.micStarting === true ? null : (
          <span className="dictation-bar__timer" aria-hidden="true">
            {clock}
          </span>
        )}
        <select
          className="dictation-bar__language"
          aria-label={t('dictation.language.label')}
          value={bar.language}
          disabled={listening}
          onChange={(event) => {
            bar.setLanguage(event.currentTarget.value as DictationBarLanguage)
          }}
        >
          {LANGUAGES.map((language) => (
            <option key={language.value} value={language.value}>
              {t(`dictation.language.${language.key}`)}
            </option>
          ))}
        </select>
      </div>

      {errorMessage !== null ? <p className="dictation-bar__error">{errorMessage}</p> : null}

      {phase === 'writing' ? <p className="dictation-bar__writing">{t('dictation.bar.writing')}</p> : null}

      {narrow && targetLabel !== null ? (
        <p className="dictation-bar__into">{t('dictation.bar.into', { label: targetLabel })}</p>
      ) : null}

      {nothingHeard ? null : (
        <div className="dictation-bar__editor" hidden={!showEditor}>
          {newest !== null ? (
            <div className="dictation-bar__mirror" aria-hidden="true">
              {text.slice(0, Math.max(0, newest.start))}
              <mark key={newestKey} className="dictation-bar__newest">
                {text.slice(newest.start, newest.end)}
              </mark>
              {text.slice(newest.end)}
            </div>
          ) : null}
          <textarea
            ref={textareaRef}
            className="dictation-bar__text"
            aria-label={t('dictation.bar.text_label')}
            rows={3}
            value={shownText}
            onChange={handleChange}
            onScroll={handleScroll}
            onSelect={handleCaretMove}
            onKeyUp={handleCaretMove}
            onClick={handleCaretMove}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
        </div>
      )}

      {bar.gaps.length > 0 ? (
        <ul className="dictation-bar__gaps">
          {bar.gaps.map((gap) => (
            <li key={gap.id} className="dictation-bar__gap">
              <span className="dictation-bar__gap-text">
                {t('dictation.bar.gap_missing', {
                  start: formatClock(gap.startMs),
                  end: formatClock(gap.endMs),
                })}
              </span>
              {gap.retryable && bar.enabled ? (
                <button
                  type="button"
                  className="dictation-bar__btn"
                  disabled={listening || phase === 'writing'}
                  onClick={() => {
                    bar.retry(gap.id)
                  }}
                >
                  {t('dictation.bar.retry_gap')}
                </button>
              ) : null}
              <button
                type="button"
                className="dictation-bar__btn"
                disabled={listening || phase === 'writing'}
                onClick={() => {
                  // Type instead drops this gap so Insert can open, then puts the caret in the box.
                  bar.dropGap(gap.id)
                  focusTextarea()
                }}
              >
                {t('dictation.bar.type_instead')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {away ? (
        <button type="button" className="dictation-bar__jump" onClick={jumpToLatest}>
          {t('dictation.bar.jump_latest')}
        </button>
      ) : null}

      {stopHere ? (
        <div className="dictation-bar__actions dictation-bar__actions--stop">
          <button
            ref={stopRef}
            type="button"
            className="dictation-bar__stop"
            onMouseDown={(event) => {
              event.preventDefault()
            }}
            onClick={() => {
              stopHadFocusRef.current = document.activeElement === stopRef.current
              bar.stop()
            }}
          >
            <span className="dictation-bar__stop-square" aria-hidden="true" />
            {t('dictation.button.stop')}
          </button>
        </div>
      ) : narrow ? (
        <div className="dictation-bar__actions dictation-bar__actions--phone">
          <button
            type="button"
            className="dictation-bar__btn"
            disabled={listening}
            onClick={() => {
              bar.discard()
            }}
          >
            {t('dictation.preview.discard')}
          </button>
          {dictateHere ? (
            <button
              type="button"
              className="dictation-bar__btn dictation-bar__dictate"
              disabled={bar.target === null}
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={(event) => {
                dictateHadFocusRef.current = document.activeElement === event.currentTarget
                bar.start()
              }}
            >
              <svg className="dictation-toolbar__mic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" />
              </svg>
              {t('dictation.bar.dictate_more')}
            </button>
          ) : null}
          <button
            type="button"
            className="dictation-bar__btn dictation-bar__btn--primary"
            aria-label={insertLabel}
            disabled={!bar.canInsert}
            onClick={() => {
              bar.insert()
              showUndoFoot()
            }}
          >
            {t('dictation.preview.insert')}
          </button>
        </div>
      ) : (
        <div className="dictation-bar__actions">
          <button
            type="button"
            className="dictation-bar__btn dictation-bar__btn--primary"
            disabled={!bar.canInsert}
            onClick={() => {
              bar.insert()
            }}
          >
            {insertLabel}
          </button>
          <button
            type="button"
            className="dictation-bar__btn"
            disabled={listening}
            onClick={() => {
              bar.discard()
            }}
          >
            {t('dictation.preview.discard')}
          </button>
          {dictateHere ? (
            <button
              type="button"
              className="dictation-bar__btn dictation-bar__dictate"
              disabled={bar.target === null}
              onMouseDown={(event) => {
                event.preventDefault()
              }}
              onClick={(event) => {
                dictateHadFocusRef.current = document.activeElement === event.currentTarget
                bar.start()
              }}
            >
              <svg className="dictation-toolbar__mic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" />
              </svg>
              {t('dictation.button.dictate')}
            </button>
          ) : null}
        </div>
      )}
        </div>
      ) : null}
      {undoFoot}
    </>
  )
}
