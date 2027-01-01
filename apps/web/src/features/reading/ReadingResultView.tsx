// S1-10 RESULT VIEW. Contract: ../../contractReading.ts.
// What the advocate sees after a document was read: the pages not read at the top, then every result in the record
// (the summary or review first, the follow-up answers after it) under its own name. A point whose quote was found on
// its page is listed under its heading with the place and the quote; a point that failed the check is listed apart,
// under "Not found in the document", and never among the good ones. Then the follow-up box with the questions left,
// and Copy and Download.
// Nothing here decides anything: every action is a prop, every word comes through `t`, and the two lists never mix.
// Colour alone never carries a meaning: the bad list has its own named region and its own heading.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { FC, FormEvent } from 'react'
import type { PlaceRef, PointHeading, ReadingPoint, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingStopped } from '@arzi/core/limits'
import { notAssessedHeadings, readingNoteText } from '@arzi/core/reading/readingResult'
import type { DescribePlaces, ReadingResultViewProps } from '../../contractReading';
import { useUiLang } from '../../i18n/language';
import { indiaDateText } from '../../i18n/indiaDate';
import { indiaTimeText } from '../../i18n/indiaTimeText';
import { CheckedTick, useChecked } from '../matter/CheckedTick';
import { warningKeys } from '../matter/MaskPreview';
import { askFlow } from './askFlow';
import { readingShared } from '../../app/useReading';
import { useReportUnsaved } from '../../app/unsavedEdits';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/EmptyState';

// The order the headings print in: the summary headings, then the review headings, then the answer of a follow-up. A
// point whose heading is not one of these (only a damaged stored result can carry one) prints under the last name, so
// no point is ever dropped from the screen.
const HEADING_ORDER: readonly PointHeading[] = ['ratio', 'facts', 'issues', 'findings', 'order', 'admitted', 'denied',
  'unanswered', 'contradiction', 'missing_document', 'citation_to_check', 'answer']
const OTHER_HEADING = 'reading_result.heading.other'
const headingKey = (heading: string): string =>
  HEADING_ORDER.includes(heading as PointHeading) ? `reading_result.heading.${heading}` : OTHER_HEADING

const ALL_HEADINGS: readonly string[] = [...HEADING_ORDER, 'other']
// The six headings a review answers under, in the order they print. In a review result every one of them stands, and
// a heading with no point says so in one muted line, so a silent category never looks like a checked one.
const REVIEW_HEADINGS: readonly PointHeading[] = ['admitted', 'denied', 'unanswered', 'contradiction',
  'missing_document', 'citation_to_check']

// ---- Places ----
// The numbers of a list of places in one kind, smallest first, once each: "4 and 9", "4, 9 and 12".
const placeNumbers = (t: ReadingResultViewProps['t'], numbers: readonly number[]): string => {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b)
  const last = sorted[sorted.length - 1]
  if (last === undefined) return ''
  const front = sorted.slice(0, -1).map(String)
  return front.length === 0 ? String(last) : `${front.join(', ')} ${t('reading_result.and')} ${last}`
}

const joinParts = (t: ReadingResultViewProps['t'], parts: readonly string[]): string => {
  if (parts.length === 0) return ''
  const first = parts[0] ?? ''
  if (parts.length === 1) return first
  const last = parts[parts.length - 1] ?? ''
  return `${parts.slice(0, -1).join(', ')} ${t('reading_result.and')} ${last}`
}

// The places of one kind, smallest first, once each: a repeated place is named once, and one place after that is
// named in the singular ("page 4", not "pages 4").
const kindPlaces = (refs: readonly PlaceRef[], kind: 'page' | 'para'): number[] =>
  [...new Set(refs.filter((ref) => ref.kind === kind).map((ref) => ref.n))].sort((a, b) => a - b)

const kindWord = (t: ReadingResultViewProps['t'], kind: 'page' | 'para', numbers: readonly number[]): string => {
  const one = numbers[0]
  if (numbers.length === 1 && one !== undefined) return t(`reading_result.place.${kind}_one`, { n: one })
  return t(`reading_result.place.${kind}_many`, { numbers: placeNumbers(t, numbers) })
}

/** Where the points stand, in the words of the catalogue: "page 4 and page 9" becomes "pages 4 and 9". */
export const describePlaces: DescribePlaces = (t, refs) => {
  if (refs.length === 0) return ''
  const parts: string[] = []
  const pages = kindPlaces(refs, 'page')
  const paras = kindPlaces(refs, 'para')
  if (pages.length > 0) parts.push(kindWord(t, 'page', pages))
  if (paras.length > 0) parts.push(kindWord(t, 'para', paras))
  return joinParts(t, parts)
}

