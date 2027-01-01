// The calm list the advocate reads before the download: what is odd, where it stands, and the way to the place. Notes
// only: nothing here stops a download, nothing here changes a word of the text, and nothing here is sent anywhere.
//
// The component computes no note and decides no question: the caller hands in the notes of the paper as it stands, the
// notes the advocate left, and the actions. The one action that changes the draft moves a row of the list of dates up
// to its place, on the advocate's press, and changes no word of it. One sentence per kind, in the reader's language, and every place is
// shown as the check wrote it: a fixed phrase and a number, never a value of the matter.
import { createContext, useContext, useId, useState } from 'react'
import type { CSSProperties, FC } from 'react'
import type { DownloadNote } from '@arzi/core/notesBeforeDownload'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { T } from '../../contractNext'
import { useT } from '../../i18n/language'
import { staleWords } from '../sections/staleReason'

export interface NotesBeforeDownloadPanelProps {
  /** The notes of the paper as it stands, the ones the advocate left left out. */
  notes: readonly DownloadNote[]
  /** The notes the advocate left against the text as it stands now: shown in a list of their own. */
  left: readonly DownloadNote[]
  onOpen: (note: DownloadNote) => void
  onLeave: (note: DownloadNote) => void
  onRestore: (note: DownloadNote) => void
  /** Given: a note about a row that stands below a later date gets a button that moves that row up. */
  onMoveUp?: (note: DownloadNote, byKeyboard: boolean) => void
  /** The row number a row was just moved to, said in a line of its own until the list of dates changes again. */
  movedTo?: number | null
  /** Places of parts that stop the download: such a part offers no "Leave blank". */
  blockedParts?: readonly string[]
}

/** The line that says a row was moved. It takes the keyboard when the pressed button goes with its note. */
export const MOVED_LINE_ID = 'list-of-dates-row-moved'

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }

const sectionStyle: CSSProperties = { ...pageStyle, marginBottom: 16 }

const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 6px' }

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 }

const itemStyle: CSSProperties = { ...pageStyle, padding: '6px 0', borderBottom: '1px solid var(--line)' }

const placeStyle: CSSProperties = { ...pageStyle, display: 'block', fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' }

/** A control is 44 px high whatever the text around it does, and it never sets a colour of its own. The links
 *  start at the left edge of the note's own text, not inside a padding of their own. */
const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 0',
  fontSize: '1rem',
  marginRight: 24,
  marginTop: 4,
}

const quietStyle: CSSProperties = { ...buttonStyle, marginRight: 0 }

/** How the screen around the notes frames them: blocked while anything holds the download back, and inside the
 *  phone's fold the fold's own title is the heading, so the card draws none. */
export interface NotesFraming {
  blocked: boolean
  headingInFold: boolean
  /** True while the verdict in sight already gives the count of open notes, so the heading leaves the number out. */
  countInVerdict?: boolean
}

const OPEN_FRAMING: NotesFraming = { blocked: false, headingInFold: false }

/** Set by the export panel around the notes: the same words head the notes on a laptop as on the phone. */
export const NotesFramingContext = createContext<NotesFraming>(OPEN_FRAMING)

/** One place on the screen, as the title it carries, in the words the Sections tab uses for that title. */
export const partName = (t: T, title: string): string => {
  const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title
}

const formWord = (t: T, form: string): string => {
  if (form === 'numbers' || form === 'names' || form === 'iso') return t(`notes_before_download.form.${form}`)
  return form
}

const whatWord = (t: T, what: string): string => {
  const known = ['order', 'notice', 'judgment', 'application', 'report', 'letter', 'agreement']
  return known.includes(what) ? t(`notes_before_download.what.${what}`) : what
}

const whyWord = (t: T, why: string): string => t(`notes_before_download.why.${why}`)

/**
 * The one sentence of a note. Every kind has its own key, so a new kind cannot borrow another's words, and every
 * parameter is a fixed word of this catalogue: the sentence never carries matter text into the screen's own voice.
 */
