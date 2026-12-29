// S1-9 PANEL: choose a document, see the pages that were not read, hide words for this document, choose a summary or
// a review, then approve exactly the masked pages that will be sent. Closed by default behind one button.
// Contract: ../../contractReading.ts. Everything is a prop: this file masks nothing, sends nothing and keeps no text
// of the document. Every word comes through `t`.
import { CheckedTick, useChecked } from '../matter/CheckedTick'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ChangeEvent, CSSProperties, FC, ReactElement } from 'react'
import type { ReadFailure, ReadDocument, MaskedPage, PlaceRef } from '@arzi/core/reading/contract'
import { MAX_FOCUS_CHARS, MAX_DOCUMENT_BYTES, READING_PART_MAX_BYTES, READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import { planParts } from '@arzi/core/reading/docMask'
import { utf8Bytes } from '@arzi/core/reserve'
import type { MaskMap } from '@arzi/core/masking'
import { previewMask } from '@arzi/core/masking'
import type { ReadingPanelProps } from '../../contractReading'
import type { T } from '../../contractNext'
import { useUiLang } from '../../i18n/language'
import { monthUsedUp, readingPanelSelection, readingShared } from '../../app/useReading'
import { Icon } from '../../ui/Icon'
import { EmptyState } from '../../ui/EmptyState'
import { FileButton } from '../../ui/FileButton'
import { maskFocus } from '../../reading/focusMask'
import type { FocusMask } from '../../reading/focusMask'

const MAX_MB = Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))

const panelStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }

const headRowStyle: CSSProperties = {
  ...panelStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: 12,
  marginBottom: 8,
}

const headingStyle: CSSProperties = { fontSize: 18, margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }

const fieldStyle: CSSProperties = { ...panelStyle, marginBottom: 16 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 14, marginBottom: 4 }

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  // 16px keeps mobile browsers from zooming in when the field takes focus.
  fontSize: 16,
  padding: '10px 12px',
  minHeight: 44,
}

const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 16px',
  fontSize: 16,
  // Long words wrap instead of pushing the page sideways on a narrow screen.
  whiteSpace: 'normal',
}

// A button whose words sit beside an icon: the two line up on the middle of the row.
const iconButtonStyle: CSSProperties = { ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }

const actionRowStyle: CSSProperties = { ...panelStyle, display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 }

const lineStyle: CSSProperties = { ...panelStyle, margin: '0 0 8px', overflowWrap: 'anywhere' }

const hintStyle: CSSProperties = { ...panelStyle, display: 'block', fontSize: 'var(--small-text, 13px)', marginTop: 4, overflowWrap: 'anywhere' }

const alertStyle: CSSProperties = { ...lineStyle, fontWeight: 600 }

const loadingStyle: CSSProperties = { ...lineStyle, minHeight: 20, minWidth: 0 }

const listStyle: CSSProperties = { ...panelStyle, listStyle: 'none', margin: '8px 0 0', padding: 0 }

const hiddenItemStyle: CSSProperties = {
  ...panelStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  margin: '0 0 8px',
}

const wordStyle: CSSProperties = { ...panelStyle, overflowWrap: 'anywhere' }

const regionStyle: CSSProperties = {
  ...panelStyle,
  padding: '8px 12px',
  marginBottom: 16,
}

const regionHeadingStyle: CSSProperties = { fontSize: 16, margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }

const pageItemStyle: CSSProperties = { ...panelStyle, margin: '0 0 12px' }

const pageLabelStyle: CSSProperties = { fontSize: 14, fontWeight: 600, margin: '0 0 4px' }

// Masked text keeps its line breaks and wraps inside the panel: a long masked name must not widen the page.
const maskedTextStyle: CSSProperties = {
  ...panelStyle,
  margin: 0,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}

/** One number list in the catalogue: "2", "2 and 9", "2, 9 and 12". The comma is a separator, not a word. */
const numberList = (t: T, numbers: readonly number[]): string => {
  const words = numbers.map(String)
  if (words.length === 0) return ''
  const last = words[words.length - 1] ?? ''
  const head = words.slice(0, -1)
  if (head.length === 0) return last
  return t('reading.list.pair', { first: head.join(', '), second: last })
}

/** "Page 2", "Pages 2 and 9", "Para 12", "Paras 12 and 13". */
const placesText = (t: T, refs: readonly PlaceRef[]): string => {
  const pages = refs.filter((ref) => ref.kind === 'page').map((ref) => ref.n)
  const paras = refs.filter((ref) => ref.kind === 'para').map((ref) => ref.n)
  const parts: string[] = []
  if (pages.length > 0) {
    parts.push(
      pages.length === 1
        ? t('reading.place.page_one', { n: pages[0] ?? 0 })
        : t('reading.place.page_many', { list: numberList(t, pages) }),
    )
  }
  if (paras.length > 0) {
    parts.push(
      paras.length === 1
        ? t('reading.place.para_one', { n: paras[0] ?? 0 })
        : t('reading.place.para_many', { list: numberList(t, paras) }),
    )
  }
  const first = parts[0] ?? ''
  const second = parts[1]
  return second === undefined ? first : t('reading.list.pair', { first, second })
}