// The places a "looked at" line names, once each: one place reads in the singular in Hindi ("पृष्ठ 5 देखा गया").
const placeCount = (refs: readonly PlaceRef[]): number =>
  kindPlaces(refs, 'page').length + kindPlaces(refs, 'para').length
const lookedAtLine = (t: ReadingResultViewProps['t'], refs: readonly PlaceRef[]): string =>
  t(placeCount(refs) === 1 ? 'reading_result.looked_at_one' : 'reading_result.looked_at',
    { places: describePlaces(t, refs) })

/** The line at the top: "Pages 4 and 9 were not read", or the place words when pages and paragraphs are mixed. */
const describeUnread = (t: ReadingResultViewProps['t'], refs: readonly PlaceRef[]): string => {
  const [only] = refs
  if (only === undefined) return ''
  if (refs.length === 1) return t(`reading_result.unread_one_${only.kind}`, { n: only.n })
  const one = placeCount(refs) === 1
  if (refs.every((ref) => ref.kind === 'page'))
    return t(one ? 'reading_result.unread_one' : 'reading_result.unread',
      { numbers: placeNumbers(t, refs.map((ref) => ref.n)) })
  return t(one ? 'reading_result.unread_places_one' : 'reading_result.unread_places', { places: describePlaces(t, refs) })
}

// ---- The text that Copy and Download carry ----
// One writer, readingNoteText in core (S1-5): the caution first, the file name, the pages not read, then every point
// with its place and quote and, apart, the points not found. The headings of that text are the catalogue's words in
// the interface language. Copy sends exactly the text the Word note holds, so the two can never disagree; the
// follow-up answers stay on the screen and in the record.
export const readingNoteOf = (name: string, result: ReadingResult, lang: Parameters<typeof readingNoteText>[2]): string =>
  readingNoteText(name, result, lang)

// The pages the document did not give: the same list in every result, so the first result names them once.
const unreadOf = (result: ReadingResult): PlaceRef[] => {
  const seen = new Set<string>()
  const refs: PlaceRef[] = []
  for (const ref of result.unread) {
    const key = `${ref.kind}:${ref.n}`
    if (seen.has(key)) continue
    seen.add(key)
    refs.push(ref)
  }
  return refs
}

// PLAN3 3b: the time a stopped reading may go on, in India time, in the form the sentence expects (midnight as
// आधी रात को). Null when the value is not a usable instant.
const istTimeText = (untilMs: number, lang: 'en' | 'hi'): string | null =>
  indiaTimeText(untilMs, lang);
// The date from which a day-limited reading may go on, on the clock in India.
const istDateText = (untilMs: number, lang: 'en' | 'hi'): string | null => indiaDateText(untilMs, lang);

// ---- The screen ----
// Request more from a stopped reading asks for a note as the allowance banner does: the relay keeps one open request
// and a new request replaces its note. At most 200 whole code points, so an emoji is one character.
const NOTE_MAX = 200
const clampNote = (text: string): string => {
  const points = [...text]
  return points.length > NOTE_MAX ? points.slice(0, NOTE_MAX).join('') : text
}
// A count from the record, made safe: a number that is not a count of questions is damaged (null). A damaged count on
// either side then means no questions left, never an open box.
const followUpCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
const remainingOf = (followUps: { used: unknown; limit: unknown }): number => {
  const limit = followUpCount(followUps.limit)
  const used = followUpCount(followUps.used)
  if (limit === null || used === null) return 0
  return Math.max(0, limit - used)
}

// A reading result that has just arrived is brought into view once, with the focus on its heading, so the advocate
// lands on the result after Confirm and send. A result already on the draft is never scrolled to again, a new result
// under the same record (a follow-up answer or a Go on result) is a new arrival, and nothing moves while an input, a
// textarea or an editable box has the focus (the advocate is typing somewhere): the move then waits and is remembered
// only once it has happened.
const NEW_RESULT_WINDOW_MS = 30_000
const ANNOUNCED_LIMIT = 64
// A remembered result stays remembered until its arrival window has passed, even after it has been evicted from the
// current set: an evicted key moves to `retired` and is dropped only once its window ends.
const announced = new Map<string, number>()
const retired = new Map<string, number>()
// The number of results last seen on each record id, so an answer appended later counts as a fresh arrival.
const seenResultCounts = new Map<string, number>()
const pruneAnnounced = (map: Map<string, number>, now: number): void => {
  for (const [key, until] of map) if (until <= now) map.delete(key)
}
const isAnnounced = (key: string): boolean => announced.has(key) || retired.has(key)
const rememberAnnounced = (key: string): void => {
  const now = Date.now()
  pruneAnnounced(announced, now)
  pruneAnnounced(retired, now)
  announced.set(key, now + NEW_RESULT_WINDOW_MS)
  while (announced.size > ANNOUNCED_LIMIT) {
    const oldest = announced.entries().next().value
    if (oldest === undefined) break
    announced.delete(oldest[0])
    retired.set(oldest[0], oldest[1])
  }
}
const typingNow = (): boolean => {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return false
  if (active.isContentEditable) return true
  if (active.closest('[contenteditable]:not([contenteditable="false"])') !== null) return true
  return active.tagName === 'INPUT' || active.tagName === 'TEXTAREA'
}

