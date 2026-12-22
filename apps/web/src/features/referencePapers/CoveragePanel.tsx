// P2-4 COVERAGE PANEL. Contract: ../../contractReferencePapers.ts. Plan: docs/REFERENCE_PAPERS.md.
// One card for each paper in the list: what will be sent from it, a box for each page that was not read, the pages the
// advocate can leave out, the choices made so far and the choices of an earlier file to check. Held papers are shown
// by the list panel, not here.
import { useId, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { DecisionRefusal, PaperEntry } from '@arzi/core/referencePapers/contract'
import { coverageLines } from '@arzi/core/referencePapers/coverageText'
import { coverageOf } from '@arzi/core/referencePapers/paperCoverage'
import type { CoveragePanelProps, TranslateFn2 } from '../../contractReferencePapers'
import { useReportUnsaved } from '../../app/unsavedEdits'
import './coveragePanel.css'

type PaperListEntry = Extract<PaperEntry, { kind: 'paper' }>
type Lang = CoveragePanelProps['lang']

export const CoveragePanel = (props: CoveragePanelProps): ReactElement | null => {
  const { lang, t, entries, onDecide, onUndecide, onUseSetAside, onDeleteSetAside, now } = props
  const headingId = useId()
  const papers = entries.filter((entry): entry is PaperListEntry => entry.kind === 'paper')
  if (papers.length === 0) return null
  return (
    <section aria-labelledby={headingId} className="coverage-panel" lang={lang}>
      <h2 id={headingId} className="coverage-panel__heading">{t('reference_papers.coverage_heading')}</h2>
      <p className="coverage-panel__intro">{t('reference_papers.intro')}</p>
      {papers.map((entry) => (
        <PaperCard key={entry.key} entry={entry} lang={lang} t={t} onDecide={onDecide} onUndecide={onUndecide}
          onUseSetAside={onUseSetAside} onDeleteSetAside={onDeleteSetAside} now={now} />
      ))}
    </section>
  )
}

interface PaperCardProps {
  entry: PaperListEntry
  lang: Lang
  t: TranslateFn2
  onDecide: CoveragePanelProps['onDecide']
  onUndecide: CoveragePanelProps['onUndecide']
  onUseSetAside: CoveragePanelProps['onUseSetAside']
  onDeleteSetAside: CoveragePanelProps['onDeleteSetAside']
  now: CoveragePanelProps['now']
}

const PaperCard = ({ entry, lang, t, onDecide, onUndecide, onUseSetAside, onDeleteSetAside, now }: PaperCardProps):
  ReactElement => {
  const titleId = useId()
  const { key, paper } = entry
  const found = coverageOf(paper)
  const placeOf = (n: number): string => t(`reading.place.${paper.unitKind}_one`, { n })
  return (
    <article aria-labelledby={titleId} className="coverage-paper">
      <h3 id={titleId} className="coverage-paper__name">{paper.name}</h3>
      {coverageLines(lang, found, 'before').map((line) => (
        <p key={line} className="coverage-paper__line">{line}</p>
      ))}
      {found.setAside > 0 ? (
        <div className="coverage-paper__set-aside">
          <p className="coverage-paper__line">{t('reference_papers.set_aside')}</p>
          {paper.setAside.map((decision, index) => (
            <div key={`${decision.kind}-${decision.n}`} className="coverage-unit">
              <p className="coverage-unit__place">{placeOf(decision.n)}</p>
              {decision.kind === 'typed' ? <p className="coverage-unit__text">{decision.text}</p> : null}
              <div className="coverage-unit__actions">
                <button type="button" className="coverage-unit__action"
                  onClick={() => { onUseSetAside(key, index) }}>
                  {t('reference_papers.use_again', { place: placeOf(decision.n) })}
                </button>
                <button type="button" className="btn-quiet coverage-unit__action"
                  onClick={() => { onDeleteSetAside(key, index) }}>
                  {t('reference_papers.delete_choice', { place: placeOf(decision.n) })}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {found.notRead.map((n) => (
        <TypeUnit key={n} paperKey={key} n={n} place={placeOf(n)} t={t} onDecide={onDecide} now={now} />
      ))}
      {paper.decisions.map((decision) => (
        <DecisionRow key={decision.n} paperKey={key} n={decision.n} kind={decision.kind}
          text={decision.kind === 'typed' ? decision.text : null} place={placeOf(decision.n)} t={t}
          onUndecide={onUndecide} />
      ))}
      {found.fromFile.length > 0 ? (
        <ul aria-labelledby={titleId} className="coverage-paper__chips">
          {found.fromFile.map((n) => (
            <li key={n}>
              <button type="button" className="coverage-paper__chip" aria-label={t('reference_papers.leave_out', { place: placeOf(n) })}
                onClick={() => { onDecide(key, { kind: 'left_out', n, at: now() }) }}>
                {n}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}

interface TypeUnitProps {
  paperKey: string
  n: number
  place: string
  t: TranslateFn2
  onDecide: CoveragePanelProps['onDecide']
  now: CoveragePanelProps['now']
}

// A page that was not read: a box for its text, and a button for not needed. The words stay in this component while
// the advocate types, when a save is refused, and while the page's other pages change. The guard asks about them when
// the advocate leaves, as it does for other unsaved words.
const TypeUnit = ({ paperKey, n, place, t, onDecide, now }: TypeUnitProps): ReactElement => {
  const fieldId = useId()
  const [text, setText] = useState('')
  const [refusal, setRefusal] = useState<DecisionRefusal | null>(null)
  // The guard may call save() or discard() after this unit has gone, so they read the words from here.
  const textRef = useRef('')
  const write = (value: string): void => {
    textRef.current = value
    setText(value)
  }
  // Blank words are sent too, so the paper's own rule refuses them and they stay in the box.
  const save = (): boolean => {
    const value = textRef.current
    if (value === '') return true
    const outcome = onDecide(paperKey, { kind: 'typed', n, text: value, at: now() })
    if (outcome !== null && outcome.ok) {
      write('')
      setRefusal(null)
      return true
    }
    setRefusal(outcome === null ? null : outcome.reason)
    return false
  }
  const discard = (): void => {
    write('')
    setRefusal(null)
  }
  useReportUnsaved(`reference_paper:${paperKey}:${n}`, text === '' ? null : { save, discard, label: place })
  return (
    <div className="coverage-unit">
      <label className="coverage-unit__label" htmlFor={fieldId}>{t('reference_papers.type_in', { place })}</label>
      <textarea id={fieldId} className="coverage-unit__box" rows={3} value={text}
        onChange={(event) => { write(event.target.value) }} />
      <div className="coverage-unit__actions">
        <button type="button" className="coverage-unit__action" onClick={() => { save() }}>
          {t('reference_papers.typed_save')}
        </button>
        {/* With words in the box this button would drop them, so it waits until the box is saved or emptied. */}
        <button type="button" className="btn-quiet coverage-unit__action" disabled={text !== ''}
          onClick={() => { onDecide(paperKey, { kind: 'not_needed', n, at: now() }) }}>
          {t('reference_papers.mark_not_needed', { place })}
        </button>
      </div>
      {refusal === 'empty_text' ? (
        <p className="coverage-unit__error" role="alert">{t('reference_papers.typed_empty')}</p>
      ) : null}
    </div>
  )
}

interface DecisionRowProps {
  paperKey: string
  n: number
  kind: 'typed' | 'not_needed' | 'left_out'
  text: string | null
  place: string
  t: TranslateFn2
  onUndecide: CoveragePanelProps['onUndecide']
}

// A choice already made. Taking typed words back deletes them, so the first press only asks.
const DecisionRow = ({ paperKey, n, kind, text, place, t, onUndecide }: DecisionRowProps): ReactElement => {
  const [asking, setAsking] = useState(false)
  const take = (): void => {
    if (kind === 'typed' && !asking) {
      setAsking(true)
      return
    }
    onUndecide(paperKey, n)
  }
  return (
    <div className="coverage-unit">
      <p className="coverage-unit__place">{place}</p>
      {text === null ? null : <p className="coverage-unit__text">{text}</p>}
      {asking ? <p className="coverage-unit__ask" role="alert">{t('reference_papers.take_back_typed', { place })}</p> : null}
      <div className="coverage-unit__actions">
        <button type="button" className="btn-quiet coverage-unit__action" onClick={take}>
          {t('reference_papers.take_back', { place })}
        </button>
      </div>
    </div>
  )
}
