// The dictation preview: the text as it arrives, editable, with a plain reminder to check numbers, dates, sections
// and names. Nothing is ever inserted by itself: Insert sends the edited text out through onInsert. A failed part
// keeps the rest of the text and offers Try again or Leave it out.
import { useId } from 'react'
import type { FC } from 'react'
import { useT } from '../../i18n/language'
import './dictation.css'

export interface DictationPreviewProps {
  /** The text in the box, as edited by the advocate so far. */
  text: string
  onChange(text: string): void
  onInsert(): void
  onDiscard(): void
  failedCount: number
  onRetry(): void
  onDrop(): void
  /** True while recording is being finished or a part is being sent: the actions wait. */
  busy?: boolean
  /** True while the failed part's buttons must wait: a part is retried or left out only after recording stops. */
  failedBusy?: boolean
}

export const DictationPreview: FC<DictationPreviewProps> = ({
  text,
  onChange,
  onInsert,
  onDiscard,
  failedCount,
  onRetry,
  onDrop,
  busy = false,
  failedBusy,
}) => {
  const t = useT()
  const id = useId()
  const headingId = `${id}-heading`
  const textId = `${id}-text`
  const checkId = `${id}-check`

  return (
    <section className="dictate-preview" aria-labelledby={headingId}>
      <h3 id={headingId} className="dictate-preview__heading">
        {t('dictation.preview.heading')}
      </h3>
      <p id={checkId} className="dictate-preview__check">
        {t('dictation.preview.check')}
      </p>

      {failedCount > 0 ? (
        <div className="dictate-preview__failed">
          <p>{t('dictation.failed.part')}</p>
          <div className="dictate-preview__failed-actions">
            <button type="button" onClick={onRetry} disabled={failedBusy ?? busy}>
              {t('dictation.failed.retry')}
            </button>
            <button type="button" onClick={onDrop} disabled={failedBusy ?? busy}>
              {t('dictation.failed.leave')}
            </button>
          </div>
        </div>
      ) : null}

      <label className="dictate-preview__label" htmlFor={textId}>
        {t('dictation.preview.label')}
      </label>
      <textarea
        id={textId}
        className="dictate-preview__text"
        value={text}
        aria-describedby={checkId}
        rows={4}
        onChange={(event) => {
          onChange(event.currentTarget.value)
        }}
      />

      <div className="dictate-preview__actions">
        <button
          type="button"
          className="btn-primary"
          onClick={onInsert}
          disabled={busy || text.trim() === ''}
        >
          {t('dictation.preview.insert')}
        </button>
        <button type="button" onClick={onDiscard} disabled={busy}>
          {t('dictation.preview.discard')}
        </button>
      </div>
    </section>
  )
}
