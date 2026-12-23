// P2-4 COVERAGE PANEL. Contract: ../../contractReferencePapers.ts. Plan: docs/REFERENCE_PAPERS.md.
// One card for each paper in the list: what will be sent from it, a box for each page that was not read, the pages the
// advocate can leave out, the choices made so far and the choices of an earlier file to check. Held papers are shown
// by the list panel, not here.
import { useContext, useEffect, useId, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { DecisionOutcome, DecisionRefusal, PaperEntry, ReferencePaper } from '@arzi/core/referencePapers/contract'
import { coverageLines } from '@arzi/core/referencePapers/coverageText'
import { coverageOf } from '@arzi/core/referencePapers/paperCoverage'
import { applySetAside, decide } from '@arzi/core/referencePapers/paperDecisions'
import type { CoveragePanelProps, TranslateFn2 } from '../../contractReferencePapers'
import { UnsavedEditsContext } from '../../app/unsavedEdits'
import type { UnsavedEntry } from '../../app/unsavedEdits'
import './coveragePanel.css'

type PaperListEntry = Extract<PaperEntry, { kind: 'paper' }>
type Lang = CoveragePanelProps['lang']
type Unit = ReferencePaper['unitKind']
// The panel's own refusal reasons, beyond the decision rules: a save refused because the switch is off.
type RefusalReason = DecisionRefusal | 'switched_off'

// The words typed for a page that was not read. They are held here, not in the page's box, so they outlast the box:
// a choice made on the page, a replaced file, and the list going empty and back. A draft belongs to one file (the
// paper's id and fingerprint), so words typed for an earlier file never reach the file that replaced it.
interface Draft {
  key: string
  paperId: string
  fingerprint: string
  n: number
  unit: Unit
  text: string
  refusal: RefusalReason | null
  // Typed over a typed choice replaces its words, so the first press on Save only asks.
  asking: boolean
}

interface WordsActions {
  type(paper: ReferencePaper, n: number, text: string): void
  save(key: string): boolean
  discard(key: string): void
}

const wordsKey = (paperId: string, fingerprint: string, n: number): string => `${paperId}|${fingerprint}|${n}`
const placeIn = (t: TranslateFn2, unit: Unit, n: number): string => t(`reading.place.${unit}_one`, { n })
/** The catalogue words for a refused decision, so nothing is dropped silently. */
const refusalWords = (t: TranslateFn2, reason: RefusalReason): string => {
  switch (reason) {
    case 'unknown_unit': return t('reference_papers.refusal_unknown_unit')
    case 'unit_was_read': return t('reference_papers.refusal_unit_was_read')
    case 'unit_not_read': return t('reference_papers.refusal_unit_not_read')
    case 'empty_text': return t('reference_papers.typed_empty')
    case 'already_decided': return t('reference_papers.refusal_already_decided')
    case 'switched_off': return t('reference_papers.refusal_switched_off')
  }
}

// The id the guard knows the words by. Words of the file now in the list keep the id they always had; words of an
// earlier file add its fingerprint, so they never share an id with the box of the new file.
const reportIdOf = (draft: Draft, current: boolean): string => (current
  ? `reference_paper:${draft.paperId}:${draft.n}`
  : `reference_paper:${draft.paperId}:${draft.fingerprint}:${draft.n}`)

export const CoveragePanel = (props: CoveragePanelProps & { off?: boolean }): ReactElement | null => {
  const { lang, t, entries, onDecide, onUndecide, onUseSetAside, onDeleteSetAside, now, off = false } = props
  const headingId = useId()
  const edits = useContext(UnsavedEditsContext)
  const words = useRef(new Map<string, Draft>())
  const reported = useRef(new Set<string>())
  const latest = useRef(props)
  latest.current = props
  const [, setRevision] = useState(0)
  const bump = (): void => { setRevision((count) => count + 1) }
  const paperNow = (id: string): ReferencePaper | undefined => {
    for (const entry of latest.current.entries) {
      if (entry.kind === 'paper' && entry.paper.id === id) return entry.paper
    }
    return undefined
  }
  // The actions read the latest props and the store only, so the guard can call them after a box has gone.
  const type = (paper: ReferencePaper, n: number, text: string): void => {
    const key = wordsKey(paper.id, paper.fingerprint, n)
    if (text === '') words.current.delete(key)
    else {
      words.current.set(key, {
        key, paperId: paper.id, fingerprint: paper.fingerprint, n, unit: paper.unitKind, text,
        refusal: words.current.get(key)?.refusal ?? null, asking: false,
      })
    }
    bump()
  }
  // Blank words are sent too, so the paper's own rule refuses them and they stay in the box.
  const save = (key: string): boolean => {
    const draft = words.current.get(key)
    if (draft === undefined) return true
    const paper = paperNow(draft.paperId)
    // Words of an earlier file stay until they are discarded: they never reach the file that replaced it.
    if (paper === undefined || paper.fingerprint !== draft.fingerprint) return false
    const prior = paper.decisions.find((decision) => decision.n === draft.n)
    if (prior?.kind === 'typed' && !draft.asking) {
      words.current.set(key, { ...draft, asking: true })
      bump()
      return false
    }
    const outcome = latest.current.onDecide(paper.id, { kind: 'typed', n: draft.n, text: draft.text, at: latest.current.now() })
    if (outcome !== null && outcome.ok) {
      words.current.delete(key)
      bump()
      return true
    }
    // A null outcome means the switch went off while the question was open: say so and keep the words.
    words.current.set(key, { ...draft, refusal: outcome === null ? 'switched_off' : outcome.reason })
    bump()
    return false
  }
  const discard = (key: string): void => {
    words.current.delete(key)
    bump()
  }
  const actions: WordsActions = { type, save, discard }
  // The guard hears of every held text, also while the list is empty, the words belong to an earlier file or the
  // switch is off. While the switch is off a save cannot be written: the entry says why, so the question offers no
  // Save and still asks before the words are dropped or the browser is closed.
  useEffect(() => {
    if (edits === null) return
    const wanted = new Map<string, UnsavedEntry>()
    for (const draft of words.current.values()) {
      const paper = paperNow(draft.paperId)
      const current = paper !== undefined && paper.fingerprint === draft.fingerprint
      wanted.set(reportIdOf(draft, current), {
        save: () => save(draft.key),
        discard: () => { discard(draft.key) },
        label: placeIn(latest.current.t, draft.unit, draft.n),
        // Save changes pressed after the switch went off says the words were not saved, not just why Save is missing.
        ...(off ? {
          blocked: latest.current.t('reference_papers.refusal_switched_off'),
          blockedNote: latest.current.t('reference_papers.typed_not_saved_off'),
        } : !current ? {
          blocked: latest.current.t('reference_papers.refusal_earlier_file'),
          blockedNote: latest.current.t('reference_papers.typed_not_saved_earlier'),
        } : {}),
      })
    }
    for (const id of reported.current) {
      if (!wanted.has(id)) edits.report(id, null)
    }
    for (const [id, held] of wanted) edits.report(id, held)
    reported.current = new Set(wanted.keys())
  })
  const papers = entries.filter((entry): entry is PaperListEntry => entry.kind === 'paper')
  if (papers.length === 0) return null
  const held = [...words.current.values()]
  return (
    <section aria-labelledby={headingId} className="coverage-panel" lang={lang}>
      <h2 id={headingId} className="coverage-panel__heading">{t('reference_papers.coverage_heading')}</h2>
      <p className="coverage-panel__intro">{t('reference_papers.intro')}</p>
      {papers.map((entry) => (
        <PaperCard key={entry.key} entry={entry} lang={lang} t={t} onDecide={onDecide} onUndecide={onUndecide}
          onUseSetAside={onUseSetAside} onDeleteSetAside={onDeleteSetAside} now={now}
          held={held.filter((draft) => draft.paperId === entry.paper.id)} words={actions} />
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
  held: readonly Draft[]
  words: WordsActions
}

const PaperCard = ({ entry, lang, t, onDecide, onUndecide, onUseSetAside, onDeleteSetAside, now, held, words }: PaperCardProps):
  ReactElement => {
  const titleId = useId()
  const { key, paper } = entry
  const found = coverageOf(paper)
  const [refusal, setRefusal] = useState<DecisionRefusal | null>(null)
  // A refusal answers the last click; when the paper's choices change elsewhere (take back, delete, sync) it no longer applies.
  useEffect(() => { setRefusal(null) }, [paper.decisions, paper.setAside])
  const record = (outcome: DecisionOutcome | null): void => {
    if (outcome === null) return
    setRefusal(outcome.ok ? null : outcome.reason)
  }
  const placeOf = (n: number): string => placeIn(t, paper.unitKind, n)
  // Words typed for this file, and words of an earlier file that wait to be discarded.
  const current = held.filter((draft) => draft.fingerprint === paper.fingerprint)
  const earlier = held.filter((draft) => draft.fingerprint !== paper.fingerprint)
  // A box stays open while it holds words, also once its page has a choice, so the words are not lost.
  const boxes = [...new Set([...found.notRead, ...current.map((draft) => draft.n)])].sort((a, b) => a - b)
  // A key for each set-aside choice that is unique even when two choices share kind, page and time: the count of
  // earlier choices with the same three makes it unique, so deleting one never passes its asking state to another.
  const asideKeys = paper.setAside.map((choice, at) => {
    let same = 0
    for (let earlier = 0; earlier < at; earlier++) {
      const one = paper.setAside[earlier]
      if (one !== undefined && one.kind === choice.kind && one.n === choice.n && one.at === choice.at) same++
    }
    return `${choice.kind}|${choice.n}|${choice.at}|${same}`
  })
  return (
    <article aria-labelledby={titleId} className="coverage-paper">
      <h3 id={titleId} className="coverage-paper__name">{paper.name}</h3>
      {coverageLines(lang, found, 'before').map((line) => (
        <p key={line} className="coverage-paper__line">{line}</p>
      ))}
      {refusal === null ? null : (
        <p className="coverage-unit__error" role="alert">{refusalWords(t, refusal)}</p>
      )}
      {found.setAside > 0 || earlier.length > 0 ? (
        <div className="coverage-paper__set-aside">
          <p className="coverage-paper__line">{t('reference_papers.set_aside')}</p>
          {paper.setAside.map((decision, index) => {
            const canUse = applySetAside(paper, index)
            const reasonId = `${titleId}-use-${index}`
            return (
            <div key={asideKeys[index] ?? `${decision.kind}-${decision.n}-${index}`} className="coverage-unit">
              <p className="coverage-unit__place">{placeOf(decision.n)}</p>
              {decision.kind === 'typed' ? <p className="coverage-unit__text">{decision.text}</p> : null}
              <div className="coverage-unit__actions">
                <button type="button" className="coverage-unit__action" disabled={!canUse.ok}
                  aria-describedby={canUse.ok ? undefined : reasonId}
                  onClick={() => { record(onUseSetAside(key, index)) }}>
                  {t('reference_papers.use_again', { place: placeOf(decision.n) })}
                </button>
                <DeleteChoice typed={decision.kind === 'typed'} place={placeOf(decision.n)} t={t}
                  resetKey={paper.setAside} onDelete={() => { onDeleteSetAside(key, index) }} />
              </div>
              {/* A reason for a disabled control is static text, described by the button; no role=alert before a click. */}
              {canUse.ok ? null : (
                <p id={reasonId} className="coverage-unit__error">{refusalWords(t, canUse.reason)}</p>
              )}
            </div>
            )
          })}
          {earlier.map((draft) => (
            <div key={draft.key} className="coverage-unit">
              <p className="coverage-unit__place">{placeIn(t, draft.unit, draft.n)}</p>
              <p className="coverage-unit__text">{draft.text}</p>
              <div className="coverage-unit__actions">
                <DeleteChoice typed place={placeIn(t, draft.unit, draft.n)} t={t}
                  resetKey={draft.key} onDelete={() => { words.discard(draft.key) }} />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {boxes.map((n) => {
        const draft = current.find((one) => one.n === n)
        const canMark = decide(paper, { kind: 'not_needed', n, at: now() })
        return (
          <TypeUnit key={n} place={placeOf(n)} text={draft?.text ?? ''} refusal={draft?.refusal ?? null}
            asking={draft?.asking ?? false} t={t} markBlocked={canMark.ok ? null : canMark.reason}
            onType={(value) => { words.type(paper, n, value) }}
            onSave={() => { words.save(wordsKey(paper.id, paper.fingerprint, n)) }}
            onNotNeeded={() => { record(onDecide(key, { kind: 'not_needed', n, at: now() })) }} />
        )
      })}
      {paper.decisions.map((decision) => (
        <DecisionRow key={decision.n} paperKey={key} n={decision.n} kind={decision.kind}
          text={decision.kind === 'typed' ? decision.text : null} place={placeOf(decision.n)} t={t}
          onUndecide={onUndecide} />
      ))}
      {found.fromFile.length > 0 ? (
        <ul aria-labelledby={titleId} className="coverage-paper__chips">
          {found.fromFile.map((n) => {
            const canLeave = decide(paper, { kind: 'left_out', n, at: now() })
            const reasonId = `${titleId}-leave-${n}`
            return (
            <li key={n}>
              <button type="button" className="coverage-paper__chip" disabled={!canLeave.ok}
                aria-label={t('reference_papers.leave_out', { place: placeOf(n) })}
                aria-describedby={canLeave.ok ? undefined : reasonId}
                onClick={() => { record(onDecide(key, { kind: 'left_out', n, at: now() })) }}>
                {n}
              </button>
              {canLeave.ok ? null : (
                <p id={reasonId} className="coverage-unit__error">{refusalWords(t, canLeave.reason)}</p>
              )}
            </li>
            )
          })}
        </ul>
      ) : null}
    </article>
  )
}

interface TypeUnitProps {
  place: string
  text: string
  refusal: RefusalReason | null
  asking: boolean
  t: TranslateFn2
  markBlocked: DecisionRefusal | null
  onType(value: string): void
  onSave(): void
  onNotNeeded(): void
}

// A page that was not read, or that holds words: a box for its text, a button for saving them and a button for not
// needed. The words are held by CoveragePanel, so the box can close and open again without losing them.
const TypeUnit = ({ place, text, refusal, asking, t, markBlocked, onType, onSave, onNotNeeded }: TypeUnitProps): ReactElement => {
  const fieldId = useId()
  const blockedId = `${fieldId}-blocked`
  return (
    <div className="coverage-unit">
      <label className="coverage-unit__label" htmlFor={fieldId}>{t('reference_papers.type_in', { place })}</label>
      <textarea id={fieldId} className="coverage-unit__box" rows={3} value={text}
        onChange={(event) => { onType(event.target.value) }} />
      <div className="coverage-unit__actions">
        <button type="button" className="coverage-unit__action" onClick={() => { onSave() }}>
          {t('reference_papers.typed_save')}
        </button>
        {/* With words in the box this button would drop them, so it waits until the box is saved or emptied. */}
        <button type="button" className="btn-quiet coverage-unit__action" disabled={text !== '' || markBlocked !== null}
          aria-describedby={markBlocked === null ? undefined : blockedId}
          onClick={() => { onNotNeeded() }}>
          {t('reference_papers.mark_not_needed', { place })}
        </button>
      </div>
      {asking ? <p className="coverage-unit__ask" role="alert">{t('reference_papers.take_back_typed', { place })}</p> : null}
      {markBlocked === null ? null : (
        <p id={blockedId} className="coverage-unit__error">{refusalWords(t, markBlocked)}</p>
      )}
      {refusal === null ? null : (
        <p className="coverage-unit__error" role="alert">{refusalWords(t, refusal)}</p>
      )}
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

interface DeleteChoiceProps {
  typed: boolean
  place: string
  t: TranslateFn2
  /** Changes whenever the list of choices changes, so an asking press is never carried to another row. */
  resetKey: unknown
  onDelete(): void
}

// Deleting a choice with typed words asks first, as taking it back does. A choice without typed words goes at once.
const DeleteChoice = ({ typed, place, t, resetKey, onDelete }: DeleteChoiceProps): ReactElement => {
  const [asking, setAsking] = useState(false)
  // A key repair for choices that share kind, page and time: when the choices change, a press that was waiting
  // for a second press belongs to a choice now gone, so the question closes instead of passing to another row.
  useEffect(() => { setAsking(false) }, [resetKey])
  const remove = (): void => {
    if (typed && !asking) {
      setAsking(true)
      return
    }
    onDelete()
  }
  return (
    <>
      {asking ? <p className="coverage-unit__ask" role="alert">{t('reference_papers.take_back_typed', { place })}</p> : null}
      <button type="button" className="btn-quiet coverage-unit__action" onClick={remove}>
        {t('reference_papers.delete_choice', { place })}
      </button>
    </>
  )
}