export const noteSentence = (t: T, note: DownloadNote): string => {
  switch (note.kind) {
    case 'part_missing':
      return t('notes_before_download.kind.part_missing', { part: partName(t, note.place) })
    case 'reference_undefined':
      return t('notes_before_download.kind.reference_undefined', { what: whatWord(t, note.detail) })
    case 'date_two_forms': {
      const [first = '', second = ''] = note.detail.split('|')
      return t('notes_before_download.kind.date_two_forms',
        { first: formWord(t, first), second: formWord(t, second) })
    }
    case 'date_order':
      return whyWord(t, note.detail)
    case 'party_count': {
      const key = `notes_before_download.kind.party_count.${note.detail}`
      return t(Object.hasOwn(UI_CATALOGUE, key) ? key
        : `notes_before_download.kind.party_count.${note.detail === 'many_petitioners' ? 'many_petitioners' : 'one_petitioner'}`)
    }
    case 'party_address':
      return t('notes_before_download.kind.party_address')
    case 'party_unnamed':
      return t(note.detail === 'sender' ? 'notes_before_download.kind.party_unnamed.sender'
        : 'notes_before_download.kind.party_unnamed.addressee')
    case 'section_party':
      return t('notes_before_download.kind.section_party')
    case 'section_stale': {
      // The reason of an answered question holds the question's internal id, which is never shown.
      const why = note.detail === '' || note.detail.startsWith('answered question ') ? null : staleWords(note.detail, t)
      return why === null ? t('notes_before_download.kind.section_stale')
        : t('notes_before_download.kind.section_stale.why', { reason: why })
    }
    case 'blank_left':
      return t('notes_before_download.kind.blank_left')
    case 'verification_reference':
      return t('notes_before_download.kind.verification_reference')
    case 'deponent_particulars':
      return t(note.detail === 'name' ? 'notes_before_download.kind.deponent_particulars.name'
        : note.detail === 'parentage' ? 'notes_before_download.kind.deponent_particulars.parentage'
          : note.detail === 'address' ? 'notes_before_download.kind.deponent_particulars.address'
            : 'notes_before_download.kind.deponent_particulars.age')
    case 'capacity_unplaced':
      return t('notes_before_download.kind.capacity_unplaced')
    case 'notice_opening_printed': {
      const key = `notes_before_download.kind.notice_opening_printed.${note.detail}`
      return t(note.detail !== '' && Object.hasOwn(UI_CATALOGUE, key) ? key : 'notes_before_download.kind.notice_opening_printed')
    }
    case 'typed_answer_unprinted': {
      const cut = note.detail.indexOf('|')
      const label = cut === -1 ? note.detail : note.detail.slice(0, cut)
      const answer = cut === -1 ? '' : note.detail.slice(cut + 1)
      return t('notes_before_download.kind.typed_answer_unprinted', { label, answer })
    }
    default:
      return ''
  }
}

/**
 * Where the note stands. The place a check wrote is already a fixed phrase and a number; the register and the order
 * under challenge are named in the words of the screen, because those two are not sections of a draft.
 */
export const notePlace = (t: T, note: DownloadNote): string => {
  // A part named on its own is a title of the screen, so it is said in the reader's language as well.
  if (note.kind === 'part_missing' || note.kind === 'section_stale' || note.kind === 'section_party') return partName(t, note.place)
  if (note.sectionId === 'party_register') {
    const row = note.place.replace(/[^0-9]/g, '')
    return row === '' ? t('design_m.party_register') : t('notes_before_download.party_row', { row })
  }
  if (note.sectionId === 'impugned_order') return t('notes_before_download.impugned_order')
  // A section named on its own (a typed answer kept out of the paper stands at its section) is a screen title.
  return partName(t, note.place)
}

/** The id of the box the order under challenge is typed in, given to it by the workspace. */
export const IMPUGNED_ORDER_BOX = 'impugned-order-text'

/**
 * The element id of the place a note names, written here once and read by the workspace: the paragraph of a drafted
 * section, the section itself where the note is about the whole part, the Edit button of the party, the first box of
 * the date row (Add a date where the whole list is missing) or the box of the order under challenge. An id no screen
 * draws simply leaves the reader on the step or the tab that holds the place.
 */
export const noteAnchor = (note: DownloadNote): string => {
  if (note.kind === 'notice_opening_printed') return 'notice-opening-question'
  if (note.sectionId === 'party_register') return note.itemId === null ? 'party-register-add' : `party-edit-${note.itemId}`
  if (note.sectionId === 'impugned_order') return IMPUGNED_ORDER_BOX
  if (note.sectionId === 'list_of_dates') return note.itemId === null ? 'chronology-add' : `chronology-written-${note.itemId}`
  if (note.itemId !== null) return `paragraph-${note.itemId}`
  return `section-${note.sectionId}`
}

