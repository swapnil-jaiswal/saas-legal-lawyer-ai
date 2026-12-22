// The draft header part: one Dictate/Stop button, the target line, the minutes line and the fixed shortcut.
// It reads the provider's DictationBar state through useDictationBar() and calls its actions; it owns no recorder.
// Decisions 8, 9, 11 and 13 (docs: r21 briefs10/out/DDEC.md):
// - one Dictate button that becomes Stop while listening; mousedown prevents default so focus stays in the box;
// - "Dictate into <label>", "Click where you want the words to go." or "Show <label>" as a button;
// - the shortcut is fixed Ctrl+Shift+Y (Cmd+Shift+Y on a Mac) with aria-keyshortcuts, and Escape never acts;
// - nothing renders without a provider, when dictation is disabled or while idle.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FC } from 'react'
import { DictationMicButton } from './DictationMicButton'
import { DictationNoticeSheet } from './DictationNoticeSheet'
import { useFootMic, useTouchScreen } from './dictationScreen'
import { useT } from '../../i18n/language'
import {
  DICTATION_SHORTCUT,
  DICTATION_SHORTCUT_LABEL,
  useDictationBar,
} from './dictationBar'
import type { DictationBarPhase } from './dictationBar'
import { useDictationFirstUseNotice } from './dictationBarProvider'
import { typingInOtherField } from './dictationFields'
import './dictationBar.css'

export interface DictationToolbarProps {
  /** Tests only: accepted and ignored; the header button always renders when the bar has state. */
  force?: boolean
  /** True while the draft view is the one in front. The shortcut does nothing while another view is in front. */
  inFront?: boolean
  /** True while a draft switch's save is pending: the still-mounted draft is treated as in front by dictation. */
  switchSaving?: () => boolean
}

const isMac = (): boolean => {
  if (typeof navigator === 'undefined') return false
  const platform = navigator.platform ?? ''
  if (/Mac|iPhone|iPad|iPod/i.test(platform)) return true
  const agent = navigator.userAgent ?? ''
  return /Mac OS X|iPhone|iPad|iPod/i.test(agent) && !/Windows|Android|Linux/i.test(agent)
}

const NUDGE_MS = 4000

