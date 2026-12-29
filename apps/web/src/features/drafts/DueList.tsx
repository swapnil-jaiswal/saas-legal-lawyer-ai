import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { isIsoDate } from '@arzi/core/drafts';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DueListProps } from '../../contract';
import type { UiLang } from '@arzi/core/signaturesNext';
import { useT, useUiLang } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/EmptyState';
import { SideSheet } from '../../ui/SideSheet';
import type { Stage } from '../../app/stages';
import { DraftDatesFields } from './DraftDatesFields';
import type { DraftDatesPatch, DraftDatesValues } from './DraftDatesFields';
import { useDueDatesPending } from './dueDatesPending';
import type { DueDatesPending } from './dueDatesPending';
import './dueList.css';

const DAY_MS = 24 * 60 * 60 * 1000;

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

// One row: when the next event is on the left, the matter on the right. The two blocks wrap onto their own lines
// on a phone, so the date always reads first.
const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  gap: '6px 24px',
  maxWidth: '100%',
  minHeight: 64,
  padding: 14,
};

// Item 6: on a phone the date block still reads first, left-aligned. On a laptop the matter fills the row from the
// left and the date block is pushed to the inline end and right-aligned (dueList.css at 640 px and up).
const whenStyle: CSSProperties = { boxSizing: 'border-box', minWidth: 0 };
const matterStyle: CSSProperties = { boxSizing: 'border-box', minWidth: 0, maxWidth: '100%' };

// Phone round, item 9: one date line a row, "Work due 24 December 2026 · in 4 days", bold at 16 px; a hearing has a line
// of its own under it.
const leadStyle: CSSProperties = { display: 'block', fontSize: 16, fontWeight: 600, lineHeight: '22px', overflowWrap: 'anywhere' };
const hearingStyle: CSSProperties = { fontSize: 14, marginTop: 4, overflowWrap: 'anywhere' };
const sheetSaveRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 };
const sheetNoticeStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '16px 0 0', overflowWrap: 'anywhere' };
const sheetStatusStyle: CSSProperties = { margin: '12px 0 0', fontSize: 'var(--small-text, 13px)', minHeight: 20 };
const sheetButtonStyle: CSSProperties = { minHeight: 48, padding: '10px 16px', maxWidth: '100%' };

const groupHeadingStyle: CSSProperties = { margin: '16px 0 8px', fontSize: '1rem' };
const groupStyle: CSSProperties = { minWidth: 0 };

// The title reads as a title, in the serif face at 18 px, and shows it is a control when pointed at.
const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  fontFamily: 'var(--font-serif)',
  fontWeight: 600,
  fontSize: 18,
  textAlign: 'left',
  cursor: 'pointer',
  wordBreak: 'break-word',
};

// The one grey line under the title: the court and the kind of document, at 14 px.
const metaStyle: CSSProperties = { fontSize: 14, lineHeight: '20px', overflowWrap: 'anywhere' };

// Final design check, item 5(d): the date links are 15 px sans, not bold serif, so the case title is the only
// serif link in a row.
const addDateStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 'var(--tap-target, 44px)',
  padding: '6px 0',
  background: 'none',
  border: 'none',
  fontFamily: "'Arzi Sans', system-ui, sans-serif",
  fontWeight: 400,
  fontSize: 15,
  color: 'var(--accent)',
  textDecoration: 'underline',
  cursor: 'pointer',
};

// Final design check, item 5(c): the relative phrase ("in 4 days", Hindi "4 दिन में") stays on one line.
const relativeStyle: CSSProperties = { whiteSpace: 'nowrap' };

// Days from `from` to `to`, both YYYY-MM-DD, compared as UTC midnights so the browser's time
// zone cannot shift the result by a day.
const daysBetween = (from: string, to: string): number | null => {
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / DAY_MS);
};

// How near the due day is, said after the date on the row's one line: "in 4 days", "tomorrow", "today", or Overdue
// (a red badge with its word). A date that is not a date has no such words.
const dueLabel = (dueDate: string, today: string, t: T): { text: string; overdue: boolean } | null => {
  const days = daysBetween(today, dueDate);
  if (days === null) return null;
  if (days < 0) return { text: t('frame.due.overdue'), overdue: true };
  if (days === 0) return { text: t('design_m.due_today'), overdue: false };
  if (days === 1) return { text: t('design_m.due_tomorrow'), overdue: false };
  return { text: t('design_m.due_in_days', { days }), overdue: false };
};

