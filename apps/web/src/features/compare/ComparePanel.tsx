// Piece N3: the comparison screen. One section against the revision before it, or the draft against one of its
// conflict copies. The words are compared by packages/core/src/sectionDiff.ts; this file only draws them, and the
// marks are readable without colour: a removed word is struck through and an added word is underlined, both inside
// <del> and <ins>, and the line above says the same in words.
//
// The copy is read here, never written. "Take this paragraph into the draft" hands the paragraph to the workspace,
// which adds it as a new revision: the copy stays as it is and every earlier revision is kept.
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { MatterBodyV1, Paragraph, SectionId, SectionRevision, SectionSpec } from '@arzi/core/matter'
import { revisionInForce, SECTION_CATALOGUE } from '@arzi/core/sections'
import { compareSections, paragraphTexts } from '@arzi/core/sectionDiff'
import type { DiffRun, ParagraphDiff, SectionDiff } from '@arzi/core/sectionDiff'
import { conflictCopiesOf } from '@arzi/core/conflictCopies'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { DraftStore } from '../../contract'
import type { T } from '../../contractNext'
import { readMatter } from '../../app/matterBody'
import { Icon } from '../../ui/Icon'

/** A word of the screen in the interface language: a key the catalogue does not hold is shown as it is. */
const word = (t: T, key: string, params?: Readonly<Record<string, string | number>>): string =>
  Object.hasOwn(UI_CATALOGUE, key) ? t(key, params) : key

/**
 * A section title is a word of the screen and reads in the interface language, on the same key the section card uses.
 * The title the definition carries and the title the file prints never change with the language.
 */
const titleInLang = (t: T, title: string): string =>
  word(t, `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`)

interface CopyView { id: string; title: string; matter: MatterBodyV1 }

const boxStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, marginTop: 24, padding: 16,
}
const headingStyle: CSSProperties = { margin: '0 0 8px', fontSize: '1.125rem', wordBreak: 'break-word',
  display: 'flex', alignItems: 'center', gap: 6 }
const hintStyle: CSSProperties = { margin: '0 0 12px', fontSize: '0.875rem', overflowWrap: 'anywhere' }
const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0, maxWidth: '100%' }
const labelStyle: CSSProperties = { display: 'block', fontSize: '0.875rem', marginBottom: 4 }
const controlStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, minHeight: 44, padding: '6px 8px', fontSize: '1rem',
}
const legendRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12, margin: '0 0 12px', padding: 0, border: 0 }
const radioRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12 }
// The whole label is what a finger lands on, so it is as tall as the other controls.
const choiceStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44 }
const paragraphListStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' }
const paragraphStyle: CSSProperties = { margin: '0 0 12px', padding: '8px 0', borderTop: '1px solid var(--line)', minWidth: 0 }
const textStyle: CSSProperties = { display: 'block', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.5 }
// A mark is more than a colour: a struck word and an underlined word each also carry a sign of their own.
const removedStyle: CSSProperties = {
  textDecoration: 'line-through', textDecorationThickness: '2px', backgroundColor: 'var(--danger-bg)',
  color: 'var(--danger)', padding: '0 1px',
}
const addedStyle: CSSProperties = {
  textDecoration: 'underline', textDecorationThickness: '2px', backgroundColor: 'var(--ok-bg)',
  color: 'var(--ok)', padding: '0 1px',
}
const signStyle: CSSProperties = { textDecoration: 'none', fontWeight: 700, marginRight: 1 }
const noteStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' }
const buttonStyle: CSSProperties = { minHeight: 44, maxWidth: '100%', padding: '8px 12px', fontSize: '0.9375rem', marginTop: 8 }
const countStyle: CSSProperties = { margin: '0 0 8px', fontSize: '0.875rem', color: 'var(--ink)' }

// A run keeps the spaces of its own side, so the last word of one side carries none: a word struck after it would read
// as one word with it. Two words are always apart in the text, so a space is drawn where two runs would join them.
const ENDS_IN_WORD = /[\p{L}\p{M}\p{N}]$/u
const STARTS_WITH_WORD = /^[\p{L}\p{M}\p{N}]/u
const joined = (before: DiffRun | undefined, next: DiffRun): boolean =>
  before !== undefined && ENDS_IN_WORD.test(before.text) && STARTS_WITH_WORD.test(next.text)

