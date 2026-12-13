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
import type { CalendarCase, CalendarDateItem, CalendarNameMode } from '@arzi/core/calendarFile';
import type { IsoDate, IsoDateTime } from '@arzi/core/types';
import type { T } from '../../contractNext';
import { useT } from '../../i18n/language';
import { saveIcsFile, type SaveIcsFn } from './saveIcs';

export interface CalendarFilePanelProps {
  /** The drafts the panel may save a date for: the case reference, the court and, when known, the party names. */
  cases: readonly CalendarCase[];
  /** Every date it may offer. A date whose case is not in `cases` makes no event. */
  items: readonly CalendarDateItem[];
  /** Today as the advocate's own day: a date before it starts unticked. */
  today: IsoDate;
  /** The instant the file is stamped with, in UTC. */
  stamp: IsoDateTime;
  /** Offer the party names. Only where the matter is open, because that is where the names are known. */
  offerNames?: boolean;
  /** The save, for a test; the browser download otherwise. */
  save?: SaveIcsFn;
  onSaved?(count: number): void;
  t?: T;
}

const section: CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0,
  border: '1px solid #d0d0d0', borderRadius: '0.4rem', padding: '0.6rem', boxSizing: 'border-box',
};
const heading: CSSProperties = { margin: 0, fontSize: 16, overflowWrap: 'anywhere' };
const note: CSSProperties = { margin: 0, fontSize: 13, color: '#555', overflowWrap: 'anywhere' };
const group: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.25rem', margin: 0, padding: 0, border: 0 };
const legend: CSSProperties = { padding: 0, fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' };
// A radio or a check row is at least 44 px tall and its label covers the row, so a thumb that lands beside the box
// still makes the press.
const choiceRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer' };
const choiceBox: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const choiceWords: CSSProperties = { fontSize: 15, overflowWrap: 'anywhere' };
const saveButton: CSSProperties = { minHeight: 44, padding: '6px 10px', fontSize: 15, alignSelf: 'flex-start' };
const done: CSSProperties = { margin: 0, fontSize: 13, color: '#2a6', overflowWrap: 'anywhere' };

/** The key of one offered date: one case and one day make one event. */
const keyOf = (item: CalendarDateItem): string => `${item.caseId}\u0000${item.date}`;

export const CalendarFilePanel = ({
  cases, items, today, stamp, offerNames = false, save = saveIcsFile, onSaved, t: given,
}: CalendarFilePanelProps): React.JSX.Element => {
  const t = useT();
  const say = given ?? t;
  const id = useId();
  const [mode, setMode] = useState<CalendarNameMode>('case_reference');
  // Which dates the advocate moved against the default: a date from today on is ticked, one before it is not.
  const [moved, setMoved] = useState<Readonly<Record<string, boolean>>>({});
  const [said, setSaid] = useState<'saved' | 'choose_one' | null>(null);

  const ticked = (item: CalendarDateItem): boolean => moved[keyOf(item)] ?? item.date >= today;
  const chosen = items.filter(ticked);
  const namesOffered = offerNames && cases.some((item) => item.parties.some((name) => name.trim() !== ''));

  const press = (): void => {
    if (chosen.length === 0) {
      setSaid('choose_one');
      return;
    }
    const text = buildCalendar(cases, chosen, namesOffered ? mode : 'case_reference', stamp);
    if (text === '') {
      setSaid('choose_one');
      return;
    }
    save(calendarFileName(today, chosen.length === 1), text);
    setSaid('saved');
    onSaved?.(chosen.length);
  };

  return (
    <section aria-label={say('calendar.heading')} style={section}>
      <h2 style={heading}>{say('calendar.heading')}</h2>
      <p style={note}>{say('calendar.intro')}</p>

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
          <p style={note}>{say('calendar.names_note')}</p>
        </fieldset>
      ) : null}

      {items.length === 0 ? (
        <p style={note}>{say('calendar.none')}</p>
      ) : (
        <fieldset style={group}>
          <legend style={legend}>{say('calendar.dates_question')}</legend>
          {items.map((item) => {
            const key = keyOf(item);
            const box = `${id}-${encodeURIComponent(key)}`;
            return (
              <label key={key} style={choiceRow} htmlFor={box}>
                <input
                  id={box}
                  type="checkbox"
                  checked={ticked(item)}
                  onChange={(event) => setMoved((held) => ({ ...held, [key]: event.target.checked }))}
                  style={choiceBox}
                />
                <span style={choiceWords}>
                  {`${item.date} (${say(`calendar.kind.${item.kind}`)})`}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      <button type="button" onClick={press} style={saveButton}>{say('calendar.save')}</button>
      <p style={done} role="status">
        {said === 'saved' ? say('calendar.saved') : said === 'choose_one' ? say('calendar.choose_one') : ''}
      </p>
    </section>
  );
};
