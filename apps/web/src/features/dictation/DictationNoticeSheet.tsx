// The first-use notice of the single Dictate button, as a modal card over a dimmed page (owner, 19 Dec 2026: the
// inline notice read like part of the draft and its Continue hid under the phone's bottom bar). On a phone it rises
// from the bottom; on a wider screen it stands in the middle. Three short lines, "Read more" opens the full text in
// place, and Continue and Not now stay visible at the foot of the card.
// Modal as SideSheet is: everything behind it is inert while it is open, and one document-level key listener keeps
// Tab inside the card and makes Escape mean Not now wherever the focus fell (a tap on the text or the backdrop
// leaves it on <body>). Focus moves to the heading, and goes back where it was when the card closes: to the
// Dictate button when that box is gone, and never into a text box on a touch screen, where it would open the
// keyboard.
import { useEffect, useId, useRef, useState } from 'react'
import type { FC } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../i18n/language'
import './dictationNoticeSheet.css'

export interface DictationNoticeSheetProps {
  onContinue: () => void
  onNotNow: () => void
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]'
// The header's Dictate button, or on a narrow screen (where that one is hidden) the mic at the foot.
const FALLBACK_FOCUS =
  '.dictation-toolbar__button--dictate:not([disabled]):not([hidden]), .dictation-mic__button:not([disabled])'

const isTouchScreen = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: none) and (pointer: coarse)').matches

const isTextBox = (element: Element | null): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && element.type !== 'button' && element.type !== 'submit') ||
  (element instanceof HTMLElement && element.isContentEditable)

/** The card's focusable items in order: tabIndex 0 or more, enabled and not inside a [hidden] part. */
const focusableIn = (card: HTMLElement): HTMLElement[] =>
  [...card.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !(element as HTMLButtonElement).disabled &&
      element.closest('[hidden]') === null,
  )

export const DictationNoticeSheet: FC<DictationNoticeSheetProps> = ({ onContinue, onNotNow }) => {
  const t = useT()
  const titleId = useId()
  const moreId = useId()
  const [more, setMore] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const notNowRef = useRef(onNotNow)
  notNowRef.current = onNotNow

  // Focus, scroll lock and the inert page behind, all undone when the card closes or unmounts.
  useEffect(() => {
    const opener = document.activeElement
    const root = rootRef.current
    const changed: HTMLElement[] = []
    if (root !== null) {
      for (const sibling of Array.from(document.body.children)) {
        if (sibling === root || !(sibling instanceof HTMLElement)) continue
        if (!sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '')
          changed.push(sibling)
        }
      }
    }
    titleRef.current?.focus()
    const body = document.body
    const overflowBefore = body.style.overflow
    body.style.overflow = 'hidden'
    return () => {
      for (const element of changed) element.removeAttribute('inert')
      body.style.overflow = overflowBefore
      const touch = isTouchScreen()
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        opener !== document.body &&
        !(touch && isTextBox(opener))
      ) {
        opener.focus()
        return
      }
      // On a touch screen the box is left unfocused so the keyboard stays down, but the focus still falls through
      // to the foot mic (or the header's Dictate) instead of <body>.
      document.querySelector<HTMLElement>(FALLBACK_FOCUS)?.focus()
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        notNowRef.current()
        return
      }
      if (event.key !== 'Tab') return
      // The card owns Tab while it is open: a modal SideSheet behind it must not pull the focus back (NT M1).
      event.stopPropagation()
      const card = cardRef.current
      if (card === null) return
      const items = focusableIn(card)
      if (items.length === 0) return
      const first = items[0]!
      const last = items[items.length - 1]!
      const active = document.activeElement
      const inside = active !== null && card.contains(active)
      if (event.shiftKey) {
        if (!inside || active === first || active === titleRef.current) {
          event.preventDefault()
          last.focus()
        }
      } else if (!inside || active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [])

  const sheet = (
    <div ref={rootRef} className="dictation-notice">
      <div className="dictation-notice__backdrop" aria-hidden="true" />
      <div
        ref={cardRef}
        className="dictation-notice__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="dictation-notice__body">
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="dictation-notice__title">
            <svg className="dictation-notice__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" />
            </svg>
            {t('dictation.notice.title')}
          </h2>
          <ul className="dictation-notice__lines">
            <li>{t('dictation.notice.short_1')}</li>
            <li>{t('dictation.notice.short_2')}</li>
            <li>{t('dictation.notice.short_3')}</li>
          </ul>
          <button
            type="button"
            className="dictation-notice__more"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => {
              setMore((open) => !open)
            }}
          >
            {t(more ? 'dictation.notice.read_less' : 'dictation.notice.read_more')}
          </button>
          <p id={moreId} className="dictation-notice__full" hidden={!more}>
            {t('dictation.notice.text')}
          </p>
        </div>
        <div className="dictation-notice__actions">
          <button type="button" className="btn-primary" onClick={onContinue}>
            {t('dictation.notice.continue')}
          </button>
          <button type="button" onClick={onNotNow}>
            {t('dictation.notice.not_now')}
          </button>
        </div>
      </div>
    </div>
  )

  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body)
}
