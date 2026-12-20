// The mic at the foot of a phone or tablet screen (owner, 19 Dec 2026: the Dictate button in the draft header scrolled
// out of reach, and so did Stop). Below the laptop width it replaces the header's Dictate button: a round mic in the
// middle, just above the bottom navigation, or a smaller one at the side just above the keyboard when the keyboard
// is open. One tap starts; while the listening bar shows, the mic hides and the bar offers Stop (and, after it,
// Dictate again) in the same place. A tap with no box chosen says so instead of doing nothing. It is drawn into
// <body>, so a modal that makes the page inert hides it.
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../i18n/language'
import { useDictationBar } from './dictationBar'
import { typingInOtherField } from './dictationFields'
import { FOOT_BARS, readFootOffset, usePhoneFrame, useTouchScreen } from './dictationScreen'
import type { FootOffset } from './dictationScreen'

const NUDGE_MS = 4000
/** How long Undo stands beside the mic after an Insert. */
const UNDO_MS = 5000

/**
 * App.tsx marks the body "on" while the draft page is in front and "off" while it is folded behind Due, Backup or
 * Settings; the foot mic belongs to the draft only. No mark at all (a page that does not set it) keeps the mic.
 */
const readDraftFront = (): boolean =>
  typeof document !== 'undefined' && document.body.dataset.draftFront !== 'off'

export interface DictationMicButtonProps {
  /** The id of the header line that names the box ("Dictate into …"), read as the mic's description. */
  describedBy?: string
}

