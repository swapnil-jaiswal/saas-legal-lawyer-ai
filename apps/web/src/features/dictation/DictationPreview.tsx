// The dictation preview: the text as it arrives, editable, with a plain reminder to check numbers, dates, sections
// and names. Nothing is ever inserted by itself: Insert sends the edited text out through onInsert. Each failed
// part has its own notice, Try again and Leave it out.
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
  /** Ids of the failed parts, one notice each, in order. */
  failedIds: readonly number[]
  /** Failed parts whose sound is already charged and cannot be retried (no Try again button). */
  nonRetryableIds?: readonly number[]
  /** Plain words for a failed part that needs its own sentence instead of the generic notice. */
  failedMessages?: Readonly<Record<number, string>>
  onRetry(id: number): void
  onDrop(id: number): void
  /** Names the box this preview fills, so a screen reader can tell repeated previews apart. */
  label?: string
  /** True while recording is being finished or a part is being sent: the actions wait. */
  busy?: boolean
  /** True while a failed part's buttons must wait: a part is retried or left out only after recording stops. */
  failedBusy?: boolean
}

export const DictationPreview: FC<DictationPreviewProps> = ({
  text,
  onChange,
  onInsert,
  onDiscard,
  failedIds,
  nonRetryableIds = [],
  failedMessages = {},
  onRetry,
  onDrop,
  label,
  busy = false,
  failedBusy,
}) => {
  const t = useT()
  const id = useId()
  const headingId = `${id}-heading`
  const textId = `${id}-text`
  const checkId = `${id}-check`
  const heading = label === undefined ? t('dictation.preview.heading') : t('dictation.preview.heading_labeled', { label })

  return (
    <section className="dictate-preview" aria-labelledby={headingId}>
      <h3 id={headingId} className="dictate-preview__heading">
        {heading}
      </h3>
      <p id={checkId} className="dictate-preview__check">
        {t('dictation.preview.check')}
      </p>

      {failedIds.map((partId) => (
        <div key={partId} className="dictate-preview__failed" data-part={partId}>
          <p>
            {failedMessages[partId] ??
              (nonRetryableIds.includes(partId)
                ? t('dictation.error.piece_charged')
                : t('dictation.failed.part'))}
          </p>
          <div className="dictate-preview__failed-actions">
            {nonRetryableIds.includes(partId) ? null : (
              <button type="button" onClick={() => onRetry(partId)} disabled={failedBusy ?? busy}>
                {t('dictation.failed.retry')}
              </button>
            )}
            <button type="button" onClick={() => onDrop(partId)} disabled={failedBusy ?? busy}>
              {t('dictation.failed.leave')}
            </button>
          </div>
        </div>
      ))}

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
