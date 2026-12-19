// The first-use notice of the single Dictate button, as a modal card over a dimmed page (owner, 19 Dec 2026: the
// inline notice read like part of the draft and its Continue hid under the phone's bottom bar). On a phone it rises
// from the bottom; on a wider screen it stands in the middle. Three short lines, "Read more" opens the full text in
// place, and Continue and Not now stay visible at the foot of the card. Focus moves to the heading, Tab stays inside
// the card, Escape is Not now, and focus goes back where it was when the card closes (not into a text box on a touch
// screen, where that would open the keyboard).
import { useEffect, useId, useRef, useState } from 'react'
import type { FC, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../i18n/language'
import './dictationNoticeSheet.css'

export interface DictationNoticeSheetProps {
  onContinue: () => void
  onNotNow: () => void
}

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

const isTouchScreen = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: none) and (pointer: coarse)').matches

const isTextBox = (element: Element | null): boolean =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && element.type !== 'button' && element.type !== 'submit') ||
  (element instanceof HTMLElement && element.isContentEditable)

export const DictationNoticeSheet: FC<DictationNoticeSheetProps> = ({ onContinue, onNotNow }) => {
  const t = useT()
  const titleId = useId()
  const moreId = useId()
  const [more, setMore] = useState(false)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const returnRef = useRef<Element | null>(null)

  useEffect(() => {
    returnRef.current = document.activeElement
    titleRef.current?.focus()
    // The page behind does not scroll while the card is open.
    const body = document.body
    const before = body.style.overflow
    body.style.overflow = 'hidden'
    return () => {
      body.style.overflow = before
      const back = returnRef.current
      if (!(back instanceof HTMLElement) || !back.isConnected) return
      if (isTouchScreen() && isTextBox(back)) return
      back.focus()
    }
  }, [])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onNotNow()
      return
    }
    if (event.key !== 'Tab') return
    const card = cardRef.current
    if (card === null) return
    const items = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === titleRef.current || !card.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !card.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }

  const sheet = (
    <div className="dictation-notice" onKeyDown={onKeyDown}>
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
