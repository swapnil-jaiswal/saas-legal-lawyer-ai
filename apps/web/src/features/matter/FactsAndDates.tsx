// Facts and chronology editor. Every change leaves through onChange and the
// workspace owns the arrays, the persistence and the merge, so a row here holds
// nothing of its own. A proposed row needs confirming before it travels further,
// each fact keeps the quote it was extracted from, and a contradiction is shown
// on the row it names, matched by section id and paragraph id.
import { isIsoDate } from '@arzi/core/drafts';
import { LAST_DATE } from '../shared/lastDate';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import type { FactsAndDatesProps as FactsAndDatesBaseProps } from '../../contract';
import type { ChronologyEntry, Contradiction, Fact, SectionId } from '@arzi/core/matter';
import { contradictionIn } from '../../i18n/contradictions';
import { readWrittenDate } from '@arzi/core/notesBeforeDownload';
import { noSuchDate } from '@arzi/core/noSuchDate';
import { chronologyHoldsSomething } from '@arzi/core/printedTexts';
import { hasVisibleText } from '@arzi/core/visibleText';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { BoxDictation } from '../dictation/BoxDictation';

/** A request to bring one fact into sight and focus (decision 6.8): the fact and the nonce of the request. */
export interface FocusFact { factId: string; nonce: number }

export interface FactsAndDatesProps extends FactsAndDatesBaseProps {
  /** When its nonce changes, the named fact's row is scrolled into view, focused and marked with a brass rule. */
  focusFact?: FocusFact | null;
  /** Given: after the focused fact is confirmed, a "Go to drafting" button calls this. */
  onGoToDrafting?(): void;
}

/** The brass rule of the focused fact row: a 4 px inline-start rule, with words and the Confirm button beside it. */
const focusRule: CSSProperties = { borderInlineStart: '4px solid var(--brass)', paddingInlineStart: '0.5rem' };

/** Ids for rows the advocate adds here; the workspace may replace them on save. */
let added = 0;
const newRowId = (prefix: string): string => {
  added += 1;
  return `${prefix}-${Date.now().toString(36)}-${added}`;
};

const stack: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0 };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem' };
const row: CSSProperties = { borderTop: '1px solid var(--line)', padding: '0.5rem 0',
  display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: 0 };
const fields: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', minWidth: 0 };
const fieldBox: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 8rem', minWidth: 0 };
const field: CSSProperties = { width: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' };
const quote: CSSProperties = { margin: 0, paddingLeft: '0.5rem', borderLeft: '3px solid var(--line)',
  overflowWrap: 'anywhere', fontSize: '0.9em' };
const marker: CSSProperties = { margin: 0, overflowWrap: 'anywhere', fontWeight: 600, color: 'var(--danger)' };
const buttons: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' };
const actionButton: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };
const count: CSSProperties = { margin: '0 0 0.5rem' };
const fieldLabel: CSSProperties = { fontWeight: 600 };

const quietNote: CSSProperties = { margin: 0, overflowWrap: 'anywhere' };

const contains = (ids: readonly string[], id: string): boolean => ids.includes(id);

// The warning beside a date row whose written words name another day than the calendar date chosen for it. Both boxes
// must be filled, and the words must name a whole date the reader knows: "late 2024" is not called wrong.
const dateDiffers = (entry: ChronologyEntry): boolean => {
  const date = entry.date;
  if (date === null || entry.dateText.trim() === '') return false;
  const written = readWrittenDate(entry.dateText);
  return written !== null && written !== date;
};
// Whether the keyboard pressed the button. An older browser that does not know the selector reads as no: the focus is
// then left alone.
const byKeyboard = (button: HTMLButtonElement): boolean => {
  try {
    return button.matches(':focus-visible');
  } catch {
    return false;
  }
};
// Where a deleted row belongs now: under the nearest row that stood above it and is still there, else at the top. Rows
// that came or went in the meantime therefore do not move it.
const placeAmong = (rows: readonly { id: string }[], above: readonly string[]): number => {
  for (let i = above.length - 1; i >= 0; i -= 1) {
    const at = rows.findIndex((row) => row.id === above[i]);
    if (at >= 0) return at + 1;
  }
  return 0;
};
const putBack = <R extends { id: string }>(rows: readonly R[], above: readonly string[], row: R): R[] => {
  const at = placeAmong(rows, above);
  return [...rows.slice(0, at), row, ...rows.slice(at)];
};
/** A row the advocate deleted, and the ids of the rows that stood above it. */
type DeletedRow = ({ kind: 'fact'; row: Fact } | { kind: 'date'; row: ChronologyEntry })
  & { above: string[]; held?: readonly string[] };
