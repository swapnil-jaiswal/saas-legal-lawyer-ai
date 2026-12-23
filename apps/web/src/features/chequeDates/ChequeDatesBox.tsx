// "Dates under section 138". Shows the dates the rules give for a cheque case, with what is wrong with a typed date.
// No period, day or count is worked out here: the rules do that, and the box repeats what they give. Nothing here
// changes the draft's text or calls a service; the only thing that leaves is the calendar file, to the advocate's disk.
import { useId, useState } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { buildCalendar } from '@arzi/core/calendarFile';
import type { CalendarCase, CalendarDateItem } from '@arzi/core/calendarFile';
import { translate } from '@arzi/core/i18n';
import { CHEQUE_BOX_KEYS, CHEQUE_DATE_SETTINGS } from '@arzi/core/cheque/contract';
import type { ChequeDateProblem, ChequeDateSettings, ChequeDatesFn, ChequeStep } from '@arzi/core/cheque/contract';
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

const isDone = (step: ChequeStep): boolean => step.status === 'done_in_time' || step.status === 'done_late';

// A cheque presented late or a notice sent late: s.142(1)(b) excuses a late complaint only, so the box must not say that
// a complaint can be filed on these dates.
const lateStep = (steps: readonly ChequeStep[]): boolean => steps.some((step) => step.status === 'done_late');
// The steps that mean nothing once an earlier one was late.
const restsOnTime = (step: ChequeStep): boolean => step.id === 'pay' || step.id === 'complaint_from' || step.id === 'complaint_by';

// The status sentence in words. Null when there is none to say: a missing date, or no typed date to tell it by.
const statusSentence = (step: ChequeStep, today: IsoDate, settings: ChequeDateSettings, t: T, lang: 'en' | 'hi'): string | null => {
  const words = (date: string): string => dateInWords(date, lang) ?? date;
  if (step.day === null) return null;
  if (isDone(step)) {
    if (step.doneOn === null) return null;
    const date = { date: words(step.doneOn) };
    if (step.status === 'done_late') return t('cheque.status.done_late', date);
    return step.id === 'notice' && settings.noticeMustBe === 'sent' ? t('cheque.status.notice_in_time', date) : t('cheque.status.done_in_time', date);
  }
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
const calendarPlan = (steps: readonly ChequeStep[], today: IsoDate, draftId: string, settings: ChequeDateSettings) => {
  const cases: CalendarCase[] = [];
  const items: CalendarDateItem[] = [];
  const late = lateStep(steps);
  for (const step of steps) {
    const day = step.day;
    if (day === null || day < today || isDone(step) || (late && restsOnTime(step))) continue;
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
  const [said, setSaid] = useState<Said | null>(null);
  const view = rules(values, today, settings);
  const words = (date: string): string => dateInWords(date, lang) ?? date;
  const fieldName = (key: string): string => t(`cheque.field.${key}`);

  // The first problem for each key is the one shown; a second one for the same key says nothing new.
  const firstProblem = new Map<string, ChequeDateProblem>();
  for (const problem of view.problems) if (!firstProblem.has(problem.key)) firstProblem.set(problem.key, problem);
  const boxKeys = CHEQUE_BOX_KEYS as readonly string[];
  const listed = Array.from(firstProblem.values()).filter((problem) => !boxKeys.includes(problem.key));
  const problemText = (problem: ChequeDateProblem): string => t(`cheque.problem.${problem.problem}`, {
    field: fieldName(problem.key),
    than: problem.than === undefined ? '' : fieldName(problem.than),
  });

  const late = lateStep(view.steps);
  const plan = calendarPlan(view.steps, today, draftId, settings);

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
      <p role="note" className="cheque__unconfirmed">{t('cheque.unconfirmed')}</p>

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
                key === 'notice_received_date' ? `${inputId}-note` : undefined].filter(Boolean).join(' ') || undefined}
              onChange={(event) => { setSaid(null); onChange(key, event.target.value); }}
            />
            <DateWords id={inputId} value={value} />
            {key === 'notice_received_date' ? <p id={`${inputId}-note`} className="cheque__note">{t('cheque.refused_note')}</p> : null}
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
      <div role="alert">{late ? <p className="cheque__problem">{t('cheque.late')}</p> : null}</div>

      <ol className="cheque__steps">
        {view.steps.map((step) => {
          const name = t(stepKey(step, settings));
          const day = step.day;
          const held = late && (step.id === 'complaint_from' || step.id === 'complaint_by');
          const sentence = held ? t('cheque.status.held') : statusSentence(step, today, settings, t, lang);
          const counting = countLines(step, t, lang);
          return (
            <li key={step.id} className="cheque__step">
              <p className="cheque__name">{name}</p>
              {day === null ? (
                step.needs === null ? null : <p className="cheque__needs">{t('cheque.needs', { field: fieldName(step.needs) })}</p>
              ) : (
                <>
                  <p className="cheque__day"><time dateTime={day}>{words(day)}</time></p>
                  {/* An aim is only useful while the step is still to be done and the safe day has not gone. */}
                  {step.safeDay === null || step.status !== 'ahead' || held ? null : (
                    <p className="cheque__safe">{t('cheque.safe_day', { date: words(step.safeDay) })}</p>
                  )}
                  {sentence === null ? null : <p className="cheque__status">{sentence}</p>}
                  {step.id === 'complaint_by' && !held ? <p className="cheque__note">{t('cheque.only_if_unpaid')}</p> : null}
                  {step.id === 'complaint_by' && step.sunday && !held ? <p className="cheque__note">{t('cheque.sunday')}</p> : null}
                  <button type="button" className="cheque__copy" aria-label={`${t('cheque.copy')} (${name})`}
                    onClick={() => void copyDay(day)}>
                    {t('cheque.copy')}
                  </button>
                  <details className="cheque__how">
                    <summary>{t('cheque.how')}</summary>
                    <ul className="cheque__count">
                      {counting.map((line, index) => <li key={index}>{line}</li>)}
                    </ul>
                    <p>{t(`cheque.rule.${step.id}`)}</p>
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
