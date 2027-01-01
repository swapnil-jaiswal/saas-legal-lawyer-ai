// The case diary panel of one draft (piece S4A-4, the screen half). Closed by default: a saved screenshot and every
// existing browser test that walks the Entry tab sees exactly what it saw before, and the panel opens on a press.
//
// The panel owns nothing. The entries arrive from the workspace, which holds them in the matter body and saves them
// with the autosave the draft already has; every change leaves through onAdd, onChange, onRemove or onUndo with the
// values the advocate typed. The draft's own next date and note arrive as `legacy` and are drawn as a first row with
// no inputs at all, so nothing here can rewrite the meta's stored values.
//
// Words come from the stream's own catalogue pair (caseDiaryMessages.ts, caseDiaryMessagesHi.ts) through useUiLang, so
// the panel reads in English or Hindi with the rest of the screen. Every control needs a keyboard, a finger at phone
// width and a read aloud name: dates are date boxes, which the Hindi by sound switch never touches, and the order note,
// the court line and the to do line are text areas, which it does (the switch listens to text areas only).
//
// The panel says, in one line, that the entries stay in the advocate's own Drive with the draft and are never sent to
// the service or printed in the Word file, because that is what the stream promises. It names no fee, no limitation
// date and no rule of law.
import { useEffect, useId, useRef, useState } from 'react'
import { screenDate } from '@arzi/core/screenDate';
import type { CSSProperties } from 'react'
import { DIARY_NOTE_MAX, DIARY_TEXT_MAX, MAX_DIARY_ENTRIES, diaryRows } from '@arzi/core/caseDiary'
import type { DiaryEntry, DiaryEntryInput, DiaryEntryPatch, DiaryRow } from '@arzi/core/caseDiary'
import { diaryWord } from '@arzi/core/caseDiaryMessages'
import type { DiaryKey } from '@arzi/core/caseDiaryMessages'
import type { UiLang } from '@arzi/core/signaturesNext'
import { isIsoDate } from '@arzi/core/drafts'
import { LAST_DATE } from '../shared/lastDate'
import { useUiLang } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/EmptyState';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationRevealer } from '../dictation/dictationBar';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';

export interface CaseDiaryPanelProps {
  /** The stored entries, tombstones included: the panel shows the live ones, newest first. */
  entries: readonly DiaryEntry[]
  /** The draft's own next date and note as the meta holds them. Drawn first, read only, never written back. */
  legacy: { nextDate: string | null; orderNote: string }
  /** The entry a press on Undo brings back, while it can still be brought back, else null. */
  undoableId: string | null
  onAdd(input: DiaryEntryInput): void
  onChange(id: string, patch: DiaryEntryPatch): void
  onRemove(id: string): void
  onUndo(id: string): void
}

/** What a press on Add an entry hands the workspace: every field the entry holds, empty where not known. */
const EMPTY_INPUT: DiaryEntryInput = {
  hearingDate: null,
  orderNote: '',
  nextDate: null,
  courtOrJudge: '',
  toDo: '',
}

const panel: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0, padding: 16 }
const toggle: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: '1rem', alignSelf: 'flex-start',
  display: 'inline-flex', alignItems: 'center', gap: 6 }
const notice: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' }
// minHeight keeps the list a box of its own while it holds no row: without it an empty list is a zero height element,
// which a screen reader and a browser test both report as not there, and the empty message below looks unattached.
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, minHeight: 8, display: 'flex', flexDirection: 'column',
  gap: '0.5rem', minWidth: 0 }
const rowStyle: CSSProperties = { borderTop: '1px solid var(--line)', padding: '0.5rem 0',
  display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: 0, boxSizing: 'border-box' }