export const DictationMicButton: FC<DictationMicButtonProps> = ({ describedBy }) => {
  const bar = useDictationBar()
  const t = useT()
  const touch = useTouchScreen()
  // A phone: the mic sits in the centre cell of the foot bar (DM-1), raised 12 px above its top edge.
  const phone = usePhoneFrame()
  const [foot, setFoot] = useState<FootOffset>(() => readFootOffset())
  const footRef = useRef(foot)
  footRef.current = foot
  // The foot-bar cell: a phone with the bar at its foot and the keyboard closed. CSS places the circle in the cell
  // (12 px above the bar's top edge); every other screen keeps the floating mic as before.
  const cell = phone && !foot.keyboard && foot.px > 0
  // The nav's reserved centre cell for the mic (AppLayout reserves it while the body carries data-dictate-cell).
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [nudge, setNudge] = useState<false | 'no_box' | 'not_a_box'>(false)
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The draft is in front (App.tsx sets document.body.dataset.draftFront): never draw the mic on Due, Backup or
  // Settings while a folded draft is still mounted.
  const [draftFront, setDraftFront] = useState<boolean>(() => readDraftFront())

  useEffect(() => {
    let frame = 0
    const measure = (): void => {
      frame = 0
      const next = readFootOffset(footRef.current)
      if (next.px !== footRef.current.px || next.keyboard !== footRef.current.keyboard) setFoot(next)
    }
    // Scrolling fires often; measure once per frame.
    const update = (): void => {
      if (frame !== 0) return
      frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0
      if (frame === 0) measure()
    }
    measure()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    // The bar opening or closing changes nothing the events above see; nor does the navigation growing.
    const bodyWatch =
      typeof MutationObserver === 'function' ? new MutationObserver(update) : null
    bodyWatch?.observe(document.body, { attributes: true, attributeFilter: ['data-dictation-bar'] })
    const navWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    for (const footBar of Array.from(document.querySelectorAll(FOOT_BARS))) navWatch?.observe(footBar)
    // A step footer comes and goes with each step, and starts sticking when the page grows without a scroll; the
    // page's main column changes size in every such case, and measure() looks for the footers afresh (TN N1).
    navWatch?.observe(document.querySelector('.app-layout__main') ?? document.body)
    return () => {
      if (frame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
      bodyWatch?.disconnect()
      navWatch?.disconnect()
    }
  }, [])

  useEffect(() => {
    let on = readDraftFront()
    setDraftFront(on)
    const watch =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => {
            const next = readDraftFront()
            if (next !== on) {
              on = next
              setDraftFront(next)
            }
          })
        : null
    watch?.observe(document.body, { attributes: true, attributeFilter: ['data-draft-front'] })
    return () => {
      watch?.disconnect()
    }
  }, [])

  // The page keeps room at its foot so the mic never sits over the last lines; only while the mic is drawn.
  useEffect(() => {
    if (!draftFront) return undefined
    document.body.dataset.dictationMic = 'on'
    return () => {
      delete document.body.dataset.dictationMic
    }
  }, [draftFront])

  // DM-2: only when the mic is actually in the phone cell does the layout reserve the fifth cell and the page keep
  // the smaller cell clearance (layout.css). Keyboard open, a short landscape window or a screen under 300 px keep
  // the floating mic and the base clearance.
  const drawn = bar !== null && draftFront
  useEffect(() => {
    if (!drawn || !cell) return undefined
    document.body.dataset.dictateCell = 'on'
    return () => {
      delete document.body.dataset.dictateCell
    }
  }, [drawn, cell])

  // DM-2: portal the mic into the nav's slot (between Drafts and Backup) so focus order and the navigation landmark
  // match the screen. The slot comes and goes with the body mark; watch for it and re-target the portal.
  useEffect(() => {
    if (!cell) {
      setSlot(null)
      return undefined
    }
    const find = (): HTMLElement | null =>
      document.querySelector<HTMLElement>('.app-layout__nav > [data-dictate-cell="true"]')
    const sync = (): void => {
      const next = find()
      setSlot((prev) => (prev === next ? prev : next))
    }
    sync()
    if (typeof MutationObserver !== 'function') return undefined
    const watch = new MutationObserver(sync)
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-dictate-cell'] })
    return () => watch.disconnect()
  }, [cell])

  useEffect(
    () => () => {
      if (nudgeTimer.current !== null) clearTimeout(nudgeTimer.current)
    },
    [],
  )

  // After an Insert, Undo stands beside the mic for a few seconds: it moves with the mic over the navigation or the
  // keyboard, hides with it while the bar is up or the draft is folded, and uses the provider's one undo record.
  const canUndo = bar !== null && bar.canUndo
  // A second Insert in a row keeps canUndo true, so the window also restarts on each new record (AJ M1).
  const undoSerial = bar === null ? 0 : (bar.undoSerial ?? 0)
  // No Undo beside the mic when the record's box is no longer on the page (its element is not connected).
  const undoOnPage = bar === null || bar.undoBoxConnected !== false
  const undoOffered = canUndo && undoOnPage
  const [undoShown, setUndoShown] = useState(false)
  const micRef = useRef<HTMLButtonElement | null>(null)
  const undoRef = useRef<HTMLButtonElement | null>(null)
  /** True while the foot Undo holds keyboard focus, so removing it hands focus to the mic, never to <body>. */
  const undoHadFocusRef = useRef(false)
  useEffect(() => {
    if (!undoOffered) {
      setUndoShown(false)
      return undefined
    }
    setUndoShown(true)
    const id = setTimeout(() => {
      setUndoShown(false)
    }, UNDO_MS)
    return () => {
      clearTimeout(id)
    }
  }, [undoOffered, undoSerial])
  const showUndo = undoShown && undoOffered
  useEffect(() => {
    if (showUndo || !undoHadFocusRef.current) return
    undoHadFocusRef.current = false
    micRef.current?.focus()
  }, [showUndo])

  // A box chosen after a nudge takes the nudge away.
  const hasTarget = bar !== null && bar.target !== null
  useEffect(() => {
    if (hasTarget) setNudge(false)
  }, [hasTarget])

  if (bar === null || typeof document === 'undefined' || !draftFront) return null

  const writing = bar.phase === 'writing'
  const style = cell
    ? ({ bottom: `${foot.px - 44}px` } as CSSProperties)
    : ({
        bottom: foot.px > 0 ? `${foot.px + 12}px` : 'calc(12px + env(safe-area-inset-bottom, 0px))',
      } as CSSProperties)
  // Undo and the nudge share the strip above the circle; while Undo is shown the nudge stays in the live region only.
  const showNudge = nudge !== false && !(cell && showUndo)
  const nudgeText =
    nudge === 'not_a_box' ? t('dictation.mic.not_a_box') : t(touch ? 'dictation.mic.no_box_touch' : 'dictation.mic.no_box')
  // The foot Undo names the box it undoes, so on a phone the header's "Undo insert" and this one differ.
  const undoBoxLabel = bar.undoLabel ?? (bar.target === null ? '' : bar.target.label)
  const undoLabel = undoBoxLabel === '' ? t('dictation.bar.this_box') : undoBoxLabel
  const undoName = t('dictation.bar.undo_insert_into', { label: undoLabel })

  const mic = (
    <div
      className={[
        'dictation-mic',
        foot.keyboard ? 'dictation-mic--compact' : '',
        cell ? 'dictation-mic--cell' : '',
      ].filter((name) => name !== '').join(' ')}
      style={style}
    >
      {/* The live region is always there, empty until a nudge, so screen readers hear the words when they come. */}
      <p className="visually-hidden" role="status">
        {nudge !== false ? nudgeText : ''}
      </p>
      {showNudge ? (
        <p className="dictation-mic__nudge" aria-hidden="true">
          {nudgeText}
        </p>
      ) : null}
      {showUndo ? (
        <button
          ref={undoRef}
          type="button"
          className="dictation-mic__undo"
          aria-label={undoName}
          onFocus={() => {
            undoHadFocusRef.current = true
          }}
          onBlur={() => {
            undoHadFocusRef.current = false
          }}
          onMouseDown={(event) => {
            // Keeps focus and the caret in the advocate's box.
            event.preventDefault()
          }}
          onClick={() => {
            setUndoShown(false)
            bar.undo()
          }}
        >
          {t('dictation.bar.undo_insert')}
        </button>
      ) : null}
      <button
        ref={micRef}
        type="button"
        className="dictation-mic__button"
        disabled={writing}
        aria-describedby={describedBy}
        onMouseDown={(event) => {
          // Keeps focus, the caret and the keyboard in the advocate's box.
          event.preventDefault()
        }}
        onClick={() => {
          // The focus stays in the box the advocate tapped (mousedown is held back), so a box Dictate cannot write in
          // is named as such instead of asking for a tap already made, and the words never go to an earlier box
          // the advocate is no longer looking at (HR L5).
          const otherField = typingInOtherField()
          if (bar.target === null || otherField) {
            setNudge(otherField ? 'not_a_box' : 'no_box')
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

  // DM-2: in the cell the mic is drawn inside the nav's slot (the navigation landmark and the focus order match the
  // screen); the visible cell word is in the slot too, in the flow, so a taller bar keeps the 12 px raise. Elsewhere
  // the mic stays at the end of <body> as before.
  const inSlot = cell && slot !== null
  const target = inSlot ? slot : document.body
  const node = inSlot ? (
    <>
      {mic}
      <span className="dictation-mic__cell-word" aria-hidden="true">
        {t('dictation.button.dictate')}
      </span>
    </>
  ) : mic
  return createPortal(node, target)
}