const NoteRow: FC<{ note: DownloadNote; t: T; onOpen: (note: DownloadNote) => void; onLeave?: (note: DownloadNote) => void;
  onRestore?: (note: DownloadNote) => void; onMoveUp?: NotesBeforeDownloadPanelProps['onMoveUp']; leaveOff?: boolean }> = (
  { note, t, onOpen, onLeave, onRestore, onMoveUp, leaveOff }) => {
  const rowId = useId()
  const sentence = noteSentence(t, note)
  const place = notePlace(t, note)
  // The grey place line is dropped where the sentence already names that place ("This part is empty: Verification.").
  const placeRepeats = place !== '' && sentence.includes(place)
  return (
    <li style={itemStyle}>
      <span id={`${rowId}-note`} style={{ ...pageStyle, display: 'block', overflowWrap: 'anywhere' }}>{sentence}</span>
      {placeRepeats ? null : <span id={`${rowId}-place`} className="muted" style={placeStyle}>{place}</span>}
      {onMoveUp === undefined || note.detail !== 'list_out_of_order' ? null : (
        <button type="button" className="btn-quiet" style={buttonStyle}
          // A press from the keyboard carries no click count.
          onClick={(event) => { onMoveUp(note, event.detail === 0); }}
          aria-describedby={`${rowId}-note ${rowId}-place`}>
          {t('notes_before_download.move_up')}
        </button>
      )}
      <button type="button" className="btn-quiet" style={buttonStyle} onClick={() => { onOpen(note); }}>
        {t('polish_q2.notes.edit', { target: place })}
      </button>
      {onLeave === undefined || leaveOff === true ? null : (
        <button type="button" className="btn-quiet" style={buttonStyle} onClick={() => { onLeave(note); }}
          aria-describedby={placeRepeats ? `${rowId}-note` : `${rowId}-note ${rowId}-place`}>
          {t('polish_q2.notes.leave_blank')}
        </button>
      )}
      {onRestore === undefined ? null : (
        <button type="button" className="btn-quiet" style={buttonStyle} onClick={() => { onRestore(note); }}>
          {t('notes_before_download.restore')}
        </button>
      )}
    </li>
  )
}

/**
 * The notes of one paper. Nothing is drawn when the paper gives no note at all, so a complete paper reads exactly as
 * it read before this panel existed. The notes the advocate left are folded behind one quiet button, so a note he has
 * already read never comes back into sight on its own.
 */
export const NotesBeforeDownloadPanel: FC<NotesBeforeDownloadPanelProps> = (
  { notes, left, onOpen, onLeave, onRestore, onMoveUp, movedTo = null, blockedParts = [] }) => {
  const t = useT()
  const framing = useContext(NotesFramingContext)
  const [openLeft, setOpenLeft] = useState(false)
  const headingId = useId()
  const leftId = useId()
  if (notes.length === 0 && left.length === 0 && movedTo === null) return null
  // While anything blocks the download the notes are headed as they are on the phone: plain optional items. The
  // blocked state alone chooses the heading; the count only comes from the open notes, so a card holding only the
  // notes left behind takes no heading of its own and is named by that list (review 24, Sol 2).
  const optional = framing.blocked
  const count = notes.length
  const heading = optional
    ? t(count === 1 ? 'design_m.optional_items_one' : 'design_m.optional_items_many', { count: String(count) })
    : framing.countInVerdict === true
      ? t('notes_before_download.heading')
      : t(count === 1 ? 'polish_q2.notes.heading_one' : 'polish_q2.notes.heading_many', { count: String(count) })
  // The fold's own title is the heading while the fold is drawn; otherwise the card draws its heading only when it
  // has open notes to head, and a card of the left notes alone is named by their list.
  const headingShown = !framing.headingInFold && count > 0
  const sectionName = framing.headingInFold ? heading
    : headingShown || left.length === 0 ? undefined : t('notes_before_download.left_label')
  return (
    <section className="card notes-before-download" style={{ ...sectionStyle, padding: 16 }}
      aria-label={sectionName}
      aria-labelledby={headingShown ? headingId : undefined}>
      {/* One summary line, no defensive copy: the count and the way out (Fable 2 = Astra 6). */}
      {headingShown ? (
        <h2 className="section-title" style={headingStyle} id={headingId}>
          {heading}
        </h2>
      ) : null}
      {movedTo === null ? null : (
        <p id={MOVED_LINE_ID} role="status" tabIndex={-1} style={{ margin: '0 0 6px' }}>
          {t('notes_before_download.moved', { row: String(movedTo) })}
        </p>
      )}
      {notes.length === 0 ? null : (
        <ul style={listStyle} aria-label={t('notes_before_download.list_label')}>
          {notes.map((note) => (
            // A section out of date is settled by approving or redrafting it. Left aside, the note would stay away
            // the next time a fact changed, because the words it is remembered by are the same.
            <NoteRow key={note.key} note={note} t={t} onOpen={onOpen}
              onLeave={note.kind === 'section_stale' ? undefined : onLeave} onMoveUp={onMoveUp}
              leaveOff={note.kind === 'part_missing'
                && (blockedParts.includes(note.place) || blockedParts.includes(note.sectionId))} />
          ))}
        </ul>
      )}
      {left.length === 0 ? null : (
        <>
          <button
            type="button"
            className="btn-quiet"
            style={quietStyle}
            aria-expanded={openLeft}
            aria-controls={openLeft ? leftId : undefined}
            onClick={() => { setOpenLeft(!openLeft); }}
          >
            {openLeft
              ? t('notes_before_download.hide_left')
              : t('notes_before_download.show_left', { count: String(left.length) })}
          </button>
          {openLeft ? (
            <ul id={leftId} style={{ ...listStyle, marginTop: 4 }} aria-label={t('notes_before_download.left_label')}>
              {left.map((note) => (
                <NoteRow key={note.key} note={note} t={t} onOpen={onOpen} onRestore={onRestore} />
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  )
}