const factWords = (row: Fact): string => row.text;
const dateWords = (row: ChronologyEntry): string => JSON.stringify([row.date, row.dateText, row.event]);
// A reading made between Delete and Undo may have proposed the deleted words once more. The row brought back takes the
// place of that proposal, so the words do not stand twice. A row that was there at the delete, or is confirmed, stays.
const withoutTwin = <R extends Fact | ChronologyEntry>(rows: readonly R[], held: readonly string[], row: R,
  words: (row: R) => string): R[] => rows.filter((one) => held.includes(one.id) || one.status !== 'proposed'
  || words(one) !== words(row));
// The Confirm button goes away with the press. The focus stays on the same row, so a keyboard goes on from there and
// not from the top of the page. The row itself takes it, not its text box: an Enter held a little too long would type
// line breaks into the words just confirmed. Only for a keyboard, so a tap or a click draws no frame round the row.
const focusRowAfter = (button: HTMLButtonElement): void => {
  if (byKeyboard(button)) button.closest('li')?.focus();
};
const warning: CSSProperties = { margin: 0, overflowWrap: 'anywhere', fontWeight: 600, color: 'var(--warn)' };

const DictatedTextarea = ({ id, rows, value, onChange, label, boxKey, below, row }: {
  id: string;
  rows: number;
  value: string;
  onChange(next: string): void;
  label: string;
  boxKey: string;
  /** What the box shows just under the text, before the action row: the quote and the contradiction marks. */
  below?: ReactNode;
  /** The row the Dictate button joins as its first control, before Confirm and Delete. */
  row(dictation: ReactNode): ReactNode;
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  return (
    <>
      <textarea
        id={id}
        ref={ref}
        rows={rows}
        style={field}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {below}
      {row(<BoxDictation boxRef={ref} value={value} onChange={onChange} boxKey={boxKey} label={label} tab="brief" />)}
    </>
  );
};

export const FactsAndDates: FC<FactsAndDatesProps> = ({
  facts,
  chronology,
  contradictions,
  onChange,
  focusFact,
  onGoToDrafting,
}: FactsAndDatesProps) => {
  const factsLabelId = useId();
  const datesLabelId = useId();
  const t = useT();

  // The focused fact, kept apart from the props so a second request with a new nonce moves focus again.
  const [focusMark, setFocusMark] = useState<{ id: string; nonce: number } | null>(null);
  const lastNonce = useRef<number | null>(null);
  const factRowRefs = useRef(new Map<string, HTMLLIElement>());
  const focusId = focusFact?.factId;
  const focusNonce = focusFact?.nonce;
  // Never confirms a fact on its own: only the advocate's press confirms, and the row is only marked and focused.
  useEffect(() => {
    if (focusId === undefined || focusNonce === undefined) {
      lastNonce.current = null;
      setFocusMark((current) => (current === null ? current : null));
      return;
    }
    if (lastNonce.current === focusNonce) return;
    if (!factRowRefs.current.has(focusId)) return;
    lastNonce.current = focusNonce;
    setFocusMark({ id: focusId, nonce: focusNonce });
  }, [focusId, focusNonce]);
  useEffect(() => {
    if (focusMark === null) return;
    const row = factRowRefs.current.get(focusMark.id);
    if (row === undefined) return;
    if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' });
    row.focus();
  }, [focusMark]);

  // The count of facts confirmed, in one line above the list. One fact is said in words, not counted; a screen with
  // no fact at all has nothing to count, and the words that say the list is empty stand there already. A blank row
  // holds nothing, so it is not counted, as the request builder does not count or send it.
  const countedFacts = facts.filter((fact) => hasVisibleText(fact.text));
  const confirmedFacts = countedFacts.filter((fact) => fact.status === 'confirmed').length;
  const countLine = countedFacts.length === 0
    ? null
    : countedFacts.length === 1
      ? t(confirmedFacts === 1 ? 'facts.count_one_confirmed' : 'facts.count_one_unconfirmed')
      : t('facts.count', { confirmed: confirmedFacts, total: countedFacts.length });

  /** A contradiction marks a row only when it names both the section and the row id. */
  const marksFor = (section: SectionId, id: string): Contradiction[] =>
    contradictions.filter((c) => contains(c.sectionIds, section) && contains(c.paragraphIds, id));

  // A row the one press holds back: doubtful (a model row with no word it could show, a date whose written and
  // chosen days differ) or in conflict (a contradiction marks it). One rule for the press and for a single Confirm.
  const heldFact = (fact: Fact): boolean =>
    marksFor('facts', fact.id).length > 0 || (fact.quote === null && fact.source !== 'advocate');
  const heldDate = (entry: ChronologyEntry): boolean =>
    marksFor('list_of_dates', entry.id).length > 0 || entry.proposedBy === 'model' || dateDiffers(entry);

  const editFact = (id: string, patch: Partial<Fact>): void => {
    onChange({ facts: facts.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  };

  const editEntry = (id: string, patch: Partial<ChronologyEntry>): void => {
    onChange({ chronology: chronology.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  };

  // A fact and the date that came from the same sentence (the date names the fact) are confirmed by one press;
  // each keeps its own Confirm button, so either can still be corrected on its own afterwards. A linked date the
  // one press would hold back is left open here too.
  const confirmFactRow = (id: string): void => {
    onChange({
      facts: facts.map((f) => (f.id === id ? { ...f, status: 'confirmed' } : f)),
      chronology: chronology.map((e) => (e.factIds.includes(id) && e.status === 'proposed' && !heldDate(e)
        && chronologyHoldsSomething(e) ? { ...e, status: 'confirmed' } : e)),
    });
  };
  // A date and the facts that came from the same sentence are confirmed by one press; a linked fact the press
  // would hold back (doubtful or in conflict) is left open here too, as Confirm on a fact leaves a held date open.
  const confirmDateRow = (id: string): void => {
    const entry = chronology.find((e) => e.id === id);
    const linked = entry === undefined ? [] : entry.factIds;
    onChange({
      facts: facts.map((f) => (linked.includes(f.id) && f.status === 'proposed' && !heldFact(f)
        && hasVisibleText(f.text) ? { ...f, status: 'confirmed' } : f)),
      chronology: chronology.map((e) => (e.id === id ? { ...e, status: 'confirmed' } : e)),
    });
  };

  // The row deleted last, and where it stood, so one press brings it back as it was. It is held until the next delete or
  // until this step is left; the draft itself holds nothing of it.
  const [deleted, setDeleted] = useState<DeletedRow | null>(null);
  const deletedNote = useRef<HTMLLIElement | null>(null);
  // The date auto-filled into a row from its "Date as written" text, by row id: the small line and Undo show while
  // the Date box still holds that value, and the advocate's own date is never replaced.
  const [filledDates, setFilledDates] = useState<Record<string, string>>({});
  // A row whose auto-filled date the advocate undid: a later edit of its written date does not fill it again.
  const [noAuto, setNoAuto] = useState<Record<string, true>>({});
  // A row opened again with a date that says the same day as its written words, by row id, or null for a row opened in
  // any other way: looked at once, at the first edit of its words. Emptying those words empties that date too, so the
  // paper never prints a day whose words the advocate took out; while words stand there the date stays.
  const openedSame = useRef<Record<string, string | null>>({});
  const editWritten = (entry: ChronologyEntry, next: string): void => {
    const read = readWrittenDate(next);
    if (openedSame.current[entry.id] === undefined) {
      openedSame.current[entry.id] = filledDates[entry.id] === undefined && entry.date !== null && entry.date !== ''
        && readWrittenDate(entry.dateText) === entry.date ? entry.date : null;
    }
    if (next.trim() === '' && entry.date !== null && openedSame.current[entry.id] === entry.date) {
      editEntry(entry.id, { dateText: next, date: null });
      return;
    }
    const auto = filledDates[entry.id] !== undefined && filledDates[entry.id] === entry.date;
    if ((entry.date === null || entry.date === '') && read !== null && noAuto[entry.id] !== true) {
      setFilledDates((prev) => ({ ...prev, [entry.id]: read }));
      editEntry(entry.id, { dateText: next, date: read });
      return;
    }
    if (auto) {
      if (read !== null) {
        setFilledDates((prev) => ({ ...prev, [entry.id]: read }));
        editEntry(entry.id, { dateText: next, date: read });
      } else {
        // The words were cleared or no longer read as a date: the auto-filled date goes with them.
        setFilledDates((prev) => {
          if (prev[entry.id] === undefined) return prev;
          const { [entry.id]: _dropped, ...rest } = prev;
          return rest;
        });
        editEntry(entry.id, { dateText: next, date: null });
      }
      return;
    }
    editEntry(entry.id, { dateText: next });
  };
  const undoFill = (id: string): void => {
    setNoAuto((prev) => ({ ...prev, [id]: true }));
    setFilledDates((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    editEntry(id, { date: null });
  };
  const focusNote = useRef(false);
  const focusRestored = useRef<{ list: Element; at: number } | null>(null);
  useEffect(() => {
    const restored = focusRestored.current;
    focusRestored.current = null;
    if (restored !== null) (restored.list.children[restored.at] as HTMLElement | undefined)?.focus();
    if (!focusNote.current) return;
    focusNote.current = false;
    deletedNote.current?.focus();
  }, [deleted]);
  const deleteRow = (row: DeletedRow, button: HTMLButtonElement): void => {
    // The pressed button goes with its row. The keyboard goes to the note in its place, whose next stop is Undo.
    focusNote.current = byKeyboard(button);
    setDeleted({ ...row, held: rowsOf(row.kind).map((one) => one.id) });
    if (row.kind === 'fact') onChange({ facts: facts.filter((f) => f.id !== row.row.id) });
    else onChange({ chronology: chronology.filter((e) => e.id !== row.row.id) });
  };
  const undoDelete = (button: HTMLButtonElement): void => {
    if (deleted === null) return;
    // The note goes with the press, so the keyboard goes to the row that came back, never to a button in it.
    const list = deletedNote.current?.parentElement ?? null;
    if (list !== null && byKeyboard(button)) focusRestored.current = { list, at: placeAmong(rowsOf(deleted.kind), deleted.above) };
    setDeleted(null);
    if (deleted.kind === 'fact') {
      if (!facts.some((f) => f.id === deleted.row.id)) onChange({ facts: putBack(withoutTwin(facts, deleted.held ?? [], deleted.row, factWords), deleted.above, deleted.row) });
    } else if (!chronology.some((e) => e.id === deleted.row.id)) {
      onChange({ chronology: putBack(withoutTwin(chronology, deleted.held ?? [], deleted.row, dateWords), deleted.above, deleted.row) });
    }
  };
  const rowsOf = (kind: DeletedRow['kind']): readonly { id: string }[] => (kind === 'fact' ? facts : chronology);
  const noteOf = (kind: DeletedRow['kind'], at: number): ReactNode =>
    deleted === null || deleted.kind !== kind || placeAmong(rowsOf(kind), deleted.above) !== at ? null : (
      <li ref={deletedNote} tabIndex={-1} style={{ ...row, ...buttons }}>
        <span role="status">{t(kind === 'fact' ? 'facts.fact_deleted' : 'facts.date_deleted')}</span>
        <button type="button" style={actionButton} onClick={(event) => { undoDelete(event.currentTarget); }}>{t('facts.undo_delete')}</button>
      </li>
    );

  const addFact = (): void => {
    const fact: Fact = { id: newRowId('fact'), text: '', source: 'advocate', status: 'proposed',
      quote: null, createdAt: new Date().toISOString() };
    onChange({ facts: [...facts, fact] });
  };

  const addDate = (): void => {
    const entry: ChronologyEntry = { id: newRowId('date'), date: null, dateText: '', event: '',
      factIds: [], annexureId: null, quote: null, status: 'proposed' };
    onChange({ chronology: [...chronology, entry] });
  };

  // One press confirms every open fact, and the date of a fact it confirms (a date held back, or one that belongs to
  // no fact, keeps its own Confirm). A fact is left out when it is doubtful (a model fact with no word it could show)
  // or in conflict (a contradiction marks it), and the count of facts left is named beside the button. A blank fact
  // holds nothing, so it is neither counted nor confirmed. The whole press is undone in one press: only the rows it
  // confirmed go back.
  const openFacts = facts.filter((fact) => fact.status === 'proposed' && hasVisibleText(fact.text));
  const bulkFactIds = openFacts.filter((fact) => !heldFact(fact)).map((fact) => fact.id);
  const bulkCount = bulkFactIds.length;
  const leftOut = openFacts.length - bulkCount;
  // A fact can be taken out of the one press before it is made, or after it: before, it stays open; after, it goes
  // back to open on its own while the rest stay confirmed.
  const [takenOut, setTakenOut] = useState<string[]>([]);
  const [bulkDone, setBulkDone] = useState<{ facts: string[]; dates: string[]; count: number } | null>(null);
  const coveredFacts = bulkFactIds.filter((id) => !takenOut.includes(id));
  const coveredDates = chronology
    .filter((entry) => entry.status === 'proposed' && chronologyHoldsSomething(entry) && !heldDate(entry)
      && entry.factIds.some((id) => coveredFacts.includes(id)))
    .map((entry) => entry.id);
  const coveredCount = coveredFacts.length;
  const pressLabel = (): string => t('facts.use_prefix', {
    parts: t(coveredFacts.length === 1 ? 'facts.use_one_fact' : 'facts.use_many_facts', { count: String(coveredFacts.length) }),
  });
  const confirmAll = (): void => {
    setBulkDone({ facts: coveredFacts, dates: coveredDates, count: coveredCount });
    setTakenOut([]);
    onChange({
      facts: facts.map((fact) => (coveredFacts.includes(fact.id) ? { ...fact, status: 'confirmed' } : fact)),
      chronology: chronology.map((entry) => (coveredDates.includes(entry.id) ? { ...entry, status: 'confirmed' } : entry)),
    });
  };
  const undoConfirmAll = (): void => {
    if (bulkDone === null) return;
    onChange({
      facts: facts.map((fact) => (bulkDone.facts.includes(fact.id) ? { ...fact, status: 'proposed' } : fact)),
      chronology: chronology.map((entry) => (bulkDone.dates.includes(entry.id) ? { ...entry, status: 'proposed' } : entry)),
    });
    setBulkDone(null);
  };
  const takeOneOut = (id: string, kind: 'fact' | 'date'): void => {
    if (bulkDone !== null) {
      // After the press: only this row goes back to open; the rest of the press stands. A linked date that no other
      // confirmed fact names goes back to open with the fact.
      const otherConfirmed = new Set(facts
        .filter((f) => f.id !== id && (f.status === 'confirmed' || bulkDone.facts.includes(f.id)))
        .map((f) => f.id));
      const reopenDates = kind === 'fact'
        ? chronology.filter((e) => bulkDone.dates.includes(e.id) && !e.factIds.some((fid) => otherConfirmed.has(fid)))
          .map((e) => e.id)
        : [];
      setBulkDone({ ...bulkDone,
        facts: kind === 'fact' ? bulkDone.facts.filter((one) => one !== id) : bulkDone.facts,
        dates: kind === 'date' ? bulkDone.dates.filter((one) => one !== id)
          : bulkDone.dates.filter((one) => !reopenDates.includes(one)),
        count: bulkDone.count - 1 });
      if (kind === 'fact') {
        editFact(id, { status: 'proposed' });
        if (reopenDates.length > 0) {
          onChange({ chronology: chronology.map((e) => (reopenDates.includes(e.id) ? { ...e, status: 'proposed' } : e)) });
        }
      } else editEntry(id, { status: 'proposed' });
      return;
    }
    setTakenOut([...takenOut, id]);
  };
  const putOneBack = (id: string): void => { setTakenOut(takenOut.filter((one) => one !== id)); };

  return (
    <div className="card entry-flush-phone" style={{ ...stack, padding: 16 }}>
      {bulkCount > 0 && bulkDone === null ? (
        <div>
          <div style={buttons}>
            <button type="button" style={actionButton} disabled={coveredCount === 0} onClick={confirmAll}>
              <Icon name="check" size={16} />
              {pressLabel()}
            </button>
            {leftOut > 0 ? (
              <span className="muted">
                {t(leftOut === 1 ? 'facts.confirm_all_left_one' : 'facts.confirm_all_left_many', { count: String(leftOut) })}
              </span>
            ) : null}
          </div>
          <ul aria-label={t('facts.use_rows_label')} style={list}>
            {bulkFactIds.map((id) => {
              const fact = facts.find((one) => one.id === id);
              if (fact === undefined) return null;
              return (
                <li key={id} style={row}>
                  <span>{fact.text}</span>{' '}
                  {takenOut.includes(id)
                    ? <button type="button" style={actionButton} onClick={() => { putOneBack(id); }}>{t('facts.put_back')}</button>
                    : <button type="button" style={actionButton} onClick={() => { takeOneOut(id, 'fact'); }}>{t('facts.take_out')}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {bulkDone !== null && bulkDone.count > 0 ? (
        <div>
          <div style={buttons}>
            <span role="status">
              {t(bulkDone.count === 1 ? 'facts.confirm_all_done_one' : 'facts.confirm_all_done_many', { count: String(bulkDone.count) })}
            </span>
            <button type="button" style={actionButton} onClick={undoConfirmAll}>{t('facts.undo')}</button>
          </div>
          <ul aria-label={t('facts.use_rows_label')} style={list}>
            {bulkDone.facts.map((id) => {
              const fact = facts.find((one) => one.id === id);
              if (fact === undefined) return null;
              return (
                <li key={id} style={row}>
                  <span>{fact.text}</span>{' '}
                  <button type="button" style={actionButton} onClick={() => { takeOneOut(id, 'fact'); }}>{t('facts.take_out')}</button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <section aria-labelledby={factsLabelId}>
        <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }} id={factsLabelId}>
          <Icon name="calendar-days" size={18} />
          {t('facts.heading')}
        </h3>
        {countLine === null ? null : <p className="muted" style={count}>{countLine}</p>}
        <ul aria-labelledby={factsLabelId} style={list}>
          {facts.map((fact, index) => {
            const textId = `${factsLabelId}-fact-${index}`;
            const focused = focusMark?.id === fact.id;
            return (
              <Fragment key={fact.id}>
              {noteOf('fact', index)}
              <li ref={(element) => {
                if (element === null) factRowRefs.current.delete(fact.id);
                else factRowRefs.current.set(fact.id, element);
              }} style={focused ? { ...row, ...focusRule } : row} className={focused ? 'fact-row--focus' : undefined}
                tabIndex={-1}>
                <label style={fieldLabel} htmlFor={textId}>{t('facts.fact_label')}</label>
                <DictatedTextarea id={textId} rows={3} value={fact.text}
                  label={`${t('facts.fact_label')} ${index + 1}`}
                  boxKey={`fact:${fact.id}:text`}
                  below={(
                    <>
                      {fact.quote === null ? null : <blockquote style={quote}>{fact.quote}</blockquote>}
                      {marksFor('facts', fact.id).map((c) => (
                        <p key={c.id} role="alert" style={marker}>
                          {contradictionIn(t, c)}
                        </p>
                      ))}
                    </>
                  )}
                  onChange={(next) => editFact(fact.id, { text: next })}
                  row={(dictation) => (
                    <div style={buttons}>
                      {dictation}
                      {fact.status === 'proposed' && fact.carriedFrom === 'earlier_paper' ? (
                        <span className="muted">{t('new_paper.from_earlier')}</span>
                      ) : null}
                      {fact.status === 'proposed' ? (
                        <button type="button" style={actionButton} onClick={(event) => { confirmFactRow(fact.id); focusRowAfter(event.currentTarget); }}>
                          <Icon name="check" size={16} />
                          {focused ? t('stagesix_brief.confirm_this_fact') : t('facts.confirm')}
                        </button>
                      ) : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ok)' }}>
                          <Icon name="circle-check" size={18} />
                          {t('facts.confirmed')}
                        </span>
                      )}
                      {focused && fact.status === 'confirmed' && onGoToDrafting !== undefined ? (
                        <button type="button" style={actionButton} onClick={onGoToDrafting}>
                          {t('stagesix_brief.go_to_drafting')}
                        </button>
                      ) : null}
                      <button type="button" style={actionButton} onClick={(event) => { deleteRow({ kind: 'fact', row: fact, above: facts.slice(0, index).map((f) => f.id) }, event.currentTarget); }}>
                        <Icon name="trash-2" size={16} />
                        {t('facts.delete')}
                      </button>
                    </div>
                  )} />
              </li>
              </Fragment>
            );
          })}
          {noteOf('fact', facts.length)}
        </ul>
        {facts.length === 0 ? (
          <>
            <p className="muted">{t('facts.no_facts')}</p>
            <p className="muted">{t('facts.no_facts_hint')}</p>
          </>
        ) : null}
        <button type="button" style={{ ...actionButton, marginTop: '0.5rem' }} onClick={addFact}>
          <Icon name="plus" size={16} />
          {t('facts.add_fact')}
        </button>
      </section>

      <section id="chronology-list" aria-labelledby={datesLabelId}>
        <h3 className="section-title" id={datesLabelId}>{t('facts.dates_heading')}</h3>
        <ul aria-labelledby={datesLabelId} style={list}>
          {chronology.map((entry, index) => {
            // A note before the download brings the keyboard to this box, so its id is the row's own.
            const writtenId = `chronology-written-${entry.id}`;
            const dateId = `${datesLabelId}-date-${index}`;
            const eventId = `${datesLabelId}-event-${index}`;
            return (
              <Fragment key={entry.id}>
              {noteOf('date', index)}
              <li style={row} tabIndex={-1}>
                <div style={fields}>
                  <div style={fieldBox}>
                    <label style={fieldLabel} htmlFor={writtenId}>{t('facts.date_as_written')}</label>
                    <input
                      id={writtenId}
                      type="text"
                      style={field}
                      value={entry.dateText}
                      onChange={(event) => editWritten(entry, event.target.value)}
                    />
                  </div>
                  <div style={fieldBox}>
                    <label style={fieldLabel} htmlFor={dateId}>{t('facts.date_label')}</label>
                    <input
                      id={dateId}
                      type="date"
                      max={LAST_DATE}
                      style={field}
                      value={entry.date ?? ''}
                      aria-describedby={dateBoxDescribedBy(dateId, entry.date ?? '')}
                      onChange={(event) => {
                        const { value } = event.target;
                        // A box that ignores its last day may still hand over a longer year; the date stays as it is.
                        if (value === '' || isIsoDate(value)) {
                          setNoAuto((prev) => {
                            if (prev[entry.id] === undefined) return prev;
                            const next = { ...prev };
                            delete next[entry.id];
                            return next;
                          });
                          setFilledDates((prev) => {
                            if (prev[entry.id] === undefined) return prev;
                            const next = { ...prev };
                            delete next[entry.id];
                            return next;
                          });
                          // A day chosen in the calendar is the advocate's own from now on, whichever day it is.
                          openedSame.current[entry.id] = null;
                          editEntry(entry.id, { date: value === '' ? null : value });
                        }
                      }}
                    />
                    <DateWords id={dateId} value={entry.date ?? ''} />
                    {filledDates[entry.id] === undefined || entry.date !== filledDates[entry.id] ? null : (
                      <p className="muted" role="status" style={quietNote}>
                        {t('facts.date_filled')}{' '}
                        <button type="button" style={actionButton} onClick={() => { undoFill(entry.id); }}>
                          {t('facts.undo')}
                        </button>
                      </p>
                    )}
                  </div>
                </div>
                {dateDiffers(entry) ? <p role="status" style={warning}>{t('facts.date_differs')}</p> : null}
                {noSuchDate(entry.dateText) ? <p role="status" className="muted" style={quietNote}>{t('facts.date_not_in_calendar')}</p> : null}
                <label style={fieldLabel} htmlFor={eventId}>{t('facts.event_label')}</label>
                <DictatedTextarea id={eventId} rows={2} value={entry.event}
                  label={`${t('facts.event_label')} ${index + 1}`}
                  boxKey={`event:${entry.id}:event`}
                  below={(
                    <>
                      {entry.quote === null ? null : <blockquote style={quote}>{entry.quote}</blockquote>}
                      {marksFor('list_of_dates', entry.id).map((c) => (
                        <p key={c.id} role="alert" style={marker}>
                          {contradictionIn(t, c)}
                        </p>
                      ))}
                    </>
                  )}
                  onChange={(next) => editEntry(entry.id, { event: next })}
                  row={(dictation) => (
                    <div style={buttons}>
                      {dictation}
                      {entry.status === 'proposed' && entry.carriedFrom === 'earlier_paper' ? (
                        <span className="muted">{t('new_paper.from_earlier')}</span>
                      ) : null}
                      {entry.status === 'proposed' ? (
                        <button type="button" style={actionButton} onClick={(event) => { confirmDateRow(entry.id); focusRowAfter(event.currentTarget); }}>
                          <Icon name="check" size={16} />
                          {t('facts.confirm')}
                        </button>
                      ) : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ok)' }}>
                          <Icon name="circle-check" size={18} />
                          {t('facts.confirmed')}
                        </span>
                      )}
                      <button
                        type="button"
                        style={actionButton}
                        onClick={(event) => { deleteRow({ kind: 'date', row: entry, above: chronology.slice(0, index).map((e) => e.id) }, event.currentTarget); }}
                      >
                        <Icon name="trash-2" size={16} />
                        {t('facts.delete')}
                      </button>
                    </div>
                  )} />
              </li>
              </Fragment>
            );
          })}
          {noteOf('date', chronology.length)}
        </ul>
        {chronology.length === 0 ? <p className="muted">{t('facts.no_dates')}</p> : null}
        <button id="chronology-add" type="button" style={{ ...actionButton, marginTop: '0.5rem' }} onClick={addDate}>
          <Icon name="plus" size={16} />
          {t('facts.add_date')}
        </button>
      </section>
    </div>
  );
};