const fields: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', minWidth: 0 }
const fieldBox: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 8rem', minWidth: 0 }
// The two lines a name or a step goes on need the room of a whole row at phone width: their words wrap, where a date
// never does, so a narrow column would hide the end of the line until the advocate scrolled inside the box.
const wideFieldBox: CSSProperties = { ...fieldBox, flex: '1 1 12rem' }
const label: CSSProperties = { fontSize: 'var(--small-text, 13px)', fontWeight: 600, overflowWrap: 'anywhere' }
const control: CSSProperties = { width: '100%', boxSizing: 'border-box', minWidth: 0, minHeight: 32,
  padding: '4px 6px', fontSize: '1rem', overflowWrap: 'anywhere' }
const legacyWords: CSSProperties = { margin: 0, fontWeight: 600, overflowWrap: 'anywhere' }
const legacyLine: CSSProperties = { margin: 0, overflowWrap: 'anywhere' }
const buttonRow: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }
const button: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: '0.875rem',
  display: 'inline-flex', alignItems: 'center', gap: 6 }
// A line for the screen reader that the eye does not need: it gives each Delete button the date of hearing it belongs
// to, without putting a word on the screen that the catalogue does not hold.
const aloudOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0,
  overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

/**
 * The text a box shows while the advocate types. The box follows the stored value, and the typed value stands until
 * the stored one changes: a keystroke leaves through onChange at once, so a save that lands a moment later never puts
 * the cursor back, and a value another device changes still arrives. The panel keeps no copy after the row goes.
 */
const useTyped = (stored: string): [string, (next: string) => void] => {
  const [typed, setTyped] = useState(stored)
  const [seen, setSeen] = useState(stored)
  if (stored !== seen) {
    setSeen(stored)
    // The entry stores words trimmed. That trim alone must not take the space the next word is typed after.
    if (stored !== typed.trim()) setTyped(stored)
  }
  return [typed, setTyped]
}

interface EntryRowProps {
  entry: DiaryRow
  idBase: string
  lang: UiLang
  /** The entry's date (or its numbered fallback when it has none), ahead of the field name in each box's label. */
  labelPrefix: string
  undoable: boolean
  onChange(id: string, patch: DiaryEntryPatch): void
  onRemove(id: string): void
  onUndo(id: string): void
}

/**
 * A date box's value while its year is typed digit by digit: Chrome reports 0002, 0020, 0202 on the way to a four
 * digit year. Such a value is a day still being typed, never a day to store.
 */
const isPartialYear = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) < 1000

/** A box value that is no day to store: a year still being typed, or one with more than four digits. */
const isUnstorable = (value: string): boolean => isPartialYear(value) || (value !== '' && !isIsoDate(value))

