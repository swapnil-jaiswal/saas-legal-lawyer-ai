// The mic at the foot of a phone or tablet screen (owner, 19 Dec 2026: the Dictate button in the draft header scrolled
// out of reach, and so did Stop). Below the laptop width it replaces the header's Dictate button: a round mic in the
// middle, just above the bottom navigation, or just above the keyboard when the keyboard is open. One tap starts;
// while the listening bar shows, the mic hides and the bar's own Stop stands in the same place. A tap with no box
// chosen says so instead of doing nothing. It is drawn into <body>, so a modal that makes the page inert hides it.
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../i18n/language'
import { useDictationBar } from './dictationBar'
import { useTouchScreen } from './dictationScreen'

const NUDGE_MS = 4000
// A visual viewport this much shorter than the window means the on-screen keyboard is open.
const KEYBOARD_MIN_PX = 80

/** How far above the window's foot the mic stands: over the keyboard, else over a bottom navigation, else 0. */
const readFootOffset = (): number => {
  if (typeof window === 'undefined') return 0
  const viewport = window.visualViewport
  if (viewport !== undefined && viewport !== null) {
    const keyboard = window.innerHeight - viewport.height - viewport.offsetTop
    if (keyboard > KEYBOARD_MIN_PX) return Math.round(keyboard)
  }
  const nav = document.querySelector('.app-layout__nav')
  if (nav === null) return 0
  const rect = nav.getBoundingClientRect()
  // Only a navigation stuck to the foot of the window counts; on a tablet it stands at the top.
  if (rect.height > 0 && rect.top > window.innerHeight / 2 && rect.top < window.innerHeight) {
    return Math.round(window.innerHeight - rect.top)
  }
  return 0
}

export const DictationMicButton: FC = () => {
  const bar = useDictationBar()
  const t = useT()
  const touch = useTouchScreen()
  const [foot, setFoot] = useState(readFootOffset)
  const [nudge, setNudge] = useState(false)
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const update = (): void => {
      setFoot(readFootOffset())
    }
    update()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
    }
  }, [])

  // The page keeps room at its foot so the mic never sits over the last lines.
  useEffect(() => {
    document.body.dataset.dictationMic = 'on'
    return () => {
      delete document.body.dataset.dictationMic
    }
  }, [])

  useEffect(
    () => () => {
      if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current)
    },
    [],
  )

  // A box chosen after a nudge takes the nudge away.
  const hasTarget = bar !== null && bar.target !== null
  useEffect(() => {
    if (hasTarget) setNudge(false)
  }, [hasTarget])

  if (bar === null || typeof document === 'undefined') return null

  const writing = bar.phase === 'writing'
  const style = {
    bottom: foot > 0 ? `${foot + 12}px` : 'calc(12px + env(safe-area-inset-bottom, 0px))',
  } as CSSProperties

  const mic = (
    <div className="dictation-mic" style={style}>
      {nudge ? (
        <p className="dictation-mic__nudge" role="status">
          {t(touch ? 'dictation.mic.no_box_touch' : 'dictation.mic.no_box')}
        </p>
      ) : null}
      <button
        type="button"
        className="dictation-mic__button"
        disabled={writing}
        onMouseDown={(event) => {
          // Keeps focus, the caret and the keyboard in the advocate's box.
          event.preventDefault()
        }}
        onClick={() => {
          if (bar.target === null) {
            setNudge(true)
            if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current)
            nudgeTimer.current = setTimeout(() => {
              setNudge(false)
            }, NUDGE_MS)
            return
          }
          bar.start()
        }}
      >
        <svg className="dictation-mic__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" />
        </svg>
        <span className="dictation-mic__label">{t('dictation.button.dictate')}</span>
      </button>
    </div>
  )

  return createPortal(mic, document.body)
}
