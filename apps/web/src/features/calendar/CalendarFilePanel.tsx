// One date, or every coming date, as a calendar file (piece N2, the screen half).
//
// The panel owns nothing stored: the cases and their dates arrive from whoever holds them (the case diary of the open
// draft, or the drafts list), and the only thing it keeps is which dates are ticked and what the file should show. The
// file itself is built by packages/core/calendarFile.ts and handed to the browser; nothing leaves for a calendar
// service, and the app never reads one.
//
// Three rules the panel follows, and why:
// 1. The party names are off until the advocate turns them on. A calendar file ends up on a phone and in a download
//    list, so the names of the parties are the advocate's choice and never a default.
// 2. A date before today starts unticked, because a file of coming dates is what an advocate wants; ticking one back
//    on is a press, and a hearing already held can still be saved.
// 3. Every control is a keyboard stop of at least 44 px: the name choice is a radio group, the dates are checkboxes
//    with a label each, and the save is one button that does nothing while no date is ticked.
import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { buildCalendar, calendarFileName } from '@arzi/core/calendarFile';
import type { CalendarCase, CalendarDateItem, CalendarNameMode, CalendarReminder } from '@arzi/core/calendarFile';
import type { IsoDate, IsoDateTime } from '@arzi/core/types';
import type { T } from '../../contractNext';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { caseNumberOf, safeCourtName, unsafeDefaultText } from './caseReference';
import { saveIcsFile, type SaveIcsFn } from './saveIcs';

/** A case the panel can save for, with the reference it may show once the advocate chooses the title and names. */
export interface CalendarPanelCase extends CalendarCase {
  /** The case number, else the free draft title, shown only when the advocate turns the choice on. */
  namedReference?: string;
  /** The English neutral reference the exported file carries; absent means `reference` is that already. */
  fileReference?: string;
}

export interface CalendarFilePanelProps {
  /** The drafts the panel may save a date for: the case reference, the court and, when known, the party names. */
  cases: readonly CalendarPanelCase[];
  /** Every date it may offer. A date whose case is not in `cases` makes no event. */
  items: readonly CalendarDateItem[];
  /** Today as the advocate's own day: a date before it starts unticked. */
  today: IsoDate;
  /** The instant the file is stamped with, in UTC. */
  stamp: IsoDateTime;
  /** Offer the choice of the party names and the draft title. On by default, and the names stay off in the file. */
  offerNames?: boolean;
  /** The save, for a test; the browser download otherwise. */
  save?: SaveIcsFn;
  /**
   * Read just before a file is made, for an open draft whose stored metadata may have moved on (a due date or next
   * date saved by another tab or device). Null or a failed read keeps the cases and items the panel was given.
   */
  loadLatest?: () => Promise<{ cases: readonly CalendarPanelCase[]; items: readonly CalendarDateItem[] } | null>;
  onSaved?(count: number): void;
  t?: T;
}

const section: CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0,
  padding: 16, boxSizing: 'border-box',
};
const heading: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 16, overflowWrap: 'anywhere' };
const note: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };
const group: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.25rem', margin: 0, padding: 0, border: 0 };
const legend: CSSProperties = { padding: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' };
// A radio or a check row is at least 44 px tall and its label covers the row, so a thumb that lands beside the box
// still makes the press.
const choiceRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer' };
const choiceBox: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const choiceWords: CSSProperties = { fontSize: 15, overflowWrap: 'anywhere' };
const saveButton: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '6px 10px', fontSize: 15, alignSelf: 'flex-start',
};
const done: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };

/** The key of one offered date: one case and one day make one event. */
const keyOf = (item: CalendarDateItem): string => `${item.caseId}\u0000${item.date}`;

