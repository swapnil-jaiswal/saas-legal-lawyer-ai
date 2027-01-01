// "Dates under section 138". Shows the dates the rules give for a cheque case, with what is wrong with a typed date.
// No period, day or count is worked out here: the rules do that, and the box repeats what they give. Nothing here
// changes the draft's text or calls a service; the only thing that leaves is the calendar file, to the advocate's disk.
import { useId, useState } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { buildCalendar } from '@arzi/core/calendarFile';
import type { CalendarCase, CalendarDateItem } from '@arzi/core/calendarFile';
import { translate } from '@arzi/core/i18n';
import { CHEQUE_BOX_KEYS, CHEQUE_RETURN_KEYS, CHEQUE_DATE_SETTINGS, NEW_VALIDITY_FROM } from '@arzi/core/cheque/contract';
import type { ChequeDateProblem, ChequeDateSettings, ChequeDatesFn, ChequeHold, ChequeStep, ChequeStepId } from '@arzi/core/cheque/contract';
import type { IsoDate, IsoDateTime } from '@arzi/core/types';
import type { T } from '../../contractNext';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { saveIcsFile, type SaveIcsFn } from '../calendar/saveIcs';
import './chequeDates.css';

/** The file the calendar button saves. It names the matter by no word, as the calendar file does. */
const CALENDAR_FILE_NAME = 'section-138-dates.ics';

// What the last press did. A copy names its date, so a second copy is read out too.
type Said = { key: 'copied'; date: string } | { key: 'copy_failed' | 'calendar_saved' };

export interface ChequeDatesBoxProps {
  t: T;
  lang: 'en' | 'hi';
  /** The typed values the matter holds: any string, or nothing. */
  values: Record<string, string>;
  today: IsoDate;
  stamp: IsoDateTime;
  draftId: string;
  rules: ChequeDatesFn;
  settings?: ChequeDateSettings;
  onChange: (key: string, value: string) => void;
  /** Copies the text. The default is the browser's clipboard; a missing clipboard counts as a refusal. */
  copy?: (text: string) => Promise<void>;
  save?: SaveIcsFn;
}

const defaultCopy = async (text: string): Promise<void> => {
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (clipboard === undefined) throw new Error('no clipboard');
  await clipboard.writeText(text);
};

// The row's name. The notice is named for receipt only when the rules say it must be received.
const stepKey = (step: ChequeStep, settings: ChequeDateSettings): string =>
  step.id === 'notice' && settings.noticeMustBe === 'received' ? 'cheque.step.notice_received' : `cheque.step.${step.id}`;

const isDone = (step: ChequeStep): boolean => step.status === 'done_in_time' || step.status === 'done_late'
  || step.status === 'done_disputed';
// The steps that mean nothing once an earlier one is late, or may be, or is not shown in time.
const restsOnTime = (step: ChequeStep): boolean => step.id === 'pay' || step.id === 'complaint_from' || step.id === 'complaint_by';

// The held sentence and the line above the rows, by what holds the later rows back (see ChequeHold).
type RowHold = ChequeHold | 'missing_earlier' | 'dates_order';
const HELD_SENTENCE: Record<RowHold, string> = {
  late: 'cheque.status.held', date_problem: 'cheque.status.held_date_problem', maybe_late: 'cheque.status.held_maybe_late',
  not_shown: 'cheque.status.held_not_shown', missing_earlier: 'cheque.status.held_missing',
  dates_order: 'cheque.status.held_dates_order',
};
const HOLD_LINE: Record<RowHold, string> = {
  late: 'cheque.late', date_problem: 'cheque.date_problem', maybe_late: 'cheque.maybe_late', not_shown: 'cheque.not_shown',
  missing_earlier: 'cheque.missing_earlier', dates_order: 'cheque.warning.receipt_dates_order',
};