const pageStyle = { boxSizing: 'border-box' as const, maxWidth: '100%', minWidth: 0 }
const sectionStyle = { ...pageStyle, marginBottom: 20 }
const headingStyle = { fontSize: '1rem', margin: '0 0 6px' }
// A section heading with its icon on the same line.
const headingRowStyle = { ...headingStyle, display: 'flex', alignItems: 'center', gap: 6 }
const subHeadingStyle = { fontSize: '0.875rem', margin: '10px 0 4px' }
const lineStyle = { ...pageStyle, margin: '0 0 6px', overflowWrap: 'anywhere' as const }
const controlStyle = { boxSizing: 'border-box' as const, display: 'block', width: '100%', maxWidth: 420, minWidth: 0,
  minHeight: 44, padding: '8px 10px', fontSize: '1rem' }
const buttonStyle = { boxSizing: 'border-box' as const, display: 'inline-block', maxWidth: '100%', minHeight: 44,
  padding: '10px 16px', fontSize: '1rem', marginRight: 8, marginTop: 4 }
// A button whose words sit beside an icon: the two line up on the middle of the row.
const iconButtonStyle = { ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }
const listStyle = { ...pageStyle, listStyle: 'none' as const, margin: 0, padding: 0 }
const itemStyle = { ...pageStyle, margin: '0 0 12px', padding: 0 }
const quoteStyle = { ...pageStyle, margin: '2px 0 0', paddingLeft: 12, borderLeft: '3px solid var(--line)',
  overflowWrap: 'anywhere' as const }
const noteStyle = { ...pageStyle, margin: '0 0 10px', fontStyle: 'italic' as const, overflowWrap: 'anywhere' as const }
// The block of a question that waits for the advocate's choice: its own named region, never a colour alone.
const regionStyle = { ...pageStyle, padding: '8px 12px', margin: '0 0 12px' }
// A dubious word of a question: marked beside the question as it would go out, never hidden by itself.
const doubtfulStyle = { ...pageStyle, margin: '0 0 6px', fontWeight: 600 as const, overflowWrap: 'anywhere' as const }
const askTextStyle = { ...pageStyle, margin: '0 0 8px', padding: '8px 10px', whiteSpace: 'pre-wrap' as const,
  overflowWrap: 'anywhere' as const }
const foldedStyle = { ...pageStyle, margin: '0 0 8px' }
const earlierStyle = { ...pageStyle, margin: '0 0 10px', fontWeight: 600 as const, overflowWrap: 'anywhere' as const }

// Decision 10: the place and quote a review point names in the second paper, in their own line and block quote under
// the point's own. The contract keeps the two together (both or neither), so a damaged point draws neither.
const ReferenceQuote: FC<{ t: ReadingResultViewProps['t']; point: ReadingPoint }> = ({ t, point }) => {
  if (point.refAt === undefined || point.refQuote === undefined) return null
  return (
    <>
      <p className="muted" style={lineStyle}>
        {t('reading_result.reference_place', { places: describePlaces(t, [point.refAt]) })}
      </p>
      <blockquote className="sheet-text" style={quoteStyle}>{point.refQuote}</blockquote>
    </>
  )
}