/** The runs of one paragraph, with each mark readable by its shape and its sign, not by its colour alone. */
const Runs = ({ runs }: { runs: readonly DiffRun[] }) => (
  <span className="sheet-text" style={textStyle}>
    {runs.map((run, index) => {
      const gap = joined(runs[index - 1], run) ? ' ' : null
      if (run.change === 'same') return <Fragment key={index}>{gap}<span>{run.text}</span></Fragment>
      const inside = [
        <span key="sign" style={signStyle} aria-hidden="true">{run.change === 'removed' ? '−' : '+'}</span>,
        run.text,
      ]
      return (
        <Fragment key={index}>
          {gap}
          {run.change === 'removed'
            ? <del style={removedStyle}>{inside}</del>
            : <ins style={addedStyle}>{inside}</ins>}
        </Fragment>
      )
    })}
  </span>
)

export interface ComparePanelProps {
  t: T
  store: DraftStore
  draftId: string
  draftTitle: string
  matter: MatterBodyV1
  catalogue: readonly SectionSpec[]
  /**
   * The documents this draft can hold (the workspace's own tabs). A section key names a place inside ONE document:
   * 'facts' is a section of a petition and also of every appeal, so a catalogue of every made document holds several
   * rows with that key. Without this list the picker offers each of them and two children share one key.
   */
  documentIds?: readonly string[]
  /** The section the screen was opened from: when it was revised, the screen opens on it. */
  initialSectionId?: SectionId
  /** Whether the screen is on show. Focus and scrolling wait until it is, and open on a revised section. */
  active?: boolean
  /**
   * Handed one paragraph of a copy: the workspace adds it to the section as a new revision. It may first ask about
   * unsaved words in that section; it then answers false and calls `onTaken` once the paragraph is in (never, if the
   * advocate keeps editing).
   */
  onTakeParagraph(sectionId: SectionId, paragraph: Paragraph, onTaken?: () => void): boolean | void
}

