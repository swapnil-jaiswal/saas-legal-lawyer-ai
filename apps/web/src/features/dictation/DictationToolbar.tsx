// The draft header part: one Dictate/Stop button, the target line, the minutes line and the fixed shortcut.
// It reads the provider's DictationBar state through useDictationBar() and calls its actions; it owns no recorder.
// Decisions 8, 9, 11 and 13 (docs: r21 briefs10/out/DDEC.md):
// - one Dictate button that becomes Stop while listening; mousedown prevents default so focus stays in the box;
// - "Dictate into <label>", "Click where you want the words to go." or "Show <label>" as a button;
// - the shortcut is fixed Ctrl+Shift+Y (Cmd+Shift+Y on a Mac) with aria-keyshortcuts, and Escape never acts;
// - nothing renders while DICTATION_BAR_ON is false unless a test passes force.
import { useEffect, useId, useRef } from 'react'
import type { FC } from 'react'
import { useT } from '../../i18n/language'
import {
  DICTATION_BAR_ON,
  DICTATION_SHORTCUT,
  DICTATION_SHORTCUT_LABEL,
  useDictationBar,
} from './dictationBar'
import type { DictationBarPhase } from './dictationBar'
import { useDictationFirstUseNotice } from './dictationBarProvider'
import './dictationBar.css'

export interface DictationToolbarProps {
  /** Tests only: renders even while the build-time switch DICTATION_BAR_ON is false. */
  force?: boolean
}

const isMac = (): boolean => {
  if (typeof navigator === 'undefined') return false
  const platform = navigator.platform ?? ''
  if (/Mac|iPhone|iPad|iPod/i.test(platform)) return true
  const agent = navigator.userAgent ?? ''
  return /Mac OS X|iPhone|iPad|iPod/i.test(agent) && !/Windows|Android|Linux/i.test(agent)
}