const ResultPoints: FC<{ t: ReadingResultViewProps['t']; points: readonly ReadingPoint[]; review?: boolean;
  notAssessed?: readonly PointHeading[]; notFound?: readonly ReadingPoint[] }> = (
  { t, points, review = false, notAssessed = [], notFound = [] }) => (
  <>
    {ALL_HEADINGS.map((heading) => {
      const ofHeading = points.filter((point) => headingKey(point.heading) === `reading_result.heading.${heading}`)
      const emptyReview = review && REVIEW_HEADINGS.includes(heading as PointHeading)
      if (ofHeading.length === 0 && !emptyReview) return null
      // A heading a cut-off answer never reached says so: it was not checked, which is not the same as empty.
      // One whose only points failed the quote check says where they are.
      const lineKey = notAssessed.includes(heading as PointHeading) ? 'reading_result.heading_not_assessed'
        : notFound.some((point) => point.heading === heading) ? 'reading_result.heading_failed'
          : 'reading_result.heading_empty'
      return (
        <div key={heading}>
          <h4 className="section-title" style={subHeadingStyle}>{t(`reading_result.heading.${heading}`)}</h4>
          {ofHeading.length === 0 ? (
            <p className="muted" style={lineStyle}>{t(lineKey)}</p>
          ) : (
            <ul style={listStyle}>
              {ofHeading.map((point, index) => (
                <li key={`${heading}-${index}`} style={itemStyle}>
                  <p className="sheet-text" style={lineStyle}>{point.text}</p>
                  <p className="muted" style={lineStyle}>{describePlaces(t, [point.ref])}</p>
                  <p className="muted" style={lineStyle}>{t('reading_result.quote')}</p>
                  <blockquote className="sheet-text" style={quoteStyle}>{point.quote}</blockquote>
                  <ReferenceQuote t={t} point={point} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )
    })}
  </>
)

export const ReadingResultView: FC<ReadingResultViewProps & {
  /** PLAN3 3b: Go on sends only the missing parts of a reading a limit stopped. */
  onGoOn?(result: ReadingResult): void
  /** PLAN3 3c: ask the administrator for more of the limit that stopped this reading. */
  onRequestMore?(stop: ReadingStopped, note: string): void
  /** The state of the last Request more from this reading: none, sending, sent or failed. */
  moreRequest?: 'none' | 'sending' | 'sent' | 'failed'
  /** The clock the Go on time is read against; the caller passes it, a test its own. */
  nowMs?: number
  /** The day a Request more was sent, shown once sent; null when none was sent here. */
  moreSentOn?: string | null
}> = ({ t, record, warnAt, busy, onAsk, onCopy, onDownload, onGoOn, onRequestMore, moreRequest = 'none', nowMs,
  moreSentOn = null }) => {
  const questionId = useId()
  const noteId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const lang = useUiLang()
  const [question, setQuestion] = useState('')
  // The question that was taken last, until its answer is there.
  const askedNow = useRef<{ text: string; results: number; going: boolean; back: boolean } | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  // Once the request is sent the note box closes and the typed note is let go: there is nothing left to send.
  useEffect(() => {
    if (moreRequest === 'sent') {
      setNoteOpen(false)
      setNote('')
    }
  }, [moreRequest])
  // A result that has just arrived is shown once: its heading is scrolled into view and takes the focus. A result
  // already on the draft, a re-render of one, and one that arrives while the advocate is typing leave the view and the
  // focus where they are.
  useEffect(() => {
    const { id, createdAt, results } = record
    const key = `${id}:${createdAt}:${results.length}`
    // A follow-up answer is appended to a record made long ago: a record whose results have grown since it was last
    // seen carries a fresh arrival whatever its creation time.
    const seen = seenResultCounts.get(id)
    seenResultCounts.set(id, results.length)
    const grew = seen !== undefined && results.length > seen
    if (results.length === 0 || isAnnounced(key)) return
    const at = Date.parse(createdAt)
    // Only a time inside the last window counts as a fresh arrival: a future time (clock skew or a damaged value)
    // is not a just-arrived result and must not take the focus when a draft is opened.
    const inWindow = (): boolean => {
      if (grew) return true
      const elapsed = Date.now() - at
      return elapsed >= 0 && elapsed <= NEW_RESULT_WINDOW_MS
    }
    if (!Number.isFinite(at) || !inWindow()) return
    let stopped = false
    let observer: MutationObserver | null = null
    const move = (): boolean => {
      if (stopped) return true
      // The arrival window can pass while the move waits; a result that waited that long is left where it is.
      if (!inWindow()) return true
      const heading = headingRef.current
      if (heading === null) {
        rememberAnnounced(key)
        return true
      }
      // Nothing moves while the advocate is typing somewhere, and the arrival stays pending: it is remembered only
      // once the move has happened, so a retry that fires while an input has focus does not use it up.
      if (typingNow()) return false
      // A result that arrives while its step pane is hidden is not focusable and cannot be scrolled to; the move
      // waits until the heading is shown, so the result is not lost.
      if (heading.closest('[hidden]') !== null) return false
      rememberAnnounced(key)
      if (typeof heading.scrollIntoView === 'function') heading.scrollIntoView({ block: 'start' })
      heading.focus()
      // The page lands on a whole pixel: a heading whose top falls between two pixels is otherwise scrolled a fraction
      // of a pixel past the top edge, and its first line is cut by that fraction. It goes back down to the pixel above.
      const top = typeof heading.getBoundingClientRect === 'function' ? heading.getBoundingClientRect().top : 0
      if (top < 0 && top > -1) {
        try {
          window.scrollTo(0, Math.floor(window.scrollY + top))
        } catch {
          // A browser that will not scroll keeps the heading where scrollIntoView put it.
        }
      }
      return true
    }
    if (move()) return
    const stopWaiting = (): void => {
      observer?.disconnect()
      observer = null
      document.removeEventListener('focusout', onLeave, true)
    }
    // Leaving an input is not an attribute change, so the observer alone never wakes when the advocate moves on.
    function onLeave(): void {
      if (!move()) return
      stopWaiting()
    }
    observer = new MutationObserver(() => {
      if (!move()) return
      stopWaiting()
    })
    observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class'] })
    document.addEventListener('focusout', onLeave, true)
    return () => {
      stopped = true
      stopWaiting()
    }
  }, [record])
  // The one question that waits for the advocate's choice, and the text of the last one as it went out. Both belong
  // to this reading by its id, so a second reading of the same draft never shows them.
  const flow = useSyncExternalStore(askFlow.subscribe, askFlow.get)
  const pendingAsk = flow.pendingFor === record.id ? flow.pending : null
  const onItsWay = flow.asking?.recordId === record.id ? flow.asking.question : null
  const sentQuestion = flow.sentFor === record.id ? flow.sent : null
  const shared = useSyncExternalStore(readingShared.subscribe, readingShared.get)
  const pendingVisible = pendingAsk?.visibleParts ?? []
  const pendingWarnings = pendingAsk?.warnings ?? []
  const pendingPages = pendingAsk?.pages ?? []
  const pendingNeedsTick = pendingAsk !== null
    && (pendingVisible.length + pendingWarnings.length + pendingPages.length > 0 || pendingAsk.forceTick === true)
  // The tick is for exactly this waiting question, with its visible parts, number warnings and pages: any change asks
  // again.
  const pendingChecked = useChecked(
    pendingAsk === null || !pendingNeedsTick ? null
      : JSON.stringify([flow.seq, pendingAsk.masked, pendingVisible, pendingWarnings, pendingPages,
        pendingAsk.forceTick === true]),
  )

  const results = record.results
  const first = results[0]
  const unread = first === undefined ? [] : unreadOf(first)
  const remaining = remainingOf(record.followUps)
  const asked = question.trim()
  // A question typed in the follow-up box and not sent is unsaved words: Reloading must not drop it unseen. It is
  // kept nowhere until it is sent, so Save changes is not offered and Discard clears the box. Only the Reload of the
  // new-version line asks about it (reloadOnly), and it is reported under this reading's own id.
  useReportUnsaved(`question:reading:${record.id}`, asked === '' ? null : {
    save: () => false,
    discard: () => setQuestion(''),
    label: t('reading_result.follow_up'),
    blocked: t('stagesix_unsaved.question_unsent'),
    reloadOnly: true,
  })
  // The note typed for a Request more, or one on its way, is asked about by the Reload of the new-version line too.
  useReportUnsaved(`note:reading:${record.id}`, note.trim() === '' && moreRequest !== 'sending' ? null : {
    save: () => false,
    discard: () => { setNote(''); setNoteOpen(false) },
    label: t('reading.stopped_note_label'),
    blocked: t('frame.new_version.unsent_request'),
    reloadOnly: true,
  })
  const askDisabled = busy || remaining <= 0 || asked === '' || pendingAsk !== null
  const downloadResult = first

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (askDisabled) return
    // A question refused before it was taken stays in the box, so nothing typed is lost.
    // It is remembered all the same: one held for the name questions goes once they are answered, and leaves the box then.
    if (onAsk(asked, record.id) !== false) setQuestion('')
    askedNow.current = { text: asked, results: results.length, going: false, back: false }
  }

  // A question that was taken stands in the box again while its preview waits, so it can be reworded, and when it
  // brought no answer (the call failed). It leaves the box while it is on its way; another question that is sent once
  // more by Try again leaves the box alone. Words typed since are never
  // replaced, and a box the advocate cleared stays clear.
  useEffect(() => {
    const own = askedNow.current
    if (own === null) return
    const answered = results.slice(own.results).some((result) => result.question === own.text)
    if (answered) askedNow.current = null
    if (answered || onItsWay === own.text) {
      own.going = true
      if (question !== own.text) return
      own.back = false
      setQuestion('')
    } else if ((pendingAsk !== null || own.going) && !own.back) {
      own.going = true
      own.back = true
      if (question === '') setQuestion(own.text)
    }
  }, [onItsWay, pendingAsk, results, question])

  return (
    <div className="reading-result" style={pageStyle}>
      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${questionId}-heading`}>
        <h2 className="section-title" style={headingRowStyle} id={`${questionId}-heading`} ref={headingRef} tabIndex={-1}>
          <Icon name="file-text" size={18} />
          {t('reading_result.heading')}
        </h2>
        <p className="muted" style={noteStyle}>{t('reading_result.ai_note')}</p>
        {shared.failed ? (
          <p role="status" className="badge badge--warn" style={earlierStyle}>{t('reading.earlier_result')}</p>
        ) : null}
        <p style={lineStyle}>
          {t('reading_result.document')}: {record.name}
        </p>
        {first?.stopped === undefined ? null : (
          <section className="callout callout--warn" style={regionStyle} aria-label={t('reading.stopped', {
            limit: t(`reading.limit.${first.stopped.limit}`), done: first.stopped.partsDone, of: first.stopped.of,
          })}>
            <p style={lineStyle}>
              {t('reading.stopped', {
                limit: t(`reading.limit.${first.stopped.limit}`),
                done: first.stopped.partsDone,
                of: first.stopped.of,
              })}
            </p>
            {first.stopped.untilMs === null
              ? (
                <>
                  <p style={lineStyle}>{t('reading.stopped_ask_admin')}</p>
                  {/* PLAN3 3c: while the hook still holds the run, Go on is offered under the administrator line,
                      worded so it is clear it works once the administrator has renewed it. */}
                  {onGoOn === undefined ? null : (
                    <button type="button" style={buttonStyle} disabled={busy}
                      onClick={() => onGoOn(first)}>
                      {t('reading.stopped_go_on_admin')}
                    </button>
                  )}
                </>
              )
              : (nowMs ?? Date.now()) >= first.stopped.untilMs
                // PLAN3 3c: Go on only while the hook still holds the stopped run; after a reload or another
                // document read since, one plain line says to choose the document again and it starts afresh.
                ? (onGoOn === undefined
                  ? <p style={lineStyle}>{t('reading.stopped_again')}</p>
                  : (
                    <button type="button" style={buttonStyle} disabled={busy}
                      onClick={() => onGoOn(first)}>
                      {t('reading.stopped_go_on')}
                    </button>
                  ))
                : (
                  <p style={lineStyle}>
                    {first.stopped.limit === 'day_dollars' || first.stopped.limit === 'day_drafts'
                      ? t('reading.stopped_from', {
                        date: istDateText(first.stopped.untilMs, lang) ?? '',
                      })
                      : t('reading.stopped_until', {
                        time: istTimeText(first.stopped.untilMs, lang) ?? '',
                      })}
                  </p>
                )}
            {onRequestMore === undefined || first.stopped.limit === 'hour_dollars' ? null : (
              <>
                {noteOpen || moreRequest === 'sending' || moreRequest === 'failed' ? (
                  <div>
                    <label style={lineStyle} htmlFor={noteId}>{t('reading.stopped_note_label')}</label>
                    <textarea
                      id={noteId}
                      style={controlStyle}
                      rows={2}
                      value={note}
                      disabled={moreRequest === 'sending'}
                      aria-describedby={`${noteId}-count ${noteId}-hint`}
                      onChange={(event) => { setNote(clampNote(event.target.value)) }}
                    />
                    <p id={`${noteId}-count`} className="muted" style={lineStyle}>
                      {t('reading.stopped_note_count', { count: [...note].length, max: NOTE_MAX })}
                    </p>
                    <p id={`${noteId}-hint`} className="muted" style={lineStyle}>{t('reading.stopped_note_hint')}</p>
                    {moreRequest === 'failed' ? (
                      <p role="alert" className="callout callout--warn" style={lineStyle}>
                        {t('reading.stopped_more_failed')}
                      </p>
                    ) : null}
                    <button type="button" style={buttonStyle} disabled={busy || moreRequest === 'sending'}
                      onClick={() => onRequestMore(first.stopped!, note)}>
                      {t('reading.stopped_more_send')}
                    </button>
                  </div>
                ) : (
                  <button type="button" style={buttonStyle} disabled={busy}
                    onClick={() => { setNoteOpen(true) }}>
                    {t('reading.stopped_request_more')}
                  </button>
                )}
              </>
            )}
            {moreSentOn === null ? null : (
              <p role="status" style={lineStyle}>{t('reading.stopped_more_sent', { date: moreSentOn })}</p>
            )}
          </section>
        )}
        {unread.length > 0 ? <p style={lineStyle}>{describeUnread(t, unread)}</p> : null}
        {/* The top pair carries the summary or review. With an answer on the screen it says so, in its own line, and
            both buttons point at that line, so nobody copies the summary believing it is the answer. */}
        {results.length > 1 ? (
          <p style={lineStyle} id={`${questionId}-summary-pair`}>{t('reading_result.summary_pair')}</p>
        ) : null}
        <div>
          <button
            type="button"
            style={iconButtonStyle}
            disabled={busy || downloadResult === undefined}
            {...(results.length > 1 ? { 'aria-describedby': `${questionId}-summary-pair` } : {})}
            onClick={() => {
              if (downloadResult !== undefined) onCopy(readingNoteOf(record.name, downloadResult, lang))
            }}
          >
            <Icon name="copy" size={18} />
            {t('reading_result.copy')}
          </button>
          <button
            type="button"
            style={iconButtonStyle}
            disabled={busy || downloadResult === undefined}
            {...(results.length > 1 ? { 'aria-describedby': `${questionId}-summary-pair` } : {})}
            onClick={() => {
              if (downloadResult !== undefined) onDownload(downloadResult)
            }}
          >
            <Icon name="file-down" size={18} />
            {t('reading_result.download')}
          </button>
        </div>
      </section>

      {results.length === 0 ? <EmptyState icon="inbox" text={t('reading_result.no_points')} /> : null}

      {results.map((result, resultIndex) => (
        <section key={`${result.task}-${resultIndex}`} className="sheet" style={sectionStyle}
          aria-label={result.question === null ? t(`reading_result.kind.${result.task}`)
            : t('reading_result.your_question', { question: result.question })}>
          <h3 className="section-title" style={headingRowStyle}>
            <Icon name={result.task === 'summary' ? 'file-text' : 'scale'} size={18} />
            {t(`reading_result.kind.${result.task}`)}
          </h3>
          {result.question !== null ? (
            <>
              <p style={lineStyle}>{t('reading_result.your_question', { question: result.question })}</p>
              {shared.sentQuestions[`${record.id}:${resultIndex}`] !== undefined ? (
                <details style={foldedStyle}>
                  <summary style={{ minHeight: 44, lineHeight: '44px' }}>{t('reading.question_sent_folded')}</summary>
                  <p className="callout" style={askTextStyle}>{shared.sentQuestions[`${record.id}:${resultIndex}`]}</p>
                </details>
              ) : null}
            </>
          ) : null}
          {result.lookedAt !== null && result.lookedAt.length > 0 ? (
            <p className="muted" style={lineStyle}>{lookedAtLine(t, result.lookedAt)}</p>
          ) : null}
          {(result as ReadingResult & { joinHeld?: boolean }).joinHeld === true ? (
            <p className="callout callout--warn" style={lineStyle}>{t('reading_result.join_held')}</p>
          ) : (result as ReadingResult & { incomplete?: boolean }).incomplete === true
            && (result as ReadingResult).stopped === undefined ? (
            <p className="callout callout--warn" style={lineStyle}>{t('reading_result.incomplete')}</p>
          ) : null}
          {result.leftOut !== undefined && result.leftOut.length > 0 ? (
            <p style={lineStyle}>{t('reading_result.hindi_left_out', { places: describePlaces(t, result.leftOut) })}</p>
          ) : null}
          {result.task === 'review' && result.stopped !== undefined ? (
            <p className="callout callout--warn" style={lineStyle}>
              {t(result.stopped.of === 1 ? 'reading_result.stopped_review_one' : 'reading_result.stopped_review',
                { done: result.stopped.partsDone, of: result.stopped.of })}
            </p>
          ) : null}

          <section style={sectionStyle} aria-label={t('reading_result.points')}>
            <h3 className="section-title" style={headingRowStyle}>
              <Icon name="list" size={18} />
              {t('reading_result.points')}
            </h3>
            {result.points.length === 0 && result.task !== 'review'
              ? <EmptyState icon="list" text={t('reading_result.no_points')} />
              : <ResultPoints t={t} points={result.points} review={result.task === 'review'}
                notFound={result.notFound} notAssessed={notAssessedHeadings(result)} />}
          </section>

          {result.notFound.length > 0 ? (
            <section style={sectionStyle} aria-label={t('reading_result.not_found')}>
              <h3 className="section-title" style={headingRowStyle}>
                <Icon name="circle-x" size={18} />
                {t('reading_result.not_found')}
              </h3>
              <ul style={listStyle}>
                {result.notFound.map((point, index) => (
                  <li key={`not-found-${index}`} style={itemStyle}>
                    <p className="sheet-text" style={lineStyle}>{point.text}</p>
                    <p className="muted" style={lineStyle}>{describePlaces(t, [point.ref])}</p>
                    <p className="muted" style={lineStyle}>{t('reading_result.quote')}</p>
                    <blockquote className="sheet-text" style={quoteStyle}>{point.quote}</blockquote>
                    <ReferenceQuote t={t} point={point} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Every answer keeps its own Copy and Word note, with its own question in the text. The summary's two
              buttons stay above, and this answer is never replaced by the summary in the clipboard or the file. */}
          <div>
            <button
              type="button"
              style={iconButtonStyle}
              disabled={busy}
              aria-label={`${t('reading_result.copy_this')}: ${t(`reading_result.kind.${result.task}`)}`}
              onClick={() => {
                onCopy(readingNoteOf(record.name, result, lang))
              }}
            >
              <Icon name="copy" size={18} />
              {t('reading_result.copy_this')}
            </button>
            <button
              type="button"
              style={iconButtonStyle}
              disabled={busy}
              aria-label={`${t('reading_result.download_this')}: ${t(`reading_result.kind.${result.task}`)}`}
              onClick={() => {
                onDownload(result)
              }}
            >
              <Icon name="file-down" size={18} />
              {t('reading_result.download_this')}
            </button>
          </div>
        </section>
      ))}

      <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={`${questionId}-ask-heading`}>
        <h3 className="section-title" style={headingRowStyle} id={`${questionId}-ask-heading`}>
          <Icon name="plus" size={18} />
          {t('reading_result.follow_up')}
        </h3>
        {sentQuestion !== null ? (
          <p style={askTextStyle} className="callout callout--info" role="status">
            {t('reading_result.asked_as_sent', { question: sentQuestion })}
          </p>
        ) : null}
        {pendingAsk !== null ? (
          <section className="callout" style={regionStyle} aria-label={t('reading_result.ask_preview')}>
            <p style={lineStyle}>{t('reading_result.ask_preview')}</p>
            <p className="callout" style={askTextStyle}>{pendingAsk.masked}</p>
            {pendingPages.length > 0 ? (
              <div>
                <p style={lineStyle}>{lookedAtLine(t, pendingPages.map((page) => page.ref))}</p>
                {pendingPages.map((page) => (
                  <p key={`${page.ref.kind}-${page.ref.n}`} className="callout" style={askTextStyle}>{page.text}</p>
                ))}
              </div>
            ) : null}
            {pendingAsk.doubtful.length > 0 ? (
              <p className="callout callout--warn" style={doubtfulStyle}>{t('reading_result.ask_doubtful', { words: pendingAsk.doubtful.join(', ') })}</p>
            ) : null}
            {pendingVisible.length > 0 ? (
              <p className="callout callout--warn" style={doubtfulStyle}>
                {pendingVisible.length === 1
                  ? t('reading_result.ask_visible_one', { word: pendingVisible[0] ?? '' })
                  : t('reading_result.ask_visible_many', { words: pendingVisible.join(', ') })}
              </p>
            ) : null}
            {pendingWarnings.length > 0 ? (
              <ul className="callout callout--warn" aria-label={t('masking.warnings_label')} style={{ ...lineStyle, paddingLeft: 20 }}>
                {pendingWarnings.map((kind) => <li key={kind}>{t(warningKeys[kind])}</li>)}
              </ul>
            ) : null}
            {pendingNeedsTick ? (
              <CheckedTick state={pendingChecked} t={t} disabled={busy} />
            ) : null}
            <div>
              {pendingAsk.doubtful.length > 0 ? (
                <button type="button" style={buttonStyle} disabled={busy || pendingChecked.waits}
                  onClick={() => askFlow.choose('hide')}>
                  {t('reading_result.ask_hide_send')}
                </button>
              ) : null}
              <button type="button" style={buttonStyle} disabled={busy || pendingChecked.waits}
                onClick={() => askFlow.choose('send')}>
                {t('reading_result.ask_send')}
              </button>
              <button type="button" style={buttonStyle} disabled={busy} onClick={() => askFlow.choose('cancel')}>
                {t('reading_result.ask_cancel')}
              </button>
            </div>
          </section>
        ) : null}
        <form onSubmit={submit} noValidate>
          <label style={lineStyle} htmlFor={questionId}>
            {t('reading_result.question')}
          </label>
          <textarea
            id={questionId}
            style={controlStyle}
            rows={2}
            value={question}
            disabled={busy || remaining <= 0}
            onChange={(event) => {
              setQuestion(event.target.value)
              // A changed question drops the waiting preview and its tick; the advocate asks again for the new text.
              if (pendingAsk !== null) askFlow.choose('cancel')
            }}
          />
          <div>
            <button type="submit" style={iconButtonStyle} disabled={askDisabled}>
              <Icon name="check" size={18} />
              {t('reading_result.ask')}
            </button>
          </div>
        </form>
        {remaining > 0 && remaining <= warnAt ? (
          <p role="status" className="badge badge--warn" style={lineStyle}>{t('reading_result.few_left', { count: remaining })}</p>
        ) : null}
        {remaining > warnAt ? (
          <p className="muted" style={lineStyle}>
            {remaining === 1 ? t('reading_result.left_one') : t('reading_result.left', { count: remaining })}
          </p>
        ) : null}
        {remaining <= 0 ? <p className="muted" style={lineStyle}>{t('reading_result.no_left')}</p> : null}
        {busy ? (
          <p role="status" className="skeleton" style={{ ...lineStyle, minHeight: 20, minWidth: 0 }}>
            <span className="visually-hidden">{t('reading_result.busy')}</span>
          </p>
        ) : null}
      </section>
    </div>
  )
}