// Item 13: the two labelled dates of a row, always in words, never YYYY-MM-DD. A value that is not a real date is
// shown as it came, the way the due label does.
const wordsOf = (iso: string, lang: UiLang): string => dateInWords(iso, lang) ?? iso;

// The next event of a draft: the earlier of the day its work is due and its next court date, so a hearing tomorrow is
// never filed under Later because the work on the matter is due next month.
const eventDateOf = (item: DraftMeta): string | null => {
  const due = typeof item.dueDate === 'string' && isIsoDate(item.dueDate) ? item.dueDate : null;
  const next = typeof item.nextDate === 'string' && isIsoDate(item.nextDate) ? item.nextDate : null;
  if (due === null) return next;
  if (next === null) return due;
  return next < due ? next : due;
};

// The short label of a draft's document type. A draft made before document types existed is a petition. A type this
// build does not know has no short label and the row shows none.
const docTypeShort = (docType: string | undefined, t: T): string | null => {
  const stored = typeof docType === 'string' ? docType.trim() : '';
  const key = `doctype.short.${stored === '' ? 'petition' : stored}`;
  const word = t(key);
  return word === key ? null : word;
};

// Soonest first, by the next event. Drafts with no date at all go last.
const byNextEvent = (a: DraftMeta, b: DraftMeta): number => {
  const da = eventDateOf(a);
  const db = eventDateOf(b);
  if (da === db) return 0;
  if (da === null) return 1;
  if (db === null) return -1;
  return da < db ? -1 : 1;
};

type GroupId = 'overdue' | 'today' | 'this_week' | 'later' | 'nodate';

// The group a draft falls in, by its next event and the given day: Overdue, Today, the next seven days, Later,
// and No date set for a draft that carries neither a due date nor a next date.
const groupOf = (item: DraftMeta, today: string): GroupId => {
  const date = eventDateOf(item);
  if (date === null) return 'nodate';
  const days = daysBetween(today, date);
  if (days === null) return 'nodate';
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 7) return 'this_week';
  return 'later';
};

const GROUP_ORDER: readonly GroupId[] = ['overdue', 'today', 'this_week', 'later', 'nodate'];

// The drafts not deleted, in the order the shell holds them.
const liveOf = (items: readonly DraftMeta[]): DraftMeta[] => items.filter((item) => !item.deleted);

// The draft the Continue card offers: the most recently edited, chosen the way the home screen chooses it.
const continueIdOf = (rows: readonly DraftMeta[]): string | null => {
  let last: DraftMeta | null = null;
  for (const row of rows) {
    if (last === null || (row.updatedAt ?? '') > (last.updatedAt ?? '')) last = row;
  }
  return last === null ? null : last.id;
};

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it. It
// also hands the stage the draft was last on (the shell's `stageOf`, kept on this device; Brief without one), so a
// row opens a draft where the advocate left it rather than on Overview.
type OpenDraft = (id: string, opener?: HTMLElement | null, stage?: Stage) => void;

// The fields of a draft the Dates sheet edits, read from its meta.
const datesOf = (item: DraftMeta): DraftDatesValues => ({
  status: item.status,
  dueDate: item.dueDate ?? null,
  urgent: item.urgent === true,
  nextDate: item.nextDate ?? null,
  orderNote: typeof item.orderNote === 'string' ? item.orderNote : '',
});