/** One place on its own, for the heading of a masked page. */
const placeText = (t: T, ref: PlaceRef): string =>
  ref.kind === 'page' ? t('reading.place.page_one', { n: ref.n }) : t('reading.place.para_one', { n: ref.n })

type NumberWarning = 'phone' | 'aadhaar_like'
const NUMBER_WARNINGS: readonly NumberWarning[] = ['phone', 'aadhaar_like']
const EMPTY_MASK_MAP: MaskMap = { entries: [] }

/**
 * The two numbers the masker only reports, with the places each stands at. The masked page text is read with the
 * register's real map, hidden words included, so the end of a hidden landline is reported too; the digits are never
 * repeated.
 */
const numberWarningsIn = (pages: readonly MaskedPage[],
  map: MaskMap = EMPTY_MASK_MAP): { kind: NumberWarning; refs: PlaceRef[] }[] => {
  const refsBy: Record<NumberWarning, PlaceRef[]> = { phone: [], aadhaar_like: [] }
  for (const page of pages) {
    for (const kind of previewMask(page.text, map).warnings) {
      if (!refsBy[kind].some((ref) => ref.kind === page.ref.kind && ref.n === page.ref.n)) refsBy[kind].push(page.ref)
    }
  }
  return NUMBER_WARNINGS.filter((kind) => refsBy[kind].length > 0).map((kind) => ({ kind, refs: refsBy[kind] }))
}

/** The first day of the next month after the relay's month key, written in the screen's language. Null when the key is
 *  not a month at all. The count turns at 00:00 UTC on that day, which is half past five in the morning in India. */
const nextMonthStart = (month: string | null, lang: 'en' | 'hi'): string | null => {
  if (month === null) return null
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (match === null) return null
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  if (!Number.isInteger(year) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) return null
  const next = new Date(Date.UTC(year, monthNumber, 1))
  if (Number.isNaN(next.getTime())) return null
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(next)
  } catch {
    return null
  }
}