export const ComparePanel = ({
  t, store, draftId, draftTitle, matter, catalogue, documentIds, initialSectionId, active = true, onTakeParagraph,
}: ComparePanelProps) => {
  const fieldId = useId()
  const [copies, setCopies] = useState<CopyView[] | null>(null)
  const [copyError, setCopyError] = useState(false)
  const [sectionId, setSectionId] = useState<SectionId | null>(null)
  const [against, setAgainst] = useState<'revision' | 'copy'>('revision')
  const [revIndex, setRevIndex] = useState<number | null>(null)
  const [copyId, setCopyId] = useState<string | null>(null)
  const [taken, setTaken] = useState(false)

  // Every conflict copy of this draft, read once and again whenever the draft it belongs to changes. A copy that
  // cannot be read is left out, and a store that fails leaves the draft exactly as it was.
  const load = useCallback(async (): Promise<void> => {
    try {
      const records = await store.all()
      const found: CopyView[] = []
      for (const record of conflictCopiesOf({ id: draftId, title: draftTitle }, records)) {
        const read = readMatter(record.body)
        if (read.ok) found.push({ id: record.meta.id, title: record.meta.title, matter: read.matter })
      }
      setCopies(found)
      setCopyError(false)
    } catch {
      setCopies([])
      setCopyError(true)
    }
  }, [store, draftId, draftTitle])

  useEffect(() => {
    void load()
  }, [load])

  // The sections worth comparing: one with a draft of its own, here or in one of the copies, and only from the
  // documents this draft holds. The last part is not a tidying: a section key is unique inside one document, never
  // across the catalogue, so 'facts' can come back from the appeal definitions beside the petition's own.
  const sections = useMemo(() => {
    const shipped = catalogue.length > 0 ? catalogue : SECTION_CATALOGUE
    const held = (spec: SectionSpec): boolean => documentIds === undefined || documentIds.includes(spec.document)
    const hasDraft = (id: SectionId): boolean => (matter.sections[id]?.revisions.length ?? 0) > 0
    return shipped.filter((spec) => held(spec) && (hasDraft(spec.id)
      || (copies ?? []).some((copy) => (copy.matter.sections[spec.id]?.revisions.length ?? 0) > 0)))
  }, [catalogue, documentIds, matter, copies])

  const section = sections.find((spec) => spec.id === sectionId) ?? sections[0]
  // The Compare screen is shown only when a second version exists to stand against the draft: a section with two
  // revisions, or a conflict copy of the draft. With one version alone there is nothing to compare.
  const secondVersion = sections.some((spec) => (matter.sections[spec.id]?.revisions.length ?? 0) > 1)
    || (copies ?? []).length > 0

  // The section the screen opens on when the advocate did not choose one: the named one if it was revised, else
  // the section whose newest revision is the newest of all, and nothing when no section was revised.
  const revisedTarget = useMemo((): { id: SectionId; key: string } | null => {
    const named = initialSectionId === undefined ? undefined
      : sections.find((spec) => spec.id === initialSectionId)
    const revised = sections.flatMap((spec) => {
      const revisions = matter.sections[spec.id]?.revisions ?? []
      if (revisions.length < 2) return []
      const newest = revisions[revisions.length - 1]!
      return [{ id: spec.id, at: newest.createdAt, rev: newest.rev, index: revisions.length }]
    })
    if (named !== undefined && (matter.sections[named.id]?.revisions.length ?? 0) > 1) {
      const newest = revised.find((one) => one.id === named.id)
      if (newest !== undefined) {
        return { id: named.id, key: `${newest.id}:${newest.rev}:${newest.at}:${newest.index}` }
      }
    }
    let latest: { id: SectionId; at: string; rev: number; index: number } | null = null
    for (const one of revised) {
      if (latest === null || one.at > latest.at) latest = one
    }
    return latest === null ? null : { id: latest.id, key: `${latest.id}:${latest.rev}:${latest.at}:${latest.index}` }
  }, [initialSectionId, sections, matter])
  const sectionSelectRef = useRef<HTMLSelectElement>(null)
  const openedKey = useRef<string | null>(null)
  useEffect(() => {
    if (!active || !secondVersion || revisedTarget === null) return
    if (openedKey.current === revisedTarget.key) return
    openedKey.current = revisedTarget.key
    setSectionId(revisedTarget.id)
    setRevIndex(null)
    const picker = sectionSelectRef.current
    if (picker === null) return
    if (typeof picker.scrollIntoView === 'function') picker.scrollIntoView({ block: 'start' })
    picker.focus({ preventScroll: true })
  }, [active, secondVersion, revisedTarget])
  const revisions = useMemo((): SectionRevision[] =>
    section === undefined ? [] : matter.sections[section.id]?.revisions ?? [], [section, matter])
  // The revision on the screen is the one in force, unless the advocate chose another one to look at. The index is
  // found from the end as revisionInForce finds the revision itself, so an old record with two revisions numbered
  // alike lands on the same one the section card reads; a currentRev that names no stored revision falls back to
  // the last revision.
  const inForceRev = section === undefined ? undefined : revisionInForce(matter.sections[section.id])?.rev
  let inForceIndex = -1
  if (inForceRev !== undefined) {
    for (let index = revisions.length - 1; index >= 0; index -= 1) {
      if (revisions[index]?.rev === inForceRev) {
        inForceIndex = index
        break
      }
    }
  }
  const fallbackIndex = inForceIndex >= 0 ? inForceIndex : Math.max(0, revisions.length - 1)
  const shownIndex = revIndex !== null && revIndex > 0 && revIndex < revisions.length ? revIndex : fallbackIndex
  const copy = (copies ?? []).find((one) => one.id === copyId) ?? (copies ?? [])[0]

  const comparison = useMemo((): SectionDiff | null => {
    if (section === undefined) return null
    if (against === 'revision') {
      const after = revisions[shownIndex]
      const before = revisions[shownIndex - 1]
      if (after === undefined || before === undefined) return null
      return compareSections(paragraphTexts(before.paragraphs), paragraphTexts(after.paragraphs))
    }
    if (copy === undefined) return null
    const draftParagraphs = revisionInForce(matter.sections[section.id])?.paragraphs ?? []
    const copyParagraphs = revisionInForce(copy.matter.sections[section.id])?.paragraphs ?? []
    return compareSections(paragraphTexts(draftParagraphs), paragraphTexts(copyParagraphs))
  }, [section, against, revisions, shownIndex, copy, matter])
  const diff: ParagraphDiff[] | null = comparison === null ? null : comparison.paragraphs

  const counts = useMemo((): { added: number; removed: number } => ({
    added: comparison?.addedWords ?? 0,
    removed: comparison?.removedWords ?? 0,
  }), [comparison])

  const copyParagraph = (id: string): Paragraph | undefined => {
    if (copy === undefined || section === undefined) return undefined
    return revisionInForce(copy.matter.sections[section.id])?.paragraphs.find((paragraph) => paragraph.id === id)
  }

  // The texts the draft already holds in the revision in force: the same rule taking a paragraph reads, so a
  // paragraph of the copy the draft already holds is never offered for taking.
  const draftTexts = useMemo((): ReadonlySet<string> => {
    if (section === undefined) return new Set<string>()
    const paragraphs = revisionInForce(matter.sections[section.id])?.paragraphs ?? []
    return new Set(paragraphs.map((paragraph) => paragraph.text))
  }, [section, matter])

  const take = (paragraph: Paragraph): void => {
    if (section === undefined) return
    if (onTakeParagraph(section.id, paragraph, () => setTaken(true)) !== false) setTaken(true)
  }

  if (!secondVersion) return null

  return (
    // No landmark of its own: the panel sits inside the Sections tab, whose cards are the regions of that screen, and a
    // second region beside them would only add a stop to the reader's list of landmarks. The heading names it.
    <section className="card" style={boxStyle}>
      <h2 className="section-title" style={headingStyle}>
        <Icon name="scale" size={18} />
        {word(t, 'compare.heading')}
      </h2>
      <p className="muted" style={hintStyle}>{word(t, 'compare.intro')}</p>

      {sections.length === 0 ? (
        <p className="muted" style={noteStyle}>{word(t, 'compare.no_sections')}</p>
      ) : (
        <>
          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-section`}>
              {word(t, 'compare.section')}
            </label>
            <select
              id={`${fieldId}-section`}
              ref={sectionSelectRef}
              style={controlStyle}
              value={section === undefined ? '' : String(section.id)}
              onChange={(event) => {
                setSectionId(event.target.value as SectionId)
                setRevIndex(null)
                setTaken(false)
              }}
            >
              {sections.map((spec) => (
                <option key={spec.id} value={String(spec.id)}>{titleInLang(t, spec.title)}</option>
              ))}
            </select>
          </div>

          <fieldset style={legendRowStyle}>
            <legend style={labelStyle}>{word(t, 'compare.against')}</legend>
            <div style={radioRowStyle}>
              <label style={choiceStyle}>
                <input
                  type="radio"
                  name={`${fieldId}-against`}
                  checked={against === 'revision'}
                  onChange={() => { setAgainst('revision'); setTaken(false) }}
                />{' '}
                {word(t, 'compare.against_revision')}
              </label>
              {(copies ?? []).length === 0 ? null : (
                <label style={choiceStyle}>
                  <input
                    type="radio"
                    name={`${fieldId}-against`}
                    checked={against === 'copy'}
                    onChange={() => { setAgainst('copy'); setTaken(false) }}
                  />{' '}
                  {word(t, 'compare.against_copy')}
                </label>
              )}
            </div>
          </fieldset>

          {/* The status stays on the screen so a screen reader hears the words put into it. */}
          <div role="status">
            {taken ? <p className="muted" style={noteStyle}>{word(t, 'compare.taken')}</p> : null}
          </div>
          {copyError ? <p className="callout callout--danger" style={noteStyle}>{word(t, 'compare.load_failed')}</p> : null}
          {!copyError && copies !== null && copies.length === 0
            ? <p className="muted" style={noteStyle}>{word(t, 'compare.no_copies')}</p>
            : null}

          {against === 'revision' ? (
            revisions.length < 2 ? (
              <p className="muted" style={noteStyle}>{word(t, 'compare.first_revision')}</p>
            ) : (
              <>
                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor={`${fieldId}-revision`}>
                    {word(t, 'compare.revision')}
                  </label>
                  <select
                    id={`${fieldId}-revision`}
                    style={controlStyle}
                    value={String(shownIndex)}
                    onChange={(event) => { setRevIndex(Number(event.target.value)); setTaken(false) }}
                  >
                    {revisions.map((revision, index) => (
                      <option key={`${revision.rev}-${index}`} value={String(index)} disabled={index === 0}>
                        {word(t, 'compare.revision')} {revision.rev}
                      </option>
                    ))}
                  </select>
                </div>
                {shownIndex === 0 ? (
                  // The revision in force has nothing before it: say so rather than show another pair.
                  <p className="muted" style={noteStyle}>{word(t, 'compare.first_revision')}</p>
                ) : diff === null ? null : (
                  <>
                    <p style={countStyle}>{word(t, 'compare.counts', counts)}</p>
                    <Paragraphs t={t} paragraphs={diff} onTake={null} copyParagraph={copyParagraph} heldTexts={draftTexts} />
                  </>
                )}
              </>
            )
          ) : (
            <>
              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`${fieldId}-copy`}>
                  {word(t, 'compare.copy')}
                </label>
                <select
                  id={`${fieldId}-copy`}
                  style={controlStyle}
                  value={copy === undefined ? '' : copy.id}
                  onChange={(event) => { setCopyId(event.target.value); setTaken(false) }}
                >
                  {(copies ?? []).map((one) => (
                    <option key={one.id} value={one.id}>{one.title}</option>
                  ))}
                </select>
              </div>
              <p className="muted" style={hintStyle}>{word(t, 'compare.copy_stays')}</p>
              {diff === null ? (
                <p className="muted" style={noteStyle}>{word(t, 'compare.no_paragraphs')}</p>
              ) : (
                <>
                  <p style={countStyle}>{word(t, 'compare.counts', counts)}</p>
                  <Paragraphs t={t} paragraphs={diff} onTake={take} copyParagraph={copyParagraph} heldTexts={draftTexts} />
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

interface ParagraphsProps {
  t: T
  paragraphs: readonly ParagraphDiff[]
  /** null on the revision screen: nothing there can be taken into the draft. */
  onTake: ((paragraph: Paragraph) => void) | null
  copyParagraph(id: string): Paragraph | undefined
  /** The texts the draft's revision in force holds, which taking compares by. */
  heldTexts: ReadonlySet<string>
}

const Paragraphs = ({ t, paragraphs, onTake, copyParagraph, heldTexts }: ParagraphsProps) => (
  <ul style={paragraphListStyle}>
    {paragraphs.map((paragraph, index) => {
      const fromCopy = onTake === null ? undefined : copyParagraph(paragraph.id)
      // A paragraph whose very text the draft holds under another place is not taken again: taking it changes
      // nothing, so no button is offered for it.
      const noChange = paragraph.change === 'same'
      const alreadyInDraft = noChange
        || (fromCopy !== undefined && heldTexts.has(fromCopy.text))
      return (
        <li key={`${paragraph.id}-${index}`} style={paragraphStyle}>
          <Runs runs={paragraph.words} />
          {paragraph.moved ? (
            <p className="muted" style={noteStyle}>{word(t, noChange ? 'compare.moved_only' : 'compare.moved')}</p>
          ) : noChange ? <p className="muted" style={noteStyle}>{word(t, 'compare.no_change')}</p> : null}
          {onTake === null || fromCopy === undefined ? null : alreadyInDraft ? (
            <p className="muted" style={noteStyle}>{word(t, 'compare.in_draft')}</p>
          ) : (
            <button type="button" style={buttonStyle} onClick={(event) => {
              // The button gives way to "already in the draft", so its paragraph takes the focus first.
              const row = event.currentTarget.closest('li')
              if (row !== null) { row.tabIndex = -1; row.focus({ preventScroll: true }) }
              onTake(fromCopy)
            }}>
              {word(t, 'compare.take')}
            </button>
          )}
        </li>
      )
    })}
  </ul>
)