// continueDated: a caller whose Continue card shows the most recently edited draft with its dates. Only then is that
// draft left out of Later; otherwise its dated row stays, so a date is never traded for an undated link. The shell's
// card shows no dates now (phone round, item 9), so the shell leaves this off.
// onUpdateMeta and statuses: with them "Add date" (and "Change dates" on a row that has a date or a hearing) opens the
// Dates form the Drafts list has, in a sheet, and every change is written as it is made, as the Drafts list's form
// does: nothing waits for a Save, so Close and the system Back lose nothing. Without them "Add date" opens the draft,
// as before. onUpdateMeta may answer whether the change was stored: false (or a throw) keeps the sheet open with what
// was typed and says so.
export const DueList = ({ items, today, onOpen, continueDated = false, onUpdateMeta, statuses, pending, stageOf }: Omit<DueListProps, 'onOpen'> & {
  onOpen: OpenDraft;
  /** The stage each draft was last on, kept on this device by the shell; without it a row opens on Brief. */
  stageOf?: (id: string) => Stage;
  continueDated?: boolean;
  onUpdateMeta?: (id: string, patch: DraftDatesPatch) => void | boolean | Promise<void | boolean>;
  statuses?: readonly DraftStatus[];
  /** The shell's holder of typed dates and failed writes (useDueDatesPending), kept above its view switch. */
  pending?: DueDatesPending;
}) => {
  const t = useT();
  const lang = useUiLang();
  const baseId = useId();
  // The draft whose Dates sheet is open.
  const [datesFor, setDatesFor] = useState<string | null>(null);
  const resumeStageOf = (item: DraftMeta): Stage => stageOf?.(item.id) ?? 'brief';
  // The row as it stood when its sheet opened: it keeps its place in the list while the sheet is open, so a date
  // written from the sheet never moves (and so unmounts) the row the sheet returns to. It moves when the sheet closes.
  const [heldPlace, setHeldPlace] = useState<DraftMeta | null>(null);
  // What was typed in a draft's sheet, shown over the row's own values until it is known to be stored, with the
  // writes on their way and the failed ones. The shell holds it above its view switch (pending), so Back and a move
  // away while a write is on its way lose nothing; a list drawn alone holds its own.
  const ownPending = useDueDatesPending('', onUpdateMeta);
  const store = pending ?? ownPending;
  const datesForRef = useRef(datesFor);
  datesForRef.current = datesFor;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // After the sheet closes the row moves to its group: the keyboard follows it to its title when the button that
  // opened the sheet went with the old place.
  const [focusTitleOf, setFocusTitleOf] = useState<string | null>(null);
  useEffect(() => {
    if (focusTitleOf === null) return;
    setFocusTitleOf(null);
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected) return;
    const title = Array.from(document.querySelectorAll<HTMLElement>('[data-due-title]'))
      .find((element) => element.getAttribute('data-due-title') === focusTitleOf);
    if (title !== undefined) {
      title.focus();
      return;
    }
    // The draft was marked as filed and left the list: reading goes on at the heading of the page.
    const heading = document.getElementById('due-heading');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }, [focusTitleOf]);
  const sheetItem = datesFor === null ? null : (liveOf(items).find((item) => item.id === datesFor) ?? null);
  const canEditDates = onUpdateMeta !== undefined && statuses !== undefined;

  // A write that fails while this list is drawn brings its sheet back open with what was typed. A failure from before
  // this list was drawn (Back, then a move away) opens nothing by itself: its row says it was not saved, and its
  // sheet shows the values and Try again when the advocate opens it.
  const seenFailure = useRef(store.failure?.count ?? 0);
  const { failure, setOpen } = store;
  useEffect(() => {
    if (failure === null || failure.count === seenFailure.current) return;
    seenFailure.current = failure.count;
    if (datesForRef.current !== null) return;
    const row = liveOf(itemsRef.current).find((item) => item.id === failure.id) ?? null;
    if (row === null) return;
    setHeldPlace(row);
    setDatesFor(failure.id);
    setOpen(failure.id);
  }, [failure, setOpen]);
  // The list going away (Back to another view) leaves no sheet open in the holder.
  useEffect(() => () => { setOpen(null); }, [setOpen]);

  const openDates = (item: DraftMeta): void => {
    setHeldPlace(item);
    setDatesFor(item.id);
    store.setOpen(item.id);
  };
  const closeDates = (): void => {
    const id = datesFor;
    setDatesFor(null);
    setHeldPlace(null);
    if (id === null) return;
    // Every change was written as it was made. What is still on its way stays held until it is stored; a change that
    // was not stored stays held too, and comes back with the sheet.
    store.close(id);
    setFocusTitleOf(id);
  };

  const notSaved = sheetItem !== null && store.failedOf(sheetItem.id);
  // Try again was pressed (or a change typed) and that write is still on its way: it already carries what was typed,
  // so Discard waits, saying Saving…, and comes back if the write fails again.
  const retrying = notSaved && store.writingOf(sheetItem.id);
  const savingNoteId = `${baseId}-dates-saving`;
  const datesSheet = sheetItem === null || !canEditDates ? null : (
    <SideSheet open title={t('design_m.dates_title', { title: sheetItem.title })} onClose={closeDates}
      closeLabel={t('design_m.dates_close')}>
      <DraftDatesFields fieldId={`${baseId}-dates`}
        values={{ ...datesOf(sheetItem), ...store.typedOf(sheetItem.id) } as DraftDatesValues}
        statuses={statuses} onChange={(patch) => store.write(sheetItem.id, patch)} t={t} />
      {notSaved ? (
        <div role="alert" className="callout callout--danger" style={sheetNoticeStyle}>
          <p style={{ margin: 0 }}>{t('design_g2.dates_not_saved')}</p>
          <div style={sheetSaveRowStyle}>
            <button type="button" className="btn-primary" style={sheetButtonStyle} onClick={() => store.write(sheetItem.id, {})}>
              {t('design_g2.dates_try_again')}
            </button>
            {/* The one way to let go of what was typed: the stored dates show again. */}
            <button type="button" style={sheetButtonStyle} disabled={retrying}
              aria-describedby={retrying ? savingNoteId : undefined}
              onClick={() => { store.discard(sheetItem.id); }}>
              {t('design_m.dates_discard')}
            </button>
          </div>
        </div>
      ) : null}
      <p role="status" className="muted" style={sheetStatusStyle}>
        {retrying ? <span id={savingNoteId}>{t('workspace.saving')}</span>
          : !notSaved && store.saved === sheetItem.id ? t('design_g2.dates_saved') : ''}
      </p>
    </SideSheet>
  );

  // While a Dates sheet is open its row is placed by the dates it had when the sheet opened (see heldPlace).
  const placeOf = (item: DraftMeta): DraftMeta => (heldPlace !== null && item.id === heldPlace.id ? heldPlace : item);
  // A filed or archived draft is finished business: its work is no longer due (as in Week and the Tracker). A hearing
  // still to come keeps it here, by that date alone, so no court date leaves the page. It also keeps its row while its
  // own sheet is open, and while a change to it is not saved, so Try again stays in reach; even then its old due date
  // is not shown, so it is never called overdue.
  const waiting = (item: DraftMeta): DraftMeta[] => {
    const held = placeOf(item);
    if ((held.status !== 'filed' && held.status !== 'archived') || item.id === datesFor || store.failedOf(item.id)) {
      return (held.status === 'filed' || held.status === 'archived') ? [{ ...item, dueDate: null }] : [item];
    }
    return typeof item.nextDate === 'string' && item.nextDate >= today ? [{ ...item, dueDate: null }] : [];
  };
  const rows = liveOf(items).flatMap(waiting).sort((a, b) => byNextEvent(placeOf(a), placeOf(b)));

  if (rows.length === 0) {
    return (
      <div className="due-list">
        <EmptyState icon="calendar-days" text={t('frame.due.nothing')} />
      </div>
    );
  }

  const groupTitle: Record<GroupId, string> = {
    overdue: t('design_d.due.group_overdue'),
    today: t('design_d.due.group_today'),
    this_week: t('design_d.due.group_this_week'),
    later: t('design_d.due.group_later'),
    nodate: t('polish_due_drafts.due.no_date'),
  };

  const grouped = GROUP_ORDER.map((id) => ({
    id,
    title: groupTitle[id],
    rows: rows.filter((item) => groupOf(placeOf(item), today) === id),
  }));

  // The Continue card at the top already offers the most recently edited draft with its date: it is not said a second
  // time under Later, even as the only row there. A Continue card without the date leaves the dated row in place.
  // Chosen over the live drafts in the order the shell holds them, as the shell chooses the card's draft, so a tie in
  // edit time never leaves one draft on the card and another out of Later.
  const continueId = continueIdOf(items.filter((item) => !item.deleted));
  const groups = grouped.map((group) => (
    group.id === 'later' && continueDated
      ? { ...group, rows: group.rows.filter((item) => item.id !== continueId) }
      : group
  ));

  return (
    <>
    <div className="due-list">
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const headingId = `${baseId}-${group.id}`;
        return (
          <section key={group.id} aria-labelledby={headingId} style={groupStyle}>
            <h2 id={headingId} className="section-title" style={groupHeadingStyle}>
              {group.title}
            </h2>
            <ul className="row-list" style={listStyle}>
              {group.rows.map((item) => {
                const eventDate = eventDateOf(item);
                // The button's word reads the dates as typed too: a hearing typed (or a date) makes it "Change dates",
                // and a write that was not stored makes it say so until it is stored or discarded.
                const rowTyped = canEditDates ? store.typedOf(item.id) : undefined;
                const rowEventDate = rowTyped === undefined ? eventDate : eventDateOf({ ...item, ...rowTyped } as DraftMeta);
                const rowNotSaved = canEditDates && store.failedOf(item.id);
                const label = item.dueDate ? dueLabel(item.dueDate, today, t) : null;
                const typeShort = docTypeShort(item.docType, t);
                const court = typeof item.court === 'string' ? item.court.trim() : '';
                const metaParts = [court, typeShort].filter((part): part is string => part !== null && part !== '');
                // Final design check, item 5(b): the date column is drawn only when the row has a date to put in it.
                // Urgent alone draws no column (review 23): on an undated row its badge sits beside the title.
                const hasWhen = Boolean(item.dueDate || item.nextDate);
                const urgentBadge = item.urgent ? (
                  <div className="badge badge--danger" data-urgent-beside={hasWhen ? undefined : ''}
                    style={hasWhen ? { fontSize: 'var(--small-text, 13px)', marginTop: 4 }
                      : { fontSize: 'var(--small-text, 13px)', marginLeft: 8, verticalAlign: 'middle' }}>
                    {t('frame.due.urgent')}
                  </div>
                ) : null;
                return (
                  <li key={item.id} className="due-row" style={rowStyle}>
                    {hasWhen ? (
                      <div className="due-row__when" style={whenStyle}>
                        {/* Item 9: one date line, "Work due 24 December 2026 · in 4 days"; Overdue keeps its red badge
                            and its word. Dates are always in words in the interface language, never YYYY-MM-DD. */}
                        {item.dueDate ? (
                          <strong className="due-row__date" style={leadStyle}>
                            {t('design_m.due_work', { date: wordsOf(item.dueDate, lang) })}
                            {label === null ? null : label.overdue ? (
                              <>
                                {' · '}
                                <span className="badge badge--danger" style={{ fontSize: 'var(--small-text, 13px)', fontWeight: 400 }}>
                                  <Icon name="triangle-alert" size={18} />
                                  {label.text}
                                </span>
                              </>
                            ) : <> · <span className="due-row__relative" style={relativeStyle}>{label.text}</span></>}
                          </strong>
                        ) : null}
                        {/* The hearing on a line of its own. */}
                        {item.nextDate ? (
                          <div className="due-row__hearing" style={item.dueDate ? hearingStyle : { ...hearingStyle, marginTop: 0 }}>
                            {t('stagesix_home.due.next_court_date', { date: wordsOf(item.nextDate, lang) })}
                          </div>
                        ) : null}
                        {urgentBadge}
                      </div>
                    ) : null}
                    <div className="due-row__matter" style={matterStyle}>
                      {/* The title is the advocate's own words: shown as they came. */}
                      <button type="button" className="title-link" style={titleButtonStyle} data-due-title={item.id}
                        id={`${baseId}-title-${item.id}`}
                        onClick={(event) => onOpen(item.id, event.currentTarget, resumeStageOf(item))}>
                        {item.title}
                      </button>
                      {hasWhen ? null : urgentBadge}
                      {/* Item 6 (Astra 7): the type line and the date link share one wrapping line under the title. */}
                      {metaParts.length === 0 && !(canEditDates || eventDate === null) ? null : (
                        <div className="due-row__meta">
                          {metaParts.length === 0 ? null : (
                            <div className="muted" style={metaStyle}>
                              {metaParts.join(' · ')}
                            </div>
                          )}
                          {/* "Add date" on a row with no date, "Change dates" on one that has a date or a hearing: one
                              button either way, so a date written from the sheet changes its word and never takes it
                              away. */}
                          {canEditDates || eventDate === null ? (
                            <button type="button" className="due-row__date-link" style={addDateStyle}
                              aria-describedby={rowNotSaved ? `${baseId}-title-${item.id} ${baseId}-unsaved-${item.id}`
                                : `${baseId}-title-${item.id}`}
                              onClick={(event) => {
                                // Item 9: the Dates form the Drafts list has, in a sheet; without it, the draft opens.
                                if (canEditDates) {
                                  openDates(item);
                                } else {
                                  onOpen(item.id, event.currentTarget, resumeStageOf(item));
                                }
                              }}>
                              {rowNotSaved ? t('design_g8.due_row_not_saved')
                                : rowEventDate === null ? t('polish_due_drafts.due.add_date') : t('design_g2.change_dates')}
                            </button>
                          ) : null}
                        </div>
                      )}
                      {/* The short word on the row, the full sentence read with it: open to try again. */}
                      {rowNotSaved ? (
                        <span id={`${baseId}-unsaved-${item.id}`} className="visually-hidden">
                          {t('design_m.due_row_not_saved')}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
    {datesSheet}
    </>
  );
};