// The status sentence in words. Null when there is none to say: a missing date, or no typed date to tell it by.
const statusSentence = (step: ChequeStep, today: IsoDate, settings: ChequeDateSettings, t: T, lang: 'en' | 'hi'): string | null => {
  const words = (date: string): string => dateInWords(date, lang) ?? date;
  if (step.day === null) return null;
  if (isDone(step)) {
    if (step.doneOn === null) return null;
    const date = { date: words(step.doneOn) };
    if (step.status === 'done_disputed') return t('cheque.status.done_disputed', date);
    if (step.status === 'done_late') return step.counted?.returnMemoUsed === true ? t('cheque.status.done_late_memo', date) : t('cheque.status.done_late', date);
    return step.id === 'notice' && settings.noticeMustBe === 'sent' ? t('cheque.status.notice_in_time', date) : t('cheque.status.done_in_time', date);
  }
  if (step.status === 'disputed' && step.disputedUntil !== null) {
    return step.id === 'complaint_by'
      ? t('cheque.status.complaint_disputed', { date: words(step.disputedUntil) })
      : t('cheque.status.disputed', { date: words(step.disputedUntil) });
  }
  if (step.status === 'closed') return t('cheque.status.closed');
  if (step.id === 'complaint_from' && step.status === 'ahead') return today >= step.day ? t('cheque.status.from') : t('cheque.status.not_yet');
  if (step.id === 'pay') return step.status === 'passed' ? t('cheque.status.pay_over') : t('cheque.status.pay_running');
  if (step.status === 'passed') return step.id === 'complaint_by' ? t('cheque.status.passed_complaint') : t('cheque.status.passed');
  return t(step.status === 'near' ? 'cheque.status.near' : 'cheque.status.ahead');
};

// The lines of "How this was counted", in the order a reader follows the count.
const countLines = (step: ChequeStep, t: T, lang: 'en' | 'hi'): string[] => {
  const counted = step.counted;
  if (counted === null || step.day === null) return [];
  const words = (date: string): string => dateInWords(date, lang) ?? date;
  const lines = [t('cheque.count.from', { field: t(`cheque.field.${counted.fromKey}`), date: words(counted.from) })];
  if (step.id === 'complaint_from') {
    lines.push(t('cheque.count.cause', { date: words(step.day) }));
  } else if (step.id === 'complaint_by' && counted.fromKey === 'notice_refusal_date' && counted.leftOut !== null) {
    lines.push(t('cheque.count.refusal', { date: words(counted.from), cause: words(counted.leftOut) }));
    lines.push(t('cheque.count.left_out', { date: words(counted.leftOut), first: words(counted.firstDay) }));
  } else if (step.id === 'complaint_by' && counted.leftOut !== null) {
    lines.push(t('cheque.count.cause', { date: words(counted.leftOut) }));
    lines.push(t('cheque.count.left_out', { date: words(counted.leftOut), first: words(counted.firstDay) }));
  } else if (counted.leftOut !== null) {
    lines.push(t('cheque.count.left_out', { date: words(counted.leftOut), first: words(counted.firstDay) }));
  } else {
    lines.push(t('cheque.count.included', { date: words(counted.firstDay) }));
  }
  if (counted.monthEnd) lines.push(t('cheque.count.month_end'));
  if (counted.returnMemoUsed) lines.push(t('cheque.count.return_memo'));
  return lines;
};

// One event for each step that still has a day to come, and one for its safe day when that is still to come too.
// The event names are English whatever the screen language, so the file is the same in both.
const calendarPlan = (steps: readonly ChequeStep[], today: IsoDate, draftId: string, settings: ChequeDateSettings,
  heldSteps: ReadonlySet<ChequeStepId>, noticeSent: boolean) => {
  const cases: CalendarCase[] = [];
  const items: CalendarDateItem[] = [];
  for (const step of steps) {
    const day = step.day;
    if (day === null || day < today || isDone(step) || heldSteps.has(step.id)
      || (noticeSent && step.id === 'notice')) continue;
    const name = `${translate('en', stepKey(step, settings))} (section 138)`;
    const caseId = `${draftId}-s138-${step.id}`;
    cases.push({ id: caseId, reference: name, court: null, parties: [] });
    items.push({ caseId, date: day, kind: 'due_date' });
    const safe = step.safeDay;
    if (safe !== null && safe >= today) {
      const safeId = `${caseId}-safe`;
      cases.push({ id: safeId, reference: translate('en', 'cheque.event_safe', { step: name }), court: null, parties: [] });
      items.push({ caseId: safeId, date: safe, kind: 'due_date' });
    }
  }
  return { cases, items };
};