export const CalendarFilePanel = ({
  cases, items, today, stamp, offerNames = true, save = saveIcsFile, loadLatest, onSaved, t: given,
}: CalendarFilePanelProps): React.JSX.Element => {
  const t = useT();
  const say = given ?? t;
  const id = useId();
  const [mode, setMode] = useState<CalendarNameMode>('case_reference');
  // The reminder is chosen for this file alone: it is never stored and starts off whenever the panel opens.
  const [remind, setRemind] = useState(false);
  // Which dates the advocate moved against the default: a date from today on is ticked, one before it is not.
  const [moved, setMoved] = useState<Readonly<Record<string, boolean>>>({});
  const [said, setSaid] = useState<'saved' | 'choose_one' | null>(null);

  const ticked = (item: CalendarDateItem): boolean => moved[keyOf(item)] ?? item.date >= today;
  // Several untitled drafts read alike; each gets a numbered name so the date rows tell them apart.
  const untitled = (item: CalendarPanelCase): boolean => {
    const name = (item.namedReference ?? '').trim();
    return name === '' || name === 'Untitled draft';
  };
  const untitledIds = cases.filter(untitled).map((item) => item.id);
  const nameOf = (item: CalendarPanelCase): string => {
    const name = (item.namedReference ?? '').trim() || item.reference;
    if (!untitled(item)) return name;
    return untitledIds.length > 1
      ? say('calendar.untitled_draft_number', { number: untitledIds.indexOf(item.id) + 1 })
      : say('calendar.untitled_draft');
  };
  // The choice is offered wherever there is something to show with it: a party name, or a title that differs from
  // the neutral reference of the file.
  const canChoose = (item: CalendarPanelCase): boolean =>
    item.parties.some((name) => name.trim() !== '')
    || ((item.namedReference ?? '').trim() !== '' && (item.namedReference ?? '').trim() !== (item.fileReference ?? item.reference).trim());
  const namesOffered = offerNames && cases.some(canChoose);

  const press = async (): Promise<void> => {
    let currentCases = cases;
    let currentItems = items;
    if (loadLatest !== undefined) {
      try {
        const latest = await loadLatest();
        if (latest !== null) {
          currentCases = latest.cases;
          currentItems = latest.items;
        }
      } catch {
        // A store that cannot be read here keeps what the panel was given.
      }
    }
    const caseIds = new Set(currentCases.map((item) => item.id));
    const chosen = currentItems.filter((item) => caseIds.has(item.caseId) && ticked(item));
    if (chosen.length === 0) {
      setSaid('choose_one');
      return;
    }
    const offeredNow = offerNames && currentCases.some(canChoose);
    const chosenMode: CalendarNameMode = offeredNow ? mode : 'case_reference';
    // The names are off by default. When the advocate turns the choice on, the summary carries the case number,
    // else the draft title, with the party names. By default only a safely parted case number is kept from the
    // reference, and a court that carries a party name is left out.
    const fileCases: CalendarCase[] = currentCases.map((item) => {
      const named = chosenMode === 'parties' ? (item.namedReference ?? '').trim() : '';
      const fileText = item.fileReference ?? item.reference;
      const safePart = chosenMode === 'parties' ? null : caseNumberOf(fileText, item.parties);
      const fallback = unsafeDefaultText(fileText, item.parties) ? 'case number not entered' : fileText.trim();
      const reference = named !== '' ? named : safePart ?? fallback;
      return {
        id: item.id,
        reference,
        court: safeCourtName(item.court, { partyNames: item.parties }),
        parties: item.parties,
      };
    });
    const chosenReminder: CalendarReminder = remind ? 'day_before_9am' : 'none';
    // The alarm names the kind of date in the screen language; the event's own text stays as it was.
    // It starts with a capital, as the alarm always has in English; Hindi letters have no capitals.
    const alarmWord = (key: string): string => say(key).replace(/^./u, (first) => first.toUpperCase());
    const alarmWords = {
      hearing: alarmWord('calendar.kind.hearing'),
      next_date: alarmWord('calendar.kind.next_date'),
      due_date: alarmWord('calendar.kind.due_date'),
    };
    const text = buildCalendar(fileCases, chosen, chosenMode, stamp, chosenReminder, alarmWords);
    if (text === '') {
      setSaid('choose_one');
      return;
    }
    save(calendarFileName(today, chosen.length === 1), text);
    setSaid('saved');
    onSaved?.(chosen.length);
  };

  return (
    <section className="card" aria-label={say('calendar.heading')} style={section}>
      <h2 className="section-title" style={heading}>
        <Icon name="calendar-days" size={18} />
        {say('calendar.heading')}
      </h2>
      <p className="muted" style={note}>{say('calendar.intro')}</p>

      {namesOffered ? (
        <fieldset style={group}>
          <legend style={legend}>{say('calendar.names_question')}</legend>
          {(['case_reference', 'parties'] as const).map((choice) => (
            <label key={choice} style={choiceRow} htmlFor={`${id}-${choice}`}>
              <input
                id={`${id}-${choice}`}
                type="radio"
                name={`${id}-names`}
                value={choice}
                checked={mode === choice}
                onChange={() => setMode(choice)}
                style={choiceBox}
              />
              <span style={choiceWords}>
                {say(choice === 'case_reference' ? 'calendar.names_reference' : 'calendar.names_parties')}
              </span>
            </label>
          ))}
          <p className="muted" style={note}>{say('calendar.names_note')}</p>
        </fieldset>
      ) : null}

      {items.length === 0 ? null : (
        // The reminder is offered whenever there is a date to save, whether or not the name choice is (CZ M2).
        <label style={choiceRow} htmlFor={`${id}-remind`}>
          <input
            id={`${id}-remind`}
            type="checkbox"
            checked={remind}
            onChange={(event) => setRemind(event.target.checked)}
            style={choiceBox}
          />
          <span style={choiceWords}>{say('calendar.remind_day_before')}</span>
        </label>
      )}

      {items.length === 0 ? (
        <p className="muted" style={note}>{say('calendar.none')}</p>
      ) : (
        <fieldset style={group}>
          <legend style={legend}>{say('calendar.dates_question')}</legend>
          {items.map((item, index) => {
            const key = keyOf(item);
            // The row's place in the list, never the case id: two ids can share a normalised form (Sol, design PR 73).
            const box = `${id}-date-${index}`;
            // Among several drafts a date alone names none, so the screen says whose it is. The file is not changed.
            const owner = cases.length > 1 ? cases.find((one) => one.id === item.caseId) : undefined;
            const whose = owner === undefined ? '' : ` — ${nameOf(owner)}`;
            return (
              <label key={key} style={choiceRow} htmlFor={box}>
                <input
                  id={box}
                  type="checkbox"
                  checked={ticked(item)}
                  onChange={(event) => setMoved((held) => ({ ...held, [key]: event.target.checked }))}
                  style={choiceBox}
                />
                <span className="figures" style={choiceWords}>
                  {`${item.date} (${say(`calendar.kind.${item.kind}`)})${whose}`}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      <button type="button" onClick={press} style={saveButton}>
        <Icon name="download" size={18} />
        {say('calendar.save')}
      </button>
      <p
        style={done}
        role="status"
        className={said === 'saved' ? 'callout callout--ok' : said === 'choose_one' ? 'callout callout--warn' : undefined}
      >
        {said === 'saved' ? say('calendar.saved') : said === 'choose_one' ? say('calendar.choose_one') : ''}
      </p>
    </section>
  );
};
