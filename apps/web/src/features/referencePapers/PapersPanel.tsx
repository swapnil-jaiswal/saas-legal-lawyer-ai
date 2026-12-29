// P1-5 LIST PANEL. Contract: ../../contractReferencePapers.ts. Plan: docs/REFERENCE_PAPERS.md.
// The list of reference papers in a case: add, order, remove, replace, choose the file again and the notices of
// files that changed nothing. Presentational: every change goes through `view`, and every word through `t`.
import { useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent, ReactElement } from 'react'
import { MAX_DOCUMENT_BYTES } from '@arzi/core/reading/contract'
import type { ReadFailure } from '@arzi/core/reading/contract'
import type { PaperEntry } from '@arzi/core/referencePapers/contract'
import type { PaperNotice, PapersPanelProps, ReferencePapersView, TranslateFn2 } from '../../contractReferencePapers'
import { REFERENCE_PAPERS_MAX_PAGES } from '../../referencePapers/paperFile'
import { FileButton } from '../../ui/FileButton'
import { Icon } from '../../ui/Icon'
import './papersPanel.css'

const ACCEPT = '.pdf,.docx,.txt'
const MAX_MB = Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))

/** One plain sentence for a file the reader refused. An unknown reason reads as a damaged file. */
const refusalWords = (t: TranslateFn2, reason: ReadFailure | 'no_pages', pageCount?: number): string => {
  if (reason === 'no_pages') return t('reference_papers.no_pages')
  switch (reason) {
    case 'password':
      return t('reading.error.password')
    case 'damaged':
      return t('reading.error.damaged')
    case 'too_large':
      return t('reading.error.too_large', { size: MAX_MB })
    case 'too_many_pages':
      return pageCount === undefined
        ? t('reading.error.too_many_pages_no_count')
        : t('reference_papers.too_many_pages', { n: pageCount, limit: REFERENCE_PAPERS_MAX_PAGES })
    case 'unsupported':
      return t('reading.error.unsupported')
    case 'empty':
      return t('reading.error.empty')
    case 'nothing_readable':
      return t('reading.error.nothing_readable')
    case 'reader_missing':
      return t('reading.error.reader_missing')
    default:
      return t('reading.error.damaged')
  }
}

/** The line of a notice: one for each file that changed nothing. */
const noticeWords = (t: TranslateFn2, notice: PaperNotice): string => {
  switch (notice.kind) {
    case 'refused':
      return t('reference_papers.not_added', { name: notice.name, reason: refusalWords(t, notice.reason, notice.pageCount) })
    case 'same_file':
      return t('reference_papers.same_file', { name: notice.name, existing: notice.existing })
    case 'other_file':
      return t('reference_papers.other_file', { name: notice.name })
    case 'read_differently':
      return t('reference_papers.read_differently', { name: notice.name })
    case 'switched_off':
      return t('reference_papers.switched_off_not_added', { name: notice.name })
    case 'paper_removed':
      return t('reference_papers.paper_removed_not_added', { name: notice.name })
  }
}

/** The first file of a picker, then the picker is emptied so the same file can be chosen again. */
const firstFile = (event: ChangeEvent<HTMLInputElement>): File | null => {
  const file = event.target.files !== null && event.target.files.length > 0 ? event.target.files[0] ?? null : null
  event.target.value = ''
  return file
}