const DiaryEntryRow = ({ entry, idBase, lang, labelPrefix, undoable, onChange, onRemove, onUndo }: EntryRowProps) => {
  const word = (key: DiaryKey): string => diaryWord(lang, key)
  const boxLabel = (key: DiaryKey): string => `${labelPrefix}: ${word(key)}`
  const noteRef = useRef<HTMLTextAreaElement | null>(null)
  const toDoRef = useRef<HTMLTextAreaElement | null>(null)
  const [hearing, setHearing] = useTyped(entry.hearingDate ?? '')
  const [note, setNote] = useTyped(entry.orderNote)
  const [next, setNext] = useTyped(entry.nextDate ?? '')
  const [court, setCourt] = useTyped(entry.courtOrJudge)
  const [toDo, setToDo] = useTyped(entry.toDo)
  const hearingId = `${idBase}-hearing`
  const noteId = `${idBase}-note`
  const nextId = `${idBase}-next`
  const courtId = `${idBase}-court`
  const toDoId = `${idBase}-todo`
  const hearingAloudId = `${idBase}-hearing-aloud`

  return (
    <li style={rowStyle}>
      <div style={fields}>
        <div style={fieldBox}>
          <label style={label} htmlFor={hearingId}>
            {word('diary.field.hearing_date')}
          </label>
          <input
            id={hearingId}
            type="date"
            max={LAST_DATE}
            style={control}
            value={hearing}
            aria-describedby={dateBoxDescribedBy(hearingId, hearing)}
            onChange={(event) => {
              const value = event.target.value
              const badInput = event.target.validity?.badInput === true
              setHearing(value)
              // An unfinished or impossible date stays in the box and saves nothing, so the stored day stands.
              if ((value === '' && badInput) || isUnstorable(value)) return
              onChange(entry.id, { hearingDate: value === '' ? null : value })
            }}
            onBlur={(event) => {
              const value = event.target.value
              const badInput = event.target.validity?.badInput === true
              if (value === '' && !badInput) {
                // Blanked part by part from the keyboard: the browser fires no change once the value is already '',
                // so an emptied box clears the stored day here.
                setHearing('')
                if ((entry.hearingDate ?? '') !== '') onChange(entry.id, { hearingDate: null })
                return
              }
              if (badInput || isUnstorable(value)) setHearing(entry.hearingDate ?? '')
            }}
          />
          <DateWords id={hearingId} value={hearing} />
        </div>
        <div style={fieldBox}>
          <label style={label} htmlFor={nextId}>
            {word('diary.field.next_date')}
          </label>
          <input
            id={nextId}
            type="date"
            max={LAST_DATE}
            style={control}
            value={next}
            aria-describedby={dateBoxDescribedBy(nextId, next)}
            onChange={(event) => {
              const value = event.target.value
              const badInput = event.target.validity?.badInput === true
              setNext(value)
              if ((value === '' && badInput) || isUnstorable(value)) return
              onChange(entry.id, { nextDate: value === '' ? null : value })
            }}
            onBlur={(event) => {
              const value = event.target.value
              const badInput = event.target.validity?.badInput === true
              if (value === '' && !badInput) {
                // Blanked part by part from the keyboard: the browser fires no change once the value is already '',
                // so an emptied box clears the stored day here.
                setNext('')
                if ((entry.nextDate ?? '') !== '') onChange(entry.id, { nextDate: null })
                return
              }
              if (badInput || isUnstorable(value)) setNext(entry.nextDate ?? '')
            }}
          />
          <DateWords id={nextId} value={next} />
        </div>
      </div>

      <label style={label} htmlFor={noteId}>
        {word('diary.field.order_note')}
      </label>
      <textarea
        id={noteId}
        ref={noteRef}
        rows={2}
        style={control}
        maxLength={DIARY_NOTE_MAX}
        value={note}
        onChange={(event) => {
          setNote(event.target.value)
          onChange(entry.id, { orderNote: event.target.value })
        }}
      />
      <BoxDictation boxRef={noteRef} value={note} onChange={(next) => {
        setNote(next)
        onChange(entry.id, { orderNote: next })
      }} boxKey={`diary:${entry.id}:order_note`} label={boxLabel('diary.field.order_note')} tab="brief" maxLength={DIARY_NOTE_MAX} />

      <div style={fields}>
        <div style={wideFieldBox}>
          <label style={label} htmlFor={courtId}>
            {word('diary.field.court')}
          </label>
          {/* A text area of one row, not a text box: the Hindi by sound switch of the app listens to text areas only
              (contractHindiSound.ts), so this is the one shape in which the court line is typed in Devanagari too. The
              date boxes above stay date boxes, which the switch never touches. */}
          <textarea
            id={courtId}
            rows={2}
            style={control}
            maxLength={DIARY_TEXT_MAX}
            value={court}
            onChange={(event) => {
              setCourt(event.target.value)
              onChange(entry.id, { courtOrJudge: event.target.value })
            }}
          />
        </div>
        <div style={wideFieldBox}>
          <label style={label} htmlFor={toDoId}>
            {word('diary.field.to_do')}
          </label>
          <textarea
            id={toDoId}
            ref={toDoRef}
            rows={2}
            style={control}
            maxLength={DIARY_TEXT_MAX}
            value={toDo}
            onChange={(event) => {
              setToDo(event.target.value)
              onChange(entry.id, { toDo: event.target.value })
            }}
          />
          <BoxDictation boxRef={toDoRef} value={toDo} onChange={(next) => {
            setToDo(next)
            onChange(entry.id, { toDo: next })
          }} boxKey={`diary:${entry.id}:to_do`} label={boxLabel('diary.field.to_do')} tab="brief" maxLength={DIARY_TEXT_MAX} />
        </div>
      </div>

      <div style={buttonRow}>
        <button
          type="button"
          style={button}
          aria-describedby={hearing === '' ? undefined : hearingAloudId}
          onClick={() => onRemove(entry.id)}
        >
          <Icon name="trash-2" size={16} />
          {word('diary.delete')}
        </button>
        {hearing === '' ? null : <span id={hearingAloudId} style={aloudOnly}>{screenDate(hearing, lang)}</span>}
        {undoable ? (
          <button type="button" style={button} onClick={() => onUndo(entry.id)}>
            {word('diary.undo')}
          </button>
        ) : null}
      </div>
    </li>
  )
}