export const ChequeDatesBox = ({ t, lang, values, today, stamp, draftId, rules, settings = CHEQUE_DATE_SETTINGS,
  onChange, copy = defaultCopy, save = saveIcsFile }: ChequeDatesBoxProps) => {
  // One prefix per box, so two boxes on one page still give every input and message its own id.
  const prefix = useId();
  const headingId = `${prefix}-heading`;
  const noteId = `${prefix}-refused-note`;
  const [said, setSaid] = useState<Said | null>(null);
  const view = rules(values, today, settings);
  const words = (date: string): string => dateInWords(date, lang) ?? date;
  const fieldName = (key: string): string => t(`cheque.field.${key}`);

  // The first problem for each key is the one shown; a second one for the same key says nothing new.
  const firstProblem = new Map<string, ChequeDateProblem>();
  for (const problem of view.problems) if (!firstProblem.has(problem.key)) firstProblem.set(problem.key, problem);
  const boxKeys = [...CHEQUE_BOX_KEYS, ...CHEQUE_RETURN_KEYS] as readonly string[];
  const listed = Array.from(firstProblem.values()).filter((problem) => !boxKeys.includes(problem.key));
  const problemText = (problem: ChequeDateProblem): string => t(`cheque.problem.${problem.problem}`, {
    field: fieldName(problem.key),
    than: problem.than === undefined ? '' : fieldName(problem.than),
  });

  // A date in conflict holds every row that rests on either date. The complaint rows also rest on the dates before
  // the receipt, so a receipt typed on its own is not enough to rely on them.
  const conflictKeys = new Set<string>();
  for (const problem of view.problems) {
    if (problem.problem !== 'before_earlier_step' || problem.than === undefined) continue;
    conflictKeys.add(problem.key);
    conflictKeys.add(problem.than);
  }
  const good = (key: string): boolean => (values[key] ?? '').trim() !== '' && !firstProblem.has(key);
  // A receipt by the notice's last day shows it was sent, though its own date box is blank (see ChequeHold). Not
  // over a notice date that can't be used: that one has to be corrected first.
  const noticeLast = view.steps.find((step) => step.id === 'notice' && step.doneOn === null)?.day ?? null;
  const receiptKey = good('notice_return_date') ? 'notice_return_date'
    : good('notice_received_date') ? 'notice_received_date' : 'notice_refusal_date';
  // Shown in time: the received date decides, else the refusal date; the return date only when neither is known.
  const receiptDay = ['notice_received_date', 'notice_refusal_date', 'notice_return_date']
    .map((key) => (good(key) ? (values[key] ?? '').trim() : ''))
    .find((day) => day !== '') ?? '';
  const receiptInTime = receiptDay !== '' && noticeLast !== null && receiptDay <= noticeLast;
  const noticeSent = receiptInTime && !firstProblem.has('notice_date');
  // The pay and complaint days rest only on the receipt date and on the notice having a date (or showing it was
  // sent in time); the cheque and presentation dates are not needed for them, and under the default the bank's
  // information date stands in for the return memo. Under 'ask' the return memo is not a stand-in for that date.
  const chainInfoOk = settings.withoutInformationDate === 'ask'
    ? good('bank_information_date') : good('return_memo_date') || good('bank_information_date');
  const noticeDated = settings.noticeMustBe === 'received' ? good(receiptKey)
    : good('notice_date') || noticeSent;
  const chainMissing = good(receiptKey) && (!chainInfoOk || !noticeDated);
  const rowDates = (step: ChequeStep): string[] => {
    if (step.id === 'present') return ['cheque_date', 'presentation_date'];
    if (step.id === 'notice') return [step.counted?.fromKey ?? 'bank_information_date',
      settings.noticeMustBe === 'received' ? receiptKey : 'notice_date'];
    const fromKey = step.counted?.fromKey;
    return fromKey !== undefined && fromKey !== receiptKey ? [receiptKey, fromKey] : [receiptKey];
  };
  const rowHolds = new Map<ChequeStepId, RowHold>();
  if (view.hold !== null) {
    for (const step of view.steps) if (restsOnTime(step)) rowHolds.set(step.id, view.hold);
  }
  for (const step of view.steps) {
    if (rowHolds.has(step.id) || step.day === null) continue;
    if (rowDates(step).some((key) => conflictKeys.has(key))) rowHolds.set(step.id, 'date_problem');
  }
  if (chainMissing) {
    for (const step of view.steps) if (restsOnTime(step) && !rowHolds.has(step.id)) rowHolds.set(step.id, 'missing_earlier');
  }
  // A first day after the last day leaves no complaint day to show; the rows say why they are held.
  if (view.warnings.includes('receipt_dates_order')) {
    for (const step of view.steps) {
      if ((step.id === 'complaint_from' || step.id === 'complaint_by') && !rowHolds.has(step.id)) {
        rowHolds.set(step.id, 'dates_order');
      }
    }
  }
  const alertHold: RowHold | null = view.hold !== null ? view.hold
    : Array.from(rowHolds.values()).includes('date_problem') ? 'date_problem'
      : Array.from(rowHolds.values()).includes('dates_order') ? 'dates_order'
        : chainMissing && view.steps.some((step) => restsOnTime(step)) ? 'missing_earlier' : null;

  const lastComplaint = view.steps.find((step) => step.id === 'complaint_by');

  const plan = calendarPlan(view.steps, today, draftId, settings, new Set(rowHolds.keys()), noticeSent);

  const copyDay = async (day: IsoDate): Promise<void> => {
    try {
      await copy(words(day));
      setSaid({ key: 'copied', date: words(day) });
    } catch {
      setSaid({ key: 'copy_failed' });
    }
  };

  const press = (): void => {
    const text = buildCalendar(plan.cases, plan.items, 'case_reference', stamp, 'day_before_9am');
    if (text === '') return;
    save(CALENDAR_FILE_NAME, text);
    setSaid({ key: 'calendar_saved' });
  };

  return (
    <section className="cheque" aria-labelledby={headingId}>
      <h3 id={headingId} className="cheque__heading">{t('cheque.heading')}</h3>
      <p className="cheque__intro">{t('cheque.intro')}</p>
      <p role="note" className="cheque__unconfirmed">{settings.safeDaysBefore > 0
        ? t('cheque.unconfirmed', { days: String(settings.safeDaysBefore) }) : t('cheque.unconfirmed_no_margin')}</p>

      {CHEQUE_BOX_KEYS.map((key) => {
        const inputId = `${prefix}-${key}`;
        const messageId = `${inputId}-message`;
        const value = values[key] ?? '';
        const problem = firstProblem.get(key);
        return (
          <div key={key} className="cheque__field">
            <label className="cheque__label" htmlFor={inputId}>{t(`cheque.label.${key}`)}</label>
            <input
              id={inputId}
              type="date"
              className="cheque__input"
              value={value}
              aria-describedby={[dateBoxDescribedBy(inputId, value, problem === undefined ? null : messageId),
                key === 'notice_received_date' ? noteId : undefined].filter(Boolean).join(' ') || undefined}
              onChange={(event) => { setSaid(null); onChange(key, event.target.value); }}
            />
            <DateWords id={inputId} value={value} />
            {key === 'notice_received_date' ? <p id={noteId} className="cheque__note">{t('cheque.refused_note')}</p> : null}
            {problem === undefined ? null : <p id={messageId} className="cheque__problem">{problemText(problem)}</p>}
          </div>
        );
      })}

      {CHEQUE_RETURN_KEYS.map((key) => {
        const inputId = `${prefix}-${key}`;
        const messageId = `${inputId}-message`;
        const value = values[key] ?? '';
        const problem = firstProblem.get(key);
        return (
          <div key={key} className="cheque__field">
            <label className="cheque__label" htmlFor={inputId}>{t(`cheque.label.${key}`)}</label>
            <input
              id={inputId}
              type="date"
              className="cheque__input"
              value={value}
              aria-describedby={[dateBoxDescribedBy(inputId, value, problem === undefined ? null : messageId),
                noteId].filter(Boolean).join(' ') || undefined}
              onChange={(event) => { setSaid(null); onChange(key, event.target.value); }}
            />
            <DateWords id={inputId} value={value} />
            {problem === undefined ? null : <p id={messageId} className="cheque__problem">{problemText(problem)}</p>}
          </div>
        );
      })}

      {listed.length === 0 ? null : (
        <ul className="cheque__problems">
          {listed.map((problem) => (
            <li key={problem.key}><p className="cheque__problem">{problemText(problem)}</p></li>
          ))}
        </ul>
      )}

      {/* Always in the page, so the warning is read out when a typed date brings it. */}
      <div role="alert">
        {alertHold === null ? null : <p className="cheque__problem">{t(HOLD_LINE[alertHold])}</p>}
        {view.heldAlso ? <p className="cheque__problem">{t(HOLD_LINE[view.heldAlso])}</p> : null}
      </div>

      {view.warnings.length === 0 ? null : (
        <ul role="note" className="cheque__warnings">
          {view.warnings.map((warning) => (
            <li key={warning}>
              {/* "Send it earlier" can't be followed once the day has gone. */}
              <p className="cheque__note">{t(warning === 'notice_planned_late' && view.steps.some((step) => step.id === 'notice'
                && step.day !== null && step.day < today) ? 'cheque.warning.notice_planned_late_passed' : `cheque.warning.${warning}`)}</p>
            </li>
          ))}
        </ul>
      )}

      <ol className="cheque__steps">
        {view.steps.map((step) => {
          const name = t(stepKey(step, settings));
          const day = step.day;
          // A row that rests on a conflicted date, or on dates not typed yet, shows no day to rely on.
          const heldSentence = rowHolds.has(step.id) ? HELD_SENTENCE[rowHolds.get(step.id) as RowHold] : null;
          const held = heldSentence !== null;
          const sent = step.id === 'notice' && noticeSent;
          // Past the earlier reading of the last day, no row may say flatly that a complaint can still be filed.
          const fromDisputed = step.id === 'complaint_from' && step.status === 'ahead' && lastComplaint?.status === 'disputed';
          const sentence = heldSentence !== null ? t(heldSentence)
            : sent ? t('cheque.status.notice_received_by_then')
              : fromDisputed ? t('cheque.status.from_disputed') : statusSentence(step, today, settings, t, lang);
          const counting = countLines(step, t, lang);
          return (
            <li key={step.id} className="cheque__step">
              <p className="cheque__name">{name}</p>
              {day === null ? (
                step.needs !== null ? <p className="cheque__needs">{t('cheque.needs', { field: fieldName(step.needs) })}</p>
                  : heldSentence === null ? null : <p className="cheque__status">{t(heldSentence)}</p>
              ) : held ? (
                sentence === null ? null : <p className="cheque__status">{sentence}</p>
              ) : (
                <>
                  <p className="cheque__day"><time dateTime={day}>{words(day)}</time></p>
                  {step.counted?.returnMemoUsed === true ? <p className="cheque__note">{t('cheque.memo_note')}</p> : null}
                  {step.id === 'present' && step.status !== 'done_in_time' ? <p className="cheque__note">{t('cheque.present_note')}</p> : null}
                  {step.disputedUntil === null ? null : (
                    <p className="cheque__note">{t('cheque.disputed_note', { date: words(step.disputedUntil) })}</p>
                  )}
                  {/* An aim is only useful while the step is still to be done and the safe day has not gone. */}
                  {step.safeDay === null || step.status !== 'ahead' || held || sent ? null : (
                    <p className="cheque__safe">{t('cheque.safe_day', { date: words(step.safeDay) })}</p>
                  )}
                  {sentence === null ? null : <p className="cheque__status">{sentence}</p>}
                  {step.id === 'complaint_by' && !held ? <p className="cheque__note">{t('cheque.only_if_unpaid')}</p> : null}
                  {step.id === 'complaint_by' && step.sunday && !held ? <p className="cheque__note">{t('cheque.sunday')}</p> : null}
                  {step.id === 'notice' && step.sunday && !sent && (step.status === 'ahead' || step.status === 'near') ? <p className="cheque__note">{t('cheque.sunday_notice')}</p> : null}
                  <button type="button" className="cheque__copy" aria-label={`${t('cheque.copy')} (${name})`}
                    onClick={() => void copyDay(day)}>
                    {t('cheque.copy')}
                  </button>
                  <details className="cheque__how">
                    <summary>{t('cheque.how')}</summary>
                    <ul className="cheque__count">
                      {counting.map((line, index) => <li key={index}>{line}</li>)}
                    </ul>
                    <p>{t(step.id === 'present' && step.counted !== null && step.counted.from < NEW_VALIDITY_FROM
                      ? 'cheque.rule.present_old' : `cheque.rule.${step.id}`)}</p>
                  </details>
                </>
              )}
            </li>
          );
        })}
      </ol>

      <p role="status" aria-live="polite" className="cheque__live">{said === null ? '' : t(`cheque.${said.key}`, 'date' in said ? { date: said.date } : {})}</p>

      {plan.items.length === 0 ? null : (
        <button type="button" className="cheque__calendar" onClick={press}>{t('cheque.calendar')}</button>
      )}
    </section>
  );
};