/** One plain sentence for a file that could not be read at all. An unknown reason reads as a damaged file. */
const failureText = (t: T, reason: ReadFailure, pageCount: number | null, maxPages: number): string => {
  switch (reason) {
    case 'password':
      return t('reading.error.password')
    case 'damaged':
      return t('reading.error.damaged')
    case 'too_large':
      return t('reading.error.too_large', { size: MAX_MB })
    case 'too_many_pages':
      return pageCount === null
        ? t('reading.error.too_many_pages_no_count')
        : t('reading.error.too_many_pages', { pages: pageCount, max: maxPages })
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

interface Failure { reason: ReadFailure; pageCount: number | null }
interface Shown { pages: MaskedPage[]; unmaskedHits: string[]; surnameWords?: string[]; maskMap?: MaskMap }

// The panel masks nothing: it shows what the hook masked. The preview also carries the surnames that still stand
// alone (the hook's own list) and the map it was masked with, so its number warnings read hidden words too; the panel
// reads those extra fields here rather than widening the contract's shape.
const surnamesIn = (shown: Shown | null): string[] =>
  shown === null || !Array.isArray(shown.surnameWords) ? [] : shown.surnameWords.filter((one) => typeof one === 'string' && one !== '')

/** Two previews of the same pages, warnings and map: what was shown still describes what is sent. */
const sameShown = (a: Shown | null, b: Shown | null): boolean => {
  if (a === null || b === null) return a === b
  return JSON.stringify({ pages: a.pages, unmaskedHits: a.unmaskedHits, surnames: surnamesIn(a),
    map: a.maskMap ?? null }) === JSON.stringify({ pages: b.pages, unmaskedHits: b.unmaskedHits,
    surnames: surnamesIn(b), map: b.maskMap ?? null })
}

// Final design check, item 8: in the Brief the "Read a document" button sits in one column with "Check what will be
// sent", 8 px under it, so the caller may draw the button and let the panel draw only its open card.
export const ReadingToggleButton: FC<{ t: T; onToggle(): void }> = ({ t, onToggle }) => {
  const ref = useRef<HTMLButtonElement>(null)
  // Closing the panel takes its button away: this one, drawn in its place, takes the focus.
  useEffect(() => {
    if (!closedByKeyboardOrClick) return
    closedByKeyboardOrClick = false
    ref.current?.focus()
  }, [])
  return (
    <button type="button" ref={ref} style={buttonStyle} aria-expanded={false} onClick={onToggle}>
      {t('reading.open')}
    </button>
  )
}

// Set by "Close this panel" and read once by the button that comes back, which the caller may draw outside the panel.
let closedByKeyboardOrClick = false


// The hook's own preview takes the first paper's extended mask map as a third argument and the other texts of the
// request (second paper, focus) as a fourth, so the second paper and the focus are masked from the same map the send
// uses. The contract's prop names two arguments; the panel reads the extra ones here.
type ChainedPreview = (doc: ReadDocument, docHidden: string[], baseMap?: MaskMap,
  extraTexts?: readonly string[], retry?: () => void) =>
  { pages: MaskedPage[]; unmaskedHits: string[]; surnameWords?: string[]; maskMap?: MaskMap; held?: boolean }

const pageTexts = (doc: ReadDocument | null): string[] =>
  doc === null ? [] : doc.pages.map((page) => (typeof page.text === 'string' ? page.text : ''))

/** The two previews as they would be sent: the second paper is chained from the first paper's masked map. Every text
 *  of the request (both papers, the focus) goes through the guard in the same preview. */
const previewPair = (preview: ReadingPanelProps['preview'], doc: ReadDocument, docHidden: string[],
  task: 'summary' | 'review', refDoc: ReadDocument | null, focus = '', retry?: () => void):
  { shown: Shown; refShown: Shown | null; held: boolean } => {
  const chained = preview as ChainedPreview
  const asked = task === 'summary' ? focus.trim() : ''
  const extra = [...(task === 'review' && refDoc !== null ? pageTexts(refDoc) : []),
    ...(asked === '' ? [] : [asked])]
  const main = extra.length === 0
    ? chained(doc, docHidden, undefined, undefined, retry)
    : chained(doc, docHidden, undefined, extra, retry)
  // Held for the name questions card: the panel keeps what it showed and waits for the answer to rerun it.
  if (main.held === true) return { shown: main, refShown: null, held: true }
  if (task !== 'review' || refDoc === null) return { shown: main, refShown: null, held: false }
  const ref = chained(refDoc, docHidden, main.maskMap, extra, retry)
  if (ref.held === true) return { shown: main, refShown: null, held: true }
  return { shown: main, refShown: ref, held: false }
}

export function ReadingPanel({
  t,
  open,
  onToggle,
  maxPages,
  readFile,
  preview,
  onHeld,
  onRun,
  busy,
  hideToggle = false,
}: ReadingPanelProps & { hideToggle?: boolean; onHeld?: () => void }): ReactElement {
  const ids = {
    heading: useId(),
    file: useId(),
    fileHint: useId(),
    refFile: useId(),
    word: useId(),
    wordHint: useId(),
    task: useId(),
    focus: useId(),
    focusHint: useId(),
    sent: useId(),
  }
  const [doc, setDoc] = useState<ReadDocument | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [reading, setReading] = useState(false)
  const [chosenName, setChosenName] = useState<string | null>(null)
  // Decision 10: the optional second paper, only under Review. Its text stays in this panel's memory like the first's.
  const [refDoc, setRefDoc] = useState<ReadDocument | null>(null)
  const [refFailure, setRefFailure] = useState<Failure | null>(null)
  const [refReading, setRefReading] = useState(false)
  const [refChosenName, setRefChosenName] = useState<string | null>(null)
  const [refShown, setRefShown] = useState<Shown | null>(null)
  // Bumped for every pick of a second paper, so a read that finishes after Cancel or a return to Summary is dropped.
  const refPick = useRef(0)
  const [word, setWord] = useState('')
  const [focus, setFocus] = useState('')
  const [docHidden, setDocHidden] = useState<string[]>([])
  const [task, setTask] = useState<'summary' | 'review'>('summary')
  // What the preview showed for the state it was shown in. Any change to the file, the hidden words or the task drops
  // it, so Confirm can only send pages the advocate has actually seen. Both papers are previewed and dropped together.
  const [shown, setShown] = useState<Shown | null>(null)
  // Bumped every time the shown preview is dropped, so a tick given to one preview never counts for a later one that
  // happens to read the same.
  const [shownRev, setShownRev] = useState(0)
  const sentRef = useRef<HTMLElement | null>(null)
  const lang = useUiLang()
  const shared = useSyncExternalStore(readingShared.subscribe, readingShared.get)
  const monthSpent = monthUsedUp(shared)
  const resetsOn = monthSpent ? nextMonthStart(shared.month, lang) : null
  const seenRepreview = useRef(shared.repreview)

  const waiting = busy || reading || refReading

  // True while a preview press is waiting on the name questions card and its answer has rerun it. A guard that adds
  // hidden words to the paper changes the preview prop once; the preview is made again then, so it stays on screen.
  const pendingAnswer = useRef(false)
  const dropShown = (): void => {
    pendingAnswer.current = false
    setShown(null)
    setRefShown(null)
    setShownRev((was) => was + 1)
  }

  const showPreviewRef = useRef<() => void>(() => undefined)
  const retryAfterAnswer = (): void => {
    showPreviewRef.current()
    pendingAnswer.current = true
  }
  const onHeldRef = useRef(onHeld)
  onHeldRef.current = onHeld
  const applyPair = (pair: { shown: Shown; refShown: Shown | null; held: boolean }): void => {
    if (pair.held) {
      onHeldRef.current?.()
      return
    }
    setShown(pair.shown)
    setRefShown(pair.refShown)
  }

  const refBlocked = task === 'review' && refFailure !== null && refDoc === null
  // The hook's Try again rebuilds a failed run from the papers, task and hidden words held here now, never from the
  // stale request it kept (the focus text included). Published on every change of the selection and cleared when
  // this panel goes away.
  useEffect(() => {
    // A paper still being read holds the retry too: its pick has already replaced what was confirmed.
    const selection = { doc, docHidden, task, refDoc, refPending: reading || refReading, refFailed: refFailure !== null,
      focus: task === 'summary' ? focus.trim() : '' }
    readingPanelSelection.show(selection)
    return () => {
      readingPanelSelection.clear(selection)
    }
  }, [doc, docHidden, task, refDoc, focus, reading, refReading, refFailure])

  // A new preview function means the register or the text changed: what was shown and ticked no longer counts.
  // One just made again after a card answer is made again here, with the words the paper now holds.
  // When the paper itself was updated while the preview was being made (the guard adding a hidden word), the preview
  // prop changes in the same update as the preview it made: that preview is made once more and kept when it reads the
  // same, or replaced by the new guarded text with its tick cleared.
  const prevPreview = useRef(preview)
  const prevShown = useRef<Shown | null>(null)
  const prevRefShown = useRef<Shown | null>(null)
  useEffect(() => {
    const sameUpdate = prevPreview.current !== preview
      && (prevShown.current !== shown || prevRefShown.current !== refShown)
    if (sameUpdate && doc !== null) {
      if (shown !== null || refShown !== null) {
        pendingAnswer.current = false
        setShownRev((was) => was + 1)
        const pair = previewPair(preview, doc, docHidden, task, refDoc, focus, retryAfterAnswer)
        if (!pair.held && !(sameShown(pair.shown, shown) && sameShown(pair.refShown, refShown))) applyPair(pair)
        return
      }
    }
    setShown(null)
    setRefShown(null)
    setShownRev((was) => was + 1)
    if (pendingAnswer.current) {
      pendingAnswer.current = false
      showPreviewRef.current()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview])
  // What the last commit held, so the effect above tells a prop change made together with a preview from one made later.
  useEffect(() => {
    prevPreview.current = preview
    prevShown.current = shown
    prevRefShown.current = refShown
  })

  // The hook asks for a new preview when Try again would send text that was not the one previewed and ticked.
  useEffect(() => {
    if (shared.repreview === seenRepreview.current) return
    seenRepreview.current = shared.repreview
    if (doc === null || !open) return
    setShownRev((was) => was + 1)
    const pair = previewPair(preview, doc, docHidden, task, refDoc, focus, retryAfterAnswer)
    applyPair(pair)
  }, [shared.repreview, doc, docHidden, open, preview, task, refDoc, focus])

  // Opening takes away the button that was pressed, so the panel's own Close takes the focus.
  const closeRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    // The button that was pressed is gone by now, so the page body holds the focus. A panel that opens by itself takes
    // no focus from a box the advocate is typing in.
    const held = document.activeElement
    if (open && !wasOpen.current && (held === null || held === document.body)) closeRef.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])

  // The preview region takes focus when it opens, so a keyboard user reads what will be sent before Confirm.
  useEffect(() => {
    if (shown !== null) sentRef.current?.focus()
  }, [shown])

  const unread: readonly PlaceRef[] = doc === null ? [] : doc.pages.filter((page) => page.status !== 'read').map((page) => page.ref)
  const refUnread: readonly PlaceRef[] = refDoc === null ? []
    : refDoc.pages.filter((page) => page.status !== 'read').map((page) => page.ref)
  const overLimit = doc !== null && doc.pages.length > maxPages
  const refOverLimit = task === 'review' && refDoc !== null && refDoc.pages.length > maxPages
  // A second paper that was chosen and could not be read is not the same as no second paper: Preview and Confirm
  // wait until the advocate replaces it or removes it, so a Review never quietly drops the paper they meant to compare.
  // The second paper's masked text over the comparison cap is refused before the tick, with the same key the client uses.
  const refChars = refShown === null ? 0 : refShown.pages.reduce((total, page) => total + page.text.length, 0)
  const refBytes = refShown === null ? 0 : refShown.pages.reduce((total, page) => total + utf8Bytes(page.text), 0)
  // The client plans the first paper with the caps less the reference, and blames the reference when the first
  // paper fits on its own but not beside it. The panel shows that same refusal at preview time.
  const refTooLong = refShown !== null
    && (refChars > READING_REFERENCE_MAX_CHARS || refBytes > READING_PART_MAX_BYTES
      || (shown !== null
        && !planParts(shown.pages, READING_PART_MAX_CHARS - refChars, READING_PART_MAX_BYTES - refBytes).ok
        && planParts(shown.pages, READING_PART_MAX_CHARS, READING_PART_MAX_BYTES).ok))
  const unmaskedWords = [...(shown?.unmaskedHits ?? []), ...(refShown?.unmaskedHits ?? [])]
  const nothingToSend = (shown !== null && shown.pages.length === 0) || (refShown !== null && refShown.pages.length === 0)
  // One tick covers both papers: the short names and the numbers of the second paper are listed with the first's.
  const surnames = [...new Set([...surnamesIn(shown), ...surnamesIn(refShown)])]
  const warningPages = [...(shown?.pages ?? []), ...(refShown?.pages ?? [])]
  const numberWarnings = numberWarningsIn(warningPages, refShown?.maskMap ?? shown?.maskMap ?? EMPTY_MASK_MAP)
  // A document whose failed run was the last one may be tried again on the last unit of the month, with a new tick.
  const retrySame = shared.retryDoc !== null && shared.retryDoc === doc
  // The focus as it will go out, masked with the preview's own map and read through the full result: its doubtful
  // words, visible name parts and number warnings are shown with the pages and need the same tick.
  const focusText = focus.trim()
  const previewMap = refShown?.maskMap ?? shown?.maskMap
  let focusMaskResult: FocusMask | null = null
  if (task === 'summary' && focusText !== '' && previewMap !== undefined) {
    try {
      focusMaskResult = maskFocus(focusText, previewMap)
    } catch {
      focusMaskResult = null
    }
  }
  const shownFocus = focusMaskResult?.masked ?? null
  const focusDoubtful = focusMaskResult?.doubtful ?? []
  const focusVisible = focusMaskResult?.visibleParts ?? []
  const focusWarnings = focusMaskResult?.warnings ?? []
  const focusUnmasked = focusMaskResult?.unmaskedHits ?? []
  const focusTooLong = focusMaskResult?.tooLong === true
  const focusWarned = focusDoubtful.length + focusVisible.length + focusWarnings.length > 0
  const shownUnmasked = [...unmaskedWords, ...focusUnmasked]
  const stillUnmasked = shownUnmasked.length > 0
  const checked = useChecked(shown === null || (surnames.length + numberWarnings.length === 0 && !focusWarned) ? null
    : JSON.stringify([task, surnames, numberWarnings, shown.pages, refShown === null ? null : refShown.pages, shownRev,
      focusText, shownFocus, focusDoubtful, focusVisible, focusWarnings]))
  const refReady = task !== 'review' || refDoc === null || refShown !== null
  const canConfirm = doc !== null && shown !== null && refReady && !refBlocked && !stillUnmasked && !nothingToSend
    && !overLimit && !refOverLimit && !refTooLong && !focusTooLong && !waiting && (!monthSpent || retrySame)
    && !checked.waits

  const pickFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0] ?? null
    // Clear the field so the same file can be chosen again after it is hidden or edited.
    event.target.value = ''
    if (chosen === null) return
    setChosenName(chosen.name)
    setFailure(null)
    setDoc(null)
    dropShown()
    setDocHidden([])
    // A new main paper drops the second paper chosen for the old one (TX L2): the comparison must be chosen again.
    clearRef()
    setReading(true)
    void readFile(chosen)
      .then((outcome) => {
        setReading(false)
        if (outcome.ok) {
          setDoc(outcome.doc)
          return
        }
        setFailure({ reason: outcome.reason, pageCount: outcome.pageCount ?? null })
      })
      // A reader that throws is a file this panel cannot read, never a broken panel.
      .catch(() => {
        setReading(false)
        setFailure({ reason: 'damaged', pageCount: null })
      })
  }

  // The optional second paper, read with the same reader and the same page limit as the first. Its text never leaves
  // this panel until the one Confirm, and is dropped with it.
  const pickRefFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0] ?? null
    event.target.value = ''
    if (chosen === null) return
    const pick = refPick.current + 1
    refPick.current = pick
    setRefChosenName(chosen.name)
    setRefFailure(null)
    setRefDoc(null)
    dropShown()
    setRefReading(true)
    void readFile(chosen)
      .then((outcome) => {
        if (refPick.current !== pick) return
        setRefReading(false)
        if (outcome.ok) {
          setRefDoc(outcome.doc)
          return
        }
        setRefFailure({ reason: outcome.reason, pageCount: outcome.pageCount ?? null })
      })
      .catch(() => {
        if (refPick.current !== pick) return
        setRefReading(false)
        setRefFailure({ reason: 'damaged', pageCount: null })
      })
  }

  // Forgets the second paper: another task, or Cancel. A read still under way is dropped when it finishes.
  const clearRef = (): void => {
    refPick.current += 1
    setRefDoc(null)
    setRefChosenName(null)
    setRefFailure(null)
    setRefReading(false)
    setRefShown(null)
  }

  // Explicitly drops the second paper (a failed pick included): what was shown no longer counts.
  const removeRef = (): void => {
    clearRef()
    dropShown()
  }

  const hideWord = (): void => {
    const next = word.trim()
    if (next === '') return
    setDocHidden((was) => (was.includes(next) ? was : [...was, next]))
    setWord('')
    dropShown()
  }

  const unhideWord = (gone: string): void => {
    setDocHidden((was) => was.filter((one) => one !== gone))
    dropShown()
  }

  const chooseTask = (next: 'summary' | 'review'): void => {
    setTask(next)
    dropShown()
    // The second paper belongs to Review alone: going back to Summary drops it.
    if (next !== 'review') clearRef()
  }

  const showPreview = (): void => {
    if (doc === null || refBlocked) return
    // The retry runs this same press once the name questions card is answered (Hide or Leave).
    const pair = previewPair(preview, doc, docHidden, task, refDoc, focus, retryAfterAnswer)
    applyPair(pair)
  }
  showPreviewRef.current = showPreview

  // One press hides every surname the preview listed, in either paper. The masker takes them as the document's own
  // hidden words, so the pages are masked again and shown at once: the advocate sees exactly what would now be sent.
  const hideSurnames = (): void => {
    if (doc === null || shown === null) return
    const next = [...docHidden]
    for (const one of surnames) if (!next.includes(one)) next.push(one)
    setDocHidden(next)
    setShownRev((was) => was + 1)
    const pair = previewPair(preview, doc, next, task, refDoc, focus, retryAfterAnswer)
    applyPair(pair)
  }

  const confirm = (): void => {
    if (!canConfirm || doc === null) return
    onRun({ doc, docHidden, task, ...(task === 'summary' && focusText !== '' ? { focus: focusText } : {}),
      ...(task === 'review' && refDoc !== null ? { refDoc } : {}) })
  }

  const cancel = (): void => {
    setDoc(null)
    setFailure(null)
    setDocHidden([])
    setWord('')
    setFocus('')
    setTask('summary')
    setChosenName(null)
    clearRef()
    dropShown()
  }

  if (!open) {
    // The Brief draws the button itself, in the column under "Check what will be sent"; the panel stays mounted.
    return hideToggle ? <></> : <ReadingToggleButton t={t} onToggle={onToggle} />
  }

  return (
    <section className="card" style={{ ...panelStyle, padding: 16 }} aria-labelledby={ids.heading}>
      <div style={headRowStyle}>
        <h2 style={headingStyle} className="section-title" id={ids.heading}>
          <Icon name="file-text" size={18} />
          {t('reading.heading')}
        </h2>
        <button type="button" ref={closeRef} style={buttonStyle} aria-expanded={true}
          onClick={() => { closedByKeyboardOrClick = true; onToggle() }}>
          {t('reading.close')}
        </button>
      </div>
      <p style={lineStyle}>{t('reading.intro')}</p>

      <div style={fieldStyle}>
        <FileButton
          id={ids.file}
          label={t('reading.file')}
          chosen={chosenName ?? t('design_h.file.none')}
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          disabled={waiting}
          onChange={pickFile}
        />
        <span id={ids.fileHint} style={hintStyle}>
          {t('reading.file_hint', { pages: maxPages, size: MAX_MB })}
        </span>
      </div>

      {reading ? (
        <p role="status" className="skeleton" style={loadingStyle}>
          <span className="visually-hidden">{t('reading.reading')}</span>
        </p>
      ) : null}

      {failure !== null ? (
        <p role="alert" className="callout callout--danger" style={alertStyle}>
          {failureText(t, failure.reason, failure.pageCount, maxPages)}
        </p>
      ) : null}

      {doc !== null ? (
        <>
          {unread.length > 0 ? (
            <p className="callout callout--warn" style={lineStyle}>
              {t(unread.length === 1 ? 'reading.unread' : 'reading.unread_many', { places: placesText(t, unread) })}
            </p>
          ) : null}
          {overLimit ? (
            <p className="callout callout--danger" style={alertStyle}>{t('reading.over_limit', { pages: doc.pages.length, max: maxPages })}</p>
          ) : null}

          <div style={fieldStyle} role="group" aria-labelledby={ids.task}>
            <span style={labelStyle} id={ids.task}>
              {t('reading.task.label')}
            </span>
            <span style={actionRowStyle}>
              <button
                type="button"
                style={buttonStyle}
                aria-pressed={task === 'summary'}
                disabled={waiting}
                onClick={() => chooseTask('summary')}
              >
                {t('reading.task.summary')}
              </button>
              <button
                type="button"
                style={buttonStyle}
                aria-pressed={task === 'review'}
                disabled={waiting}
                onClick={() => chooseTask('review')}
              >
                {t('reading.task.review')}
              </button>
            </span>
            <p style={hintStyle}>{t(task === 'summary' ? 'reading.task.summary_hint' : 'reading.task.review_hint')}</p>
          </div>

          {task === 'summary' ? (
            <div style={fieldStyle}>
              <label style={labelStyle} htmlFor={ids.focus}>
                {t('reading.focus_label')}
              </label>
              <textarea
                id={ids.focus}
                style={controlStyle}
                rows={2}
                maxLength={MAX_FOCUS_CHARS}
                value={focus}
                aria-describedby={ids.focusHint}
                disabled={waiting}
                onChange={(event) => {
                  setFocus(event.target.value)
                  // A changed focus is no longer the one shown and ticked: Preview must be opened again.
                  if (shown !== null || refShown !== null) dropShown()
                }}
              />
              <span id={ids.focusHint} style={hintStyle}>
                {t('reading.focus_hint', { max: MAX_FOCUS_CHARS })}
              </span>
            </div>
          ) : null}

          {task === 'review' ? (
            <div style={fieldStyle}>
              <FileButton
                id={ids.refFile}
                label={t('reading.reference_label')}
                chosen={refChosenName ?? t('design_h.file.none')}
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                disabled={waiting}
                onChange={pickRefFile}
              />
              {refReading ? (
                <p role="status" className="skeleton" style={loadingStyle}>
                  <span className="visually-hidden">{t('reading.reading')}</span>
                </p>
              ) : null}
              {refFailure !== null ? (
                <p role="alert" className="callout callout--danger" style={alertStyle}>
                  {failureText(t, refFailure.reason, refFailure.pageCount, maxPages)}
                </p>
              ) : null}
              {refBlocked ? (
                <p role="alert" className="callout callout--danger" style={alertStyle}>
                  {t('reading.reference_failed_block')}
                </p>
              ) : null}
              {refChosenName !== null ? (
                <div style={actionRowStyle}>
                  <button type="button" style={buttonStyle} disabled={waiting} onClick={removeRef}>
                    {t('reading.reference_remove')}
                  </button>
                </div>
              ) : null}
              {refDoc !== null ? (
                <>
                  {refUnread.length > 0 ? (
                    <p className="callout callout--warn" style={lineStyle}>
                      {t(refUnread.length === 1 ? 'reading.unread' : 'reading.unread_many', { places: placesText(t, refUnread) })}
                    </p>
                  ) : null}
                  {refOverLimit ? (
                    <p className="callout callout--danger" style={alertStyle}>
                      {t('reading.over_limit', { pages: refDoc.pages.length, max: maxPages })}
                    </p>
                  ) : null}
                  {refTooLong ? (
                    <p role="alert" className="callout callout--danger" style={alertStyle}>
                      {t('reading.error.reference_too_long')}
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={ids.word}>
              {t('reading.hide_word')}
            </label>
            <input
              id={ids.word}
              type="text"
              style={controlStyle}
              value={word}
              aria-describedby={ids.wordHint}
              disabled={waiting}
              onChange={(event) => setWord(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  hideWord()
                }
              }}
            />
            <span id={ids.wordHint} style={hintStyle}>
              {t('reading.hide_hint')}
            </span>
            <div style={actionRowStyle}>
              <button type="button" style={buttonStyle} disabled={waiting} onClick={hideWord}>
                {t('reading.hide_it')}
              </button>
            </div>
            {docHidden.length > 0 ? (
              <ul style={listStyle} aria-label={t('reading.hidden_heading')}>
                {docHidden.map((one) => (
                  <li style={hiddenItemStyle} key={one}>
                    <span style={wordStyle}>{one}</span>
                    <button
                      type="button"
                      style={buttonStyle}
                      disabled={waiting}
                      aria-label={`${t('reading.hide_remove')} ${one}`}
                      onClick={() => unhideWord(one)}
                    >
                      {t('reading.hide_remove')}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div style={fieldStyle}>
            <button type="button" style={buttonStyle} disabled={waiting || refBlocked} onClick={showPreview}>
              {t('reading.preview')}
            </button>
            <p style={hintStyle}>{t('reading.preview_hint')}</p>
          </div>

          {shown !== null ? (
            <section className="callout" style={regionStyle} aria-labelledby={ids.sent} tabIndex={-1} ref={sentRef}>
              <h3 className="section-title" style={regionHeadingStyle} id={ids.sent}>
                <Icon name="inbox" size={18} />
                {t('reading.what_is_sent')}
              </h3>
              {stillUnmasked ? (
                <p className="callout callout--warn" style={alertStyle}>{t('reading.unmasked', { words: shownUnmasked.join(', ') })}</p>
              ) : null}
              {surnames.length > 0 ? (
                <div className="callout callout--warn" style={regionStyle} role="group" aria-label={t('reading.surname_heading')}>
                  <p style={alertStyle}>{t('reading.surname_warn', { words: surnames.join(', ') })}</p>
                  <button type="button" style={buttonStyle} disabled={waiting} onClick={hideSurnames}>
                    {t('reading.surname_hide_all')}
                  </button>
                </div>
              ) : null}
              {numberWarnings.length > 0 ? (
                <div className="callout callout--warn" style={regionStyle} role="group" aria-label={t('reading.number_warning_heading')}>
                  <ul style={listStyle}>
                    {numberWarnings.map(({ kind, refs }) => (
                      <li style={lineStyle} key={kind}>
                        {t(kind === 'phone' ? 'reading.number_warning.phone' : 'reading.number_warning.aadhaar_like',
                          { places: placesText(t, refs) })}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {focusTooLong ? (
                <p role="alert" className="callout callout--danger" style={alertStyle}>{t('reading.error.focus_too_long')}</p>
              ) : null}
              {shownFocus !== null ? (
                <div>
                  <p style={pageLabelStyle}>{t('reading.focus_preview')}</p>
                  <p style={maskedTextStyle}>{shownFocus}</p>
                  {focusDoubtful.length > 0 ? (
                    <p className="callout callout--warn" style={lineStyle}>
                      {t('reading.focus_warn.doubtful', { words: focusDoubtful.join(', ') })}
                    </p>
                  ) : null}
                  {focusVisible.length > 0 ? (
                    <p className="callout callout--warn" style={lineStyle}>
                      {t('reading.focus_warn.visible', { words: focusVisible.join(', ') })}
                    </p>
                  ) : null}
                  {focusWarnings.length > 0 ? (
                    <ul className="callout callout--warn" aria-label={t('masking.warnings_label')} style={listStyle}>
                      {focusWarnings.map((kind) => (
                        <li style={lineStyle} key={kind}>
                          {t(kind === 'phone' ? 'reading.focus_warn.phone' : 'reading.focus_warn.aadhaar_like')}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              {shown.pages.length === 0 ? (
                <EmptyState icon="inbox" text={t('reading.preview_empty')} />
              ) : (
                <ul style={listStyle}>
                  {shown.pages.map((page) => (
                    <li style={pageItemStyle} key={`${page.ref.kind}-${page.ref.n}`}>
                      <p style={pageLabelStyle}>{placeText(t, page.ref)}</p>
                      <p style={maskedTextStyle}>{page.text}</p>
                    </li>
                  ))}
                </ul>
              )}
              {refShown !== null ? (
                <>
                  <h4 style={{ ...regionHeadingStyle, marginTop: 16 }}>{t('reading.reference_preview')}</h4>
                  {refShown.pages.length === 0 ? (
                    <EmptyState icon="inbox" text={t('reading.preview_empty')} />
                  ) : (
                    <ul style={listStyle}>
                      {refShown.pages.map((page) => (
                        <li style={pageItemStyle} key={`ref-${page.ref.kind}-${page.ref.n}`}>
                          <p style={pageLabelStyle}>{placeText(t, page.ref)}</p>
                          <p style={maskedTextStyle}>{page.text}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : null}
              {/* Every preview of pages that will be sent says what is not hidden by itself: names not in the
                  register, addresses and numbers. */}
              <p style={lineStyle}>{t('reading.number_warning_help')}</p>
            </section>
          ) : (
            <p style={hintStyle}>{t('reading.not_previewed')}</p>
          )}

          {monthSpent ? (
            <p role="status" className="callout callout--warn" style={lineStyle}>
              {resetsOn === null
                ? t('reading.month_used_up_no_date')
                : t('reading.month_used_up', { date: resetsOn })}
            </p>
          ) : null}
          <CheckedTick state={checked} t={t} disabled={waiting} />
          <div style={actionRowStyle}>
            <button type="button" style={iconButtonStyle} disabled={!canConfirm}
              onClick={() => { sentRef.current?.focus({ preventScroll: true }); confirm() }}>
              <Icon name="check" size={18} />
              {busy ? t('reading.working') : t('reading.confirm')}
            </button>
            <button type="button" style={buttonStyle} disabled={busy} onClick={cancel}>
              {t('reading.cancel')}
            </button>
          </div>
        </>
      ) : null}
    </section>
  )
}