export const CaseDiaryPanel = ({ entries, legacy, undoableId, onAdd, onChange, onRemove, onUndo }: CaseDiaryPanelProps) => {
  const [open, setOpen] = useState(false)
  const lang = useUiLang()
  const baseId = useId()
  const listId = `${baseId}-list`
  const word = (key: DiaryKey): string => diaryWord(lang, key)
  // The rows stay where they are while the advocate works in the list: a row that moved under the cursor could send the
  // next key of a date to another part of it, and the wrong day would be stored. They take their order again when the
  // cursor goes to something outside the list, or when the panel is closed.
  const [heldOrder, setHeldOrder] = useState<readonly string[] | null>(null)
  const listRef = useRef<HTMLUListElement | null>(null)
  const isHeld = heldOrder !== null
  // A press on plain text or a move to another window gives the cursor to nothing: the rows stay, so a press never
  // misses its row. Only a control outside the list lets them go.
  useEffect(() => {
    if (!isHeld) return undefined
    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof Node && listRef.current?.contains(event.target) !== true) setHeldOrder(null)
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [isHeld])
  const sortedRows = diaryRows(entries, legacy)
  // The cap counts every stored entry, removed ones included; at the cap the notebook says so and offers no press.
  const full = entries.length >= MAX_DIARY_ENTRIES
  const placeOf = (item: DiaryRow): number => {
    if (item.legacy) return -1
    const at = heldOrder?.indexOf(item.id) ?? -1
    return at === -1 ? Number.MAX_SAFE_INTEGER : at
  }
  const rows = heldOrder === null ? sortedRows : [...sortedRows].sort((a, b) => placeOf(a) - placeOf(b))
  const liveRows = rows.filter((item) => !item.legacy)
  // Every diary box is named by its entry's date, then its field (DDEC 2). An entry with no date, and two entries
  // that share a date, add their place among the live entries so no two boxes on the screen carry the same label.
  const dateCounts = new Map<string, number>()
  for (const item of liveRows) {
    const date = item.hearingDate ?? item.nextDate ?? ''
    if (date !== '') dateCounts.set(date, (dateCounts.get(date) ?? 0) + 1)
  }
  // The panel folds its rows away when closed, so a diary box that is not mounted is brought back by opening the
  // panel. An entry that no longer exists (removed, or a field with no box) cannot be shown: return false.
  useDictationRevealer('diary:', (boxKey) => {
    const rest = boxKey.slice('diary:'.length)
    const cut = rest.lastIndexOf(':')
    if (cut < 0) return false
    const id = rest.slice(0, cut)
    const field = rest.slice(cut + 1)
    if (field !== 'order_note' && field !== 'to_do') return false
    if (!liveRows.some((item) => item.id === id)) return false
    setOpen(true)
    return true
  })

  // Each row keeps its own key and DOM ids. A stored entry may carry the id 'legacy' or a repeated id, so the
  // legacy row and the entry rows are keyed in separate namespaces, and only a repeated stored id gets a suffix.
  const idTotals = new Map<string, number>()
  for (const item of liveRows) idTotals.set(item.id, (idTotals.get(item.id) ?? 0) + 1)
  const seenIds = new Map<string, number>()
  let liveAt = -1
  const rowViews = rows.map((item) => {
    if (item.legacy) return { item, key: 'legacy:row', rowId: '', labelPrefix: '' }
    liveAt += 1
    const seen = (seenIds.get(item.id) ?? 0) + 1
    seenIds.set(item.id, seen)
    const repeated = (idTotals.get(item.id) ?? 0) > 1
    // A mark in a stored id is written as its number, so it never breaks a DOM id, and '#' stands only before a count.
    const own = `${item.id.replace(/[^\w-]/gu, (mark) => `.${(mark.codePointAt(0) ?? 0).toString(16)}.`)}${repeated ? `#${seen}` : ''}`
    const date = item.hearingDate ?? item.nextDate ?? ''
    const number = liveAt + 1
    const labelPrefix = date === ''
      ? `${word('diary.entry')} ${number}`
      : (dateCounts.get(date) ?? 0) > 1 ? `${screenDate(date, lang)} (${number})` : screenDate(date, lang)
    return {
      item,
      key: `entry:${own}`,
      rowId: `${baseId}-row-${own}`,
      labelPrefix,
    }
  })

  // The entry just deleted has no row, so its Undo stands under the list and names the entry by its date.
  const removed = undoableId === null || liveRows.some((item) => item.id === undoableId)
    ? undefined : entries.find((entry) => entry.id === undoableId)
  const removedDate = removed?.hearingDate ?? removed?.nextDate ?? ''

  return (
    <div className="card" style={panel}>
      <button
        type="button"
        style={toggle}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          setHeldOrder(null)
          setOpen((was) => !was)
        }}
      >
        <Icon name="scroll-text" size={18} />
        {word('diary.summary')}
      </button>

      {open ? (
        <>
          <p role="note" className="muted" style={notice}>
            {word('diary.notice')}
          </p>
          <ul
            id={listId}
            aria-label={word('diary.list')}
            style={list}
            ref={listRef}
            onFocus={() => {
              // The order on the screen at this moment, so an entry added while the rows were held has its place too.
              const shown = liveRows.map((item) => item.id)
              setHeldOrder((held) => held?.length === shown.length && held.every((id, at) => id === shown[at]) ? held : shown)
            }}
          >
            {rowViews.map(({ item, key, rowId, labelPrefix }) => {
              if (item.legacy) {
                return (
                  <li key={key} style={rowStyle}>
                    <p style={legacyWords}>{word('diary.legacy')}</p>
                    {item.nextDate === null ? null : <p style={legacyLine}>{screenDate(item.nextDate, lang)}</p>}
                    {item.orderNote.trim() === '' ? null : <p style={legacyLine}>{item.orderNote}</p>}
                  </li>
                )
              }
              return (
                <DiaryEntryRow
                  key={key}
                  entry={item}
                  idBase={rowId}
                  lang={lang}
                  labelPrefix={labelPrefix}
                  undoable={item.id === undoableId}
                  onChange={onChange}
                  onRemove={onRemove}
                  onUndo={onUndo}
                />
              )
            })}
          </ul>
          {removed === undefined ? null : (
            <div style={buttonRow}>
              <button type="button" style={button} onClick={() => onUndo(removed.id)}>
                {word('diary.undo')}
                {removedDate === '' ? null : <span>{screenDate(removedDate, lang)}</span>}
              </button>
            </div>
          )}
          {liveRows.length === 0 ? <EmptyState icon="scroll-text" text={word('diary.empty')} /> : null}
          {full ? <p className="muted" style={notice}>{word('diary.full')}</p> : null}
          <button type="button" style={{ ...button, alignSelf: 'flex-start' }} disabled={full} onClick={() => {
            setHeldOrder(null)
            onAdd({ ...EMPTY_INPUT })
          }}>
            <Icon name="plus" size={16} />
            {word('diary.add')}
          </button>
        </>
      ) : null}
    </div>
  )
}