const PaperRow = ({ entry, index, count, t, view }: {
  entry: PaperEntry; index: number; count: number; t: TranslateFn2; view: ReferencePapersView
}): ReactElement => {
  const [asking, setAsking] = useState(false)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const removeRef = useRef<HTMLButtonElement>(null)
  const wasAsking = useRef(false)
  // The question takes focus; when it closes, focus returns to the row's Remove button.
  useEffect(() => {
    if (asking) {
      wasAsking.current = true
      confirmRef.current?.focus()
    } else if (wasAsking.current) {
      wasAsking.current = false
      removeRef.current?.focus()
    }
  }, [asking])
  const name = entry.kind === 'paper'
    ? (entry.paper.name === '' ? t('reference_papers.no_name') : entry.paper.name)
    : (entry.name === null || entry.name === '' ? t('reference_papers.no_name') : entry.name)
  const reading = entry.kind === 'paper' && view.reading.includes(entry.paper.name)
  const chooseAgain = entry.kind === 'paper' && !view.loaded.has(entry.key) && !reading

  const takeReplace = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = firstFile(event)
    if (file !== null) void view.replace(entry.key, file)
  }

  const takeChooseAgain = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = firstFile(event)
    if (file !== null) void view.chooseAgain(entry.key, file)
  }

  const confirmRemove = (): void => {
    setAsking(false)
    view.remove(entry.key)
  }

  return (
    <li className="papers-panel__item">
      <div className="papers-panel__row">
        {entry.kind === 'paper' ? (
          <span className="papers-panel__name">{name}</span>
        ) : (
          <p className="papers-panel__held">
            {entry.reason === 'newer'
              ? t('reference_papers.held_newer', { name })
              : t('reference_papers.held_damaged', { name })}
          </p>
        )}
        <div className="papers-panel__controls">
          <button
            type="button"
            className="papers-panel__icon"
            aria-label={t('reference_papers.move_up', { name })}
            disabled={index === 0}
            onClick={() => view.move(entry.key, -1)}
          >
            <Icon name="arrow-up" size={18} />
          </button>
          <button
            type="button"
            className="papers-panel__icon"
            aria-label={t('reference_papers.move_down', { name })}
            disabled={index === count - 1}
            onClick={() => view.move(entry.key, 1)}
          >
            <Icon name="arrow-down" size={18} />
          </button>
          {asking ? null : (
            <button
              type="button"
              ref={removeRef}
              className="papers-panel__icon"
              aria-label={t('reference_papers.remove', { name })}
              onClick={() => setAsking(true)}
            >
              <Icon name="trash-2" size={18} />
            </button>
          )}
        </div>
      </div>

      {entry.kind === 'paper' ? (
        <div className="papers-panel__files">
          <FileButton label={t('reference_papers.replace', { name })} accept={ACCEPT} onChange={takeReplace} />
          {chooseAgain ? (
            <FileButton label={t('reference_papers.choose_again', { name })} accept={ACCEPT} onChange={takeChooseAgain} />
          ) : null}
          {reading ? (
            <span className="papers-panel__status" role="status">{t('reference_papers.reading', { name })}</span>
          ) : null}
        </div>
      ) : null}

      {asking ? (
        <div className="papers-panel__ask" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setAsking(false) } }}>
          <p className="papers-panel__ask-text">{t('reference_papers.remove_ask', { name })}</p>
          <div className="papers-panel__ask-buttons">
            <button type="button" ref={confirmRef} className="papers-panel__confirm" onClick={confirmRemove}>
              {t('reference_papers.remove', { name })}
            </button>
            <button type="button" className="papers-panel__cancel" onClick={() => setAsking(false)}>
              {t('reading.cancel')}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

export const PapersPanel = ({ t, view }: PapersPanelProps): ReactElement => {
  const headingId = useId()

  const takeAdded = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = event.target.files === null ? [] : Array.from(event.target.files)
    event.target.value = ''
    if (files.length === 0) return
    view.clearNotices()
    void view.add(files)
  }

  return (
    <section className="papers-panel" aria-labelledby={headingId}>
      <h2 id={headingId} className="papers-panel__heading">{t('reference_papers.heading')}</h2>
      <p className="papers-panel__intro">{t('reference_papers.intro')}</p>

      <div className="papers-panel__add">
        <FileButton label={t('reference_papers.add')} accept={ACCEPT} multiple onChange={takeAdded} />
        <span className="papers-panel__hint">{t('reference_papers.add_hint')}</span>
      </div>

      {view.reading.length === 0 ? null : (
        <ul className="papers-panel__reading" aria-live="polite">
          {view.reading.map((name, index) => (
            <li key={`${name}-${index}`} className="papers-panel__status">{t('reference_papers.reading', { name })}</li>
          ))}
        </ul>
      )}

      {view.notices.length === 0 ? null : (
        <ul className="papers-panel__notices" aria-live="polite">
          {view.notices.map((notice, index) => (
            <li key={index} className="papers-panel__notice">
              <span>{noticeWords(t, notice)}</span>
              {notice.kind === 'read_differently' ? (
                <button
                  type="button"
                  className="papers-panel__accept"
                  onClick={() => view.acceptNewReading(notice.key)}
                >
                  {t('reference_papers.use_new_reading')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {view.entries.length === 0 ? (
        <p className="papers-panel__empty">{t('reference_papers.empty')}</p>
      ) : (
        <ol className="papers-panel__list">
          {view.entries.map((entry, index) => (
            <PaperRow key={entry.key} entry={entry} index={index} count={view.entries.length} t={t} view={view} />
          ))}
        </ol>
      )}
    </section>
  )
}