export const DictationToolbar: FC<DictationToolbarProps> = ({ force = false }) => {
  const bar = useDictationBar()
  const firstUse = useDictationFirstUseNotice()
  const t = useT()
  const noticeOpen = firstUse !== null && firstUse.open
  const noticeTitleId = useId()
  const noticeTitleRef = useRef<HTMLParagraphElement | null>(null)
  // The notice takes the focus to its heading, as the per-box DictateButton notice does.
  useEffect(() => {
    if (noticeOpen) noticeTitleRef.current?.focus()
  }, [noticeOpen])

  // The document shortcut reads the newest phase and actions without re-binding on every render.
  const phaseRef = useRef<DictationBarPhase>('idle')
  const startRef = useRef<(() => void) | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  phaseRef.current = bar?.phase ?? 'idle'
  startRef.current = bar === null ? null : bar.start
  stopRef.current = bar === null ? null : bar.stop

  // R3 NEW-1 + OP M3: switched off with text or gaps held, the header keeps its target line and notice in review.
  const visible =
    bar !== null && (bar.enabled || bar.phase === 'review') && (DICTATION_BAR_ON || force)
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const enabledRef = useRef(bar?.enabled ?? false)
  enabledRef.current = bar?.enabled ?? false

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!visibleRef.current) return
      // Nothing starts or stops while dictation is switched off.
      if (!enabledRef.current) return
      if (event.defaultPrevented) return
      // Escape never stops or discards (decision 8); only the fixed shortcut acts.
      if (event.key.toLowerCase() !== DICTATION_SHORTCUT.key) return
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return
      event.preventDefault()
      const phase = phaseRef.current
      if (phase === 'listening' || phase === 'asking') stopRef.current?.()
      else if (phase !== 'writing') startRef.current?.()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (bar === null || !visible) return null

  const mac = isMac()
  const shortcutLabel = mac ? DICTATION_SHORTCUT_LABEL.mac : DICTATION_SHORTCUT_LABEL.other
  const ariaShortcut = mac ? 'Meta+Shift+Y' : 'Control+Shift+Y'

  const isStop = bar.phase === 'listening' || bar.phase === 'asking'
  const writing = bar.phase === 'writing'
  // Switched off: Dictate and the shortcut are hidden and the notice says why (R3 NEW-1, OP M3).
  const switchedOff = !bar.enabled

  const secondsLeftToday = Math.max(0, Math.floor(bar.secondsLeftToday))
  const minutesLeft = Math.floor(secondsLeftToday / 60)
  const minutesLine =
    secondsLeftToday < 60
      ? t('dictation.less_than_a_minute')
      : t(minutesLeft === 1 ? 'dictation.minutes_left_one' : 'dictation.minutes_left', { minutes: minutesLeft })

  const target = bar.target
  // DS L5: an empty target label falls back to "this box".
  const targetLabel = target === null ? null : target.label === '' ? t('dictation.bar.this_box') : target.label
  const dictateInto = targetLabel === null ? null : t('dictation.bar.dictate_into', { label: targetLabel })
  const showTarget = targetLabel === null ? null : t('dictation.bar.show_target', { label: targetLabel })

  return (
    <div className="dictation-toolbar" role="group" aria-label={t('dictation.button.dictate')}>
      <div className="dictation-toolbar__row">
        {switchedOff ? (
          <span className="dictation-toolbar__off" role="status">
            {t('dictation.bar.switched_off')}
          </span>
        ) : (
          <button
            type="button"
            className="dictation-toolbar__button"
            aria-keyshortcuts={ariaShortcut}
            aria-pressed={isStop}
            disabled={writing}
            onMouseDown={(event) => {
              // Keeps focus and the caret in the advocate's box (decision 2).
              event.preventDefault()
            }}
            onClick={() => {
              if (isStop) bar.stop()
              else if (!writing) bar.start()
            }}
          >
            {isStop ? t('dictation.button.stop') : t('dictation.button.dictate')}
          </button>
        )}

        {target !== null && target.visible && dictateInto !== null ? (
          <span
            className="dictation-toolbar__target"
            title={dictateInto}
            aria-label={dictateInto}
          >
            {dictateInto}
          </span>
        ) : null}

        {target !== null && !target.visible && showTarget !== null ? (
          <button
            type="button"
            className="dictation-toolbar__show"
            title={showTarget}
            aria-label={showTarget}
            onClick={() => {
              bar.showTarget()
            }}
          >
            <span className="dictation-toolbar__target-text" aria-hidden="true">
              {showTarget}
            </span>
          </button>
        ) : null}

        {target === null ? (
          <span className="dictation-toolbar__target">{t('dictation.bar.choose_target')}</span>
        ) : null}

        {bar.canUndo ? (
          <button
            type="button"
            className="dictation-toolbar__button"
            onMouseDown={(event) => {
              // Keeps focus and the caret in the advocate's box (decision 2).
              event.preventDefault()
            }}
            onClick={() => {
              bar.undo()
            }}
          >
            {t('dictation.bar.undo_insert')}
          </button>
        ) : null}

        {switchedOff ? null : (
          <kbd className="dictation-toolbar__shortcut" aria-hidden="true">
            {shortcutLabel}
          </kbd>
        )}
      </div>

      <p className="dictation-toolbar__minutes">{minutesLine}</p>

      {/* H1: the same first-use notice the per-box DictateButton shows, before the first start on a device. */}
      {noticeOpen && firstUse !== null ? (
        <div className="dictate__notice" role="group" aria-labelledby={noticeTitleId}>
          <p id={noticeTitleId} ref={noticeTitleRef} tabIndex={-1} className="dictate__notice-title">
            {t('dictation.notice.title')}
          </p>
          <p className="dictate__note">{t('dictation.notice.text')}</p>
          <div className="dictate__notice-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                firstUse.accept()
              }}
            >
              {t('dictation.notice.continue')}
            </button>
            <button
              type="button"
              onClick={() => {
                firstUse.cancel()
              }}
            >
              {t('dictation.notice.cancel')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