export const DictationToolbar: FC<DictationToolbarProps> = ({ inFront = true, switchSaving }) => {
  const bar = useDictationBar()
  const inFrontRef = useRef(inFront)
  inFrontRef.current = inFront
  const switchSavingRef = useRef(switchSaving)
  switchSavingRef.current = switchSaving
  const firstUse = useDictationFirstUseNotice()
  const t = useT()
  const noticeOpen = firstUse !== null && firstUse.open
  const noticeOpenRef = useRef(false)
  noticeOpenRef.current = noticeOpen
  const touch = useTouchScreen()
  // Below the laptop width the mic stands at the foot of the screen instead of the header button.
  const narrow = useFootMic()
  // A press with no box chosen, or from a field Dictate cannot write in, says so for a few seconds.
  const [nudge, setNudge] = useState<false | 'no_box' | 'not_a_box'>(false)
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current)
    },
    [],
  )
  const hasTarget = bar !== null && bar.target !== null
  useEffect(() => {
    if (hasTarget) setNudge(false)
  }, [hasTarget])
  const showNudge = useCallback((kind: 'no_box' | 'not_a_box'): void => {
    setNudge(kind)
    if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current)
    nudgeTimer.current = setTimeout(() => {
      setNudge(false)
    }, NUDGE_MS)
  }, [])
  const showNudgeRef = useRef(showNudge)
  showNudgeRef.current = showNudge
  const hasTargetRef = useRef(hasTarget)
  hasTargetRef.current = hasTarget
  const targetId = useId()

  // The document shortcut reads the newest phase and actions without re-binding on every render.
  const phaseRef = useRef<DictationBarPhase>('idle')
  const startRef = useRef<(() => void) | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  phaseRef.current = bar?.phase ?? 'idle'
  startRef.current = bar === null ? null : bar.start
  stopRef.current = bar === null ? null : bar.stop

  // R3 NEW-1 + OP M3: switched off with text or gaps held, the header keeps its target line and notice in review.
  const visible = bar !== null && (bar.enabled || bar.phase === 'review')
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const enabledRef = useRef(bar?.enabled ?? false)
  enabledRef.current = bar?.enabled ?? false

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!visibleRef.current) return
      // The shortcut is for the draft view only: it does nothing while another view is in front.
      if (!inFrontRef.current && !(switchSavingRef.current?.() ?? false)) return
      // Nothing starts or stops while dictation is switched off.
      if (!enabledRef.current) return
      // SB M4: the shortcut ignores the open first-use notice; only Continue there starts the microphone.
      if (noticeOpenRef.current) return
      if (event.defaultPrevented) return
      // Escape never stops or discards (decision 8); only the fixed shortcut acts.
      if (event.key.toLowerCase() !== DICTATION_SHORTCUT.key) return
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return
      event.preventDefault()
      const phase = phaseRef.current
      if (phase === 'listening' || phase === 'asking') stopRef.current?.()
      else if (phase === 'writing') return
      else {
        // The shortcut with no box chosen, or with the focus in a field Dictate cannot write in, says what to do as
        // the button does, never starting into an earlier box (deepseek L2).
        const otherField = typingInOtherField()
        if (!hasTargetRef.current || otherField) showNudgeRef.current(otherField ? 'not_a_box' : 'no_box')
        else startRef.current?.()
      }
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
  const nudgeText =
    nudge === 'not_a_box'
      ? t('dictation.mic.not_a_box')
      : nudge === 'no_box'
        ? t(touch ? 'dictation.mic.no_box_header_touch' : 'dictation.mic.no_box')
        : ''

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
            className="dictation-toolbar__button dictation-toolbar__button--dictate"
            aria-keyshortcuts={ariaShortcut}
            aria-pressed={isStop}
            disabled={writing}
            hidden={narrow}
            onMouseDown={(event) => {
              // Keeps focus and the caret in the advocate's box (decision 2).
              event.preventDefault()
            }}
            onClick={() => {
              if (isStop) {
                bar.stop()
                return
              }
              if (writing) return
              const otherField = typingInOtherField()
              if (bar.target === null || otherField) {
                showNudge(otherField ? 'not_a_box' : 'no_box')
                return
              }
              bar.start()
            }}
          >
            {isStop ? null : (
              <svg className="dictation-toolbar__mic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" />
              </svg>
            )}
            {isStop ? t('dictation.button.stop') : t('dictation.button.dictate')}
          </button>
        )}

        {target !== null && target.visible && dictateInto !== null ? (
          <span
            id={targetId}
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
          <span className={nudge === 'no_box' ? 'dictation-toolbar__target dictation-toolbar__target--nudge' : 'dictation-toolbar__target'}>
            {t(touch ? 'dictation.bar.choose_target_touch' : 'dictation.bar.choose_target')}
          </span>
        ) : null}
        {nudge === 'not_a_box' ? (
          <span className="dictation-toolbar__target dictation-toolbar__target--nudge" aria-hidden="true">
            {nudgeText}
          </span>
        ) : null}
        {/* Always there and empty until a nudge, so screen readers hear the words when they come. */}
        <span className="visually-hidden" role="status">
          {nudge !== false && !narrow ? nudgeText : ''}
        </span>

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

        {switchedOff || touch ? null : (
          <kbd className="dictation-toolbar__shortcut" aria-hidden="true">
            {shortcutLabel}
          </kbd>
        )}
      </div>

      <p className="dictation-toolbar__minutes">{minutesLine}</p>

      {narrow && !switchedOff ? (
        <DictationMicButton describedBy={target !== null && target.visible ? targetId : undefined} />
      ) : null}

      {/* H1: the first-use notice before the first start on a device, as a modal card over a dimmed page. */}
      {noticeOpen && firstUse !== null ? (
        <DictationNoticeSheet
          onContinue={() => {
            firstUse.accept()
          }}
          onNotNow={() => {
            firstUse.cancel()
          }}
        />
      ) : null}
    </div>
  )
}
