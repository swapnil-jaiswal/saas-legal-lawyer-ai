import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import { dateInWords } from '@arzi/core/dateWords';
import type { ChequeDatesFn, ChequeDatesView, ChequeDateSettings, ChequeStep, ChequeStepId } from '@arzi/core/cheque/contract';
import { CHEQUE_DATE_SETTINGS } from '@arzi/core/cheque/contract';
import type { T } from '../../contractNext';
import { UiLangProvider } from '../../i18n/language';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);
const TODAY = '2026-12-23';
const STAMP = '2026-12-23T08:00:00Z';

const row = (over: Partial<ChequeStep> & { id: ChequeStepId }): ChequeStep => ({
  day: null, safeDay: null, status: 'missing', needs: null, counted: null, doneOn: null, disputedUntil: null, sunday: false, ...over,
});
const counted = (fromKey: 'cheque_date' | 'notice_received_date' | 'bank_information_date', from: string,
  firstDay: string, leftOut: string | null = null): NonNullable<ChequeStep['counted']> =>
  ({ fromKey, from, leftOut, firstDay, monthEnd: false, returnMemoUsed: false });
const fixed = (view: ChequeDatesView): ChequeDatesFn => () => view;

// Every step has a day to show, so each row can carry its own status.
const PRESENT_AHEAD = row({ id: 'present', day: '2027-01-15', status: 'ahead', counted: counted('cheque_date', '2026-10-15', '2026-10-16', '2026-10-15') });
const PAY_PASSED = row({ id: 'pay', day: '2026-12-20', status: 'passed', needs: null,
  counted: counted('notice_received_date', '2026-11-01', '2026-11-02', '2026-11-01') });
const COMPLAINT_FROM_AHEAD = row({ id: 'complaint_from', day: '2026-12-16', status: 'ahead', counted: counted('notice_received_date', '2026-11-01', '2026-11-02', '2026-11-01') });
const COMPLAINT_BY_AHEAD = row({ id: 'complaint_by', day: '2027-02-15', safeDay: '2027-02-12', status: 'ahead',
  counted: counted('notice_received_date', '2026-12-31', '2027-01-16', '2027-01-15') });
const COMING: ChequeDatesView = {
  steps: [
    PRESENT_AHEAD,
    row({ id: 'notice', day: '2027-01-02', safeDay: '2026-12-30', status: 'ahead',
      counted: counted('bank_information_date', '2026-12-03', '2026-12-04', '2026-12-03') }),
    PAY_PASSED,
    COMPLAINT_FROM_AHEAD,
    COMPLAINT_BY_AHEAD,
  ],
  problems: [],
  hold: null,
  heldAlso: null,
  warnings: [],
};
const ALL_MISSING: ChequeDatesView = {
  steps: [
    row({ id: 'present', needs: 'cheque_date' }),
    row({ id: 'notice', needs: 'notice_date' }),
    row({ id: 'pay', needs: 'notice_received_date' }),
    row({ id: 'complaint_from', needs: 'notice_received_date' }),
    row({ id: 'complaint_by', needs: 'notice_received_date' }),
  ],
  problems: [],
  hold: null,
  heldAlso: null,
  warnings: [],
};
// What the calendar should see: present and both complaint rows. Notice is done, pay and the first day have passed.
const CALENDAR: ChequeDatesView = {
  steps: [
    PRESENT_AHEAD,
    row({ id: 'notice', day: '2027-01-02', safeDay: '2026-12-30', status: 'done_in_time', doneOn: '2026-12-22',
      counted: counted('bank_information_date', '2026-12-03', '2026-12-04', '2026-12-03') }),
    PAY_PASSED,
    COMPLAINT_FROM_AHEAD,
    COMPLAINT_BY_AHEAD,
  ],
  problems: [],
  hold: null,
  heldAlso: null,
  warnings: [],
};
const MISSING_PRESENT: ChequeDatesView = { steps: [row({ id: 'present', needs: 'cheque_date' }), ...CALENDAR.steps.slice(1)], problems: [], hold: null, heldAlso: null, warnings: [] };
const SUNDAY: ChequeDatesView = { steps: [row({ id: 'complaint_by', day: '2026-11-15', status: 'passed', sunday: true,
  counted: counted('notice_received_date', '2026-09-29', '2026-09-30', '2026-10-15') })], problems: [], hold: null, heldAlso: null, warnings: [] };

const COMING_RULES = fixed(COMING);
const ALL_MISSING_RULES = fixed(ALL_MISSING);
const CALENDAR_RULES = fixed(CALENDAR);
const MISSING_PRESENT_RULES = fixed(MISSING_PRESENT);
const SUNDAY_RULES = fixed(SUNDAY);

// jsdom may have no clipboard at all, so the test sets one on the navigator and takes it away again.
const setClipboard = (value: unknown): void => { Object.defineProperty(navigator, 'clipboard', { value, configurable: true, writable: true }); };

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
});

const renderBox = (over: Partial<Parameters<typeof ChequeDatesBox>[0]> = {}) => render(
  <ChequeDatesBox t={en} lang="en" values={{}} today={TODAY} stamp={STAMP} draftId="draft-1" rules={COMING_RULES}
    onChange={vi.fn()} {...over} />,
);

const stepRow = (name: string): HTMLElement => screen.getByText(name).closest('li') as HTMLElement;

describe('the box and its two date inputs', () => {
  it('has a heading, the intro and the unconfirmed note', () => {
    renderBox();
    expect(screen.getByRole('region', { name: en('cheque.heading') })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: en('cheque.heading') })).toBeInTheDocument();
    expect(screen.getByText(en('cheque.intro'))).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(en('cheque.unconfirmed', { days: '3' }));
  });

  it('labels the two date inputs and says the received date may be refused', () => {
    renderBox();
    expect(screen.getByLabelText(en('cheque.label.bank_information_date'))).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText(en('cheque.label.notice_received_date'))).toHaveAttribute('type', 'date');
    expect(screen.getByText(en('cheque.refused_note'))).toBeInTheDocument();
  });

  it('tells onChange the key and the typed value at once', () => {
    const onChange = vi.fn();
    renderBox({ onChange });
    fireEvent.change(screen.getByLabelText(en('cheque.label.bank_information_date')), { target: { value: '2026-12-03' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('bank_information_date', '2026-12-03');
  });
});

describe('the steps', () => {
  it('shows the step names in the order the rules give, with the day in words', () => {
    renderBox();
    const names = Array.from(document.querySelectorAll('ol > li .cheque__name')).map((node) => node.textContent);
    expect(names).toEqual([
      en('cheque.step.present'), en('cheque.step.notice'), en('cheque.step.pay'),
      en('cheque.step.complaint_from'), en('cheque.step.complaint_by'),
    ]);
    const time = stepRow(en('cheque.step.present')).querySelector('time');
    expect(time).toHaveAttribute('dateTime', '2027-01-15');
    expect(time).toHaveTextContent(dateInWords('2027-01-15', 'en') ?? '');
  });

  it('uses the notice received name when the notice must be received', () => {
    const settings: ChequeDateSettings = { ...CHEQUE_DATE_SETTINGS, noticeMustBe: 'received' };
    renderBox({ settings });
    expect(screen.getByText(en('cheque.step.notice_received'))).toBeInTheDocument();
    expect(screen.queryByText(en('cheque.step.notice'))).toBeNull();
  });

  it('shows a missing date as the prompt, with the field name, and never as a day', () => {
    renderBox({ rules: ALL_MISSING_RULES });
    expect(screen.getAllByText(en('cheque.needs', { field: en('cheque.field.notice_received_date') }))).toHaveLength(3);
    expect(document.querySelectorAll('time')).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /Copy this date/ })).toHaveLength(0);
    expect(screen.queryByText(en('cheque.how'))).toBeNull();
  });

  it('shows the safe day, the counting and the rule under a row with a day', () => {
    renderBox();
    const notice = stepRow(en('cheque.step.notice'));
    expect(notice).toHaveTextContent(en('cheque.safe_day', { date: dateInWords('2026-12-30', 'en') ?? '' }));
    expect(notice).toHaveTextContent(en('cheque.count.from', { field: en('cheque.field.bank_information_date'),
      date: dateInWords('2026-12-03', 'en') ?? '' }));
    expect(notice).toHaveTextContent(en('cheque.rule.notice'));
    expect(notice).toHaveTextContent(en('cheque.how'));
  });
});

describe('the status sentence for each step', () => {
  const statusCases: [string, Partial<ChequeStep> & { id: ChequeStepId }, string, string | null, ChequeDateSettings?][] = [
    ['present done in time', { id: 'present', day: '2027-01-15', status: 'done_in_time', doneOn: '2026-12-01' }, 'cheque.status.done_in_time', '2026-12-01'],
    ['present done late', { id: 'present', day: '2026-12-01', status: 'done_late', doneOn: '2026-12-20' }, 'cheque.status.done_late', '2026-12-20'],
    ['notice near', { id: 'notice', day: '2027-01-02', status: 'near' }, 'cheque.status.near', null],
    ['notice passed', { id: 'notice', day: '2026-12-01', status: 'passed' }, 'cheque.status.passed', null],
    ['notice done in time, sent', { id: 'notice', day: '2027-01-02', status: 'done_in_time', doneOn: '2026-12-22' }, 'cheque.status.notice_in_time', '2026-12-22'],
    ['notice done in time, received', { id: 'notice', day: '2027-01-02', status: 'done_in_time', doneOn: '2026-12-22' }, 'cheque.status.done_in_time', '2026-12-22', { ...CHEQUE_DATE_SETTINGS, noticeMustBe: 'received' }],
    ['pay running', { id: 'pay', day: '2027-01-14', status: 'ahead' }, 'cheque.status.pay_running', null],
    ['pay over', { id: 'pay', day: '2026-12-01', status: 'passed' }, 'cheque.status.pay_over', null],
    ['complaint from, not yet', { id: 'complaint_from', day: '2027-01-14', status: 'ahead' }, 'cheque.status.not_yet', null],
    ['complaint from, can file', { id: 'complaint_from', day: '2026-12-16', status: 'ahead' }, 'cheque.status.from', null],
    ['complaint by ahead', { id: 'complaint_by', day: '2027-02-15', status: 'ahead' }, 'cheque.status.ahead', null],
    ['complaint by near', { id: 'complaint_by', day: '2027-02-15', status: 'near' }, 'cheque.status.near', null],
    ['complaint by passed', { id: 'complaint_by', day: '2026-11-15', status: 'passed' }, 'cheque.status.passed_complaint', null],
  ];

  it.each(statusCases)('says it for %s', (_label, over, key, date, settings) => {
    const stepRowView: ChequeDatesView = { steps: [row({ ...over, counted: counted('cheque_date', '2026-10-15', '2026-10-16') })], problems: [], hold: null, heldAlso: null, warnings: [] };
    renderBox({ rules: fixed(stepRowView), settings });
    const sentence = en(key, date === null ? undefined : { date: dateInWords(date, 'en') ?? '' });
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it('says nothing about status for a missing date', () => {
    renderBox({ rules: ALL_MISSING_RULES });
    expect(screen.queryByText(en('cheque.status.ahead'))).toBeNull();
    expect(screen.queryByText(en('cheque.status.passed'))).toBeNull();
  });

  it('shows the only-if-unpaid note and the Sunday note under the complaint row', () => {
    renderBox({ rules: SUNDAY_RULES });
    const row1 = stepRow(en('cheque.step.complaint_by'));
    expect(row1).toHaveTextContent(en('cheque.only_if_unpaid'));
    expect(row1).toHaveTextContent(en('cheque.sunday'));
  });

  it('leaves the Sunday note out when the day is not a Sunday', () => {
    renderBox();
    expect(screen.queryByText(en('cheque.sunday'))).toBeNull();
    expect(stepRow(en('cheque.step.complaint_by'))).toHaveTextContent(en('cheque.only_if_unpaid'));
  });
});

describe('problems with a typed date', () => {
  it('shows a problem for a box date under its own input, once', () => {
    const view: ChequeDatesView = { steps: ALL_MISSING.steps, problems: [
      { key: 'bank_information_date', problem: 'after_today' },
      { key: 'bank_information_date', problem: 'not_a_date' },
    ], hold: null, heldAlso: null, warnings: [] };
    renderBox({ rules: fixed(view) });
    const message = en('cheque.problem.after_today', { field: en('cheque.field.bank_information_date') });
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(screen.queryByText(en('cheque.problem.not_a_date', { field: en('cheque.field.bank_information_date') }))).toBeNull();
    const input = screen.getByLabelText(en('cheque.label.bank_information_date'));
    expect(input.closest('.cheque__field')).toContainElement(screen.getByText(message));
    expect(input.getAttribute('aria-describedby')).toContain(screen.getByText(message).id);
  });

  it('lists a problem for any other date above the steps, once, and names the earlier date', () => {
    const view: ChequeDatesView = { steps: ALL_MISSING.steps, problems: [
      { key: 'cheque_date', problem: 'before_earlier_step', than: 'presentation_date' },
    ], hold: null, heldAlso: null, warnings: [] };
    renderBox({ rules: fixed(view) });
    const message = en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.cheque_date'), than: en('cheque.field.presentation_date'),
    });
    const found = screen.getAllByText(message);
    expect(found).toHaveLength(1);
    expect(found[0]?.closest('.cheque__field')).toBeNull();
    expect(found[0]?.closest('.cheque')).not.toBeNull();
  });
});

describe('the last safe day', () => {
  it('is shown only while the step is still to be done and that day has not gone', () => {
    renderBox({ rules: CALENDAR_RULES });
    expect(stepRow(en('cheque.step.notice'))).not.toHaveTextContent(dateInWords('2026-12-30', 'en') ?? '');
    cleanup();
    const near: ChequeDatesView = { steps: [row({ id: 'notice', day: '2026-12-24', safeDay: '2026-12-21', status: 'near',
      counted: counted('bank_information_date', '2026-11-24', '2026-11-25', '2026-11-24') })], problems: [], hold: null, heldAlso: null, warnings: [] };
    renderBox({ rules: fixed(near) });
    expect(stepRow(en('cheque.step.notice'))).toHaveTextContent(en('cheque.status.near'));
    expect(stepRow(en('cheque.step.notice'))).not.toHaveTextContent(dateInWords('2026-12-21', 'en') ?? '');
  });
});

describe('a late presentation or a late notice, with the real rules', () => {
  const LATE_NOTICE = { cheque_date: '2026-09-01', presentation_date: '2026-09-10', return_memo_date: '2026-09-12',
    notice_date: '2026-11-30', notice_received_date: '2026-12-05' };
  const LATE_PRESENTATION = { cheque_date: '2026-06-01', presentation_date: '2026-11-20', return_memo_date: '2026-11-22',
    notice_date: '2026-12-01', notice_received_date: '2026-12-03' };
  // A notice counted from the return memo is only doubtful, so its line and held sentence are the milder ones.
  const cases = [
    ['notice', LATE_NOTICE, 'cheque.maybe_late', 'cheque.status.held_maybe_late'],
    ['presentation', LATE_PRESENTATION, 'cheque.late', 'cheque.status.held'],
  ] as const;
  for (const [name, values, line, held] of cases) {
    for (const today of ['2026-12-23', '2027-06-01']) {
      it(`says no complaint can be filed on these dates (${name}, ${today})`, () => {
        renderBox({ rules: chequeDates, values, today });
        expect(screen.getByRole('alert')).toHaveTextContent(en(line));
        for (const key of ['status.from', 'status.passed_complaint', 'status.ahead', 'only_if_unpaid', 'sunday']) {
          expect(screen.queryByText(en(`cheque.${key}`))).toBeNull();
        }
        expect(screen.getAllByText(en(held))).toHaveLength(3);
        expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
      });
    }
  }
  it('gives no such warning when both were in time', () => {
    renderBox({ rules: chequeDates, values: { ...LATE_NOTICE, notice_date: '2026-10-12' }, today: '2026-12-23' });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(screen.queryByText(en('cheque.status.held'))).toBeNull();
    expect(screen.getByRole('button', { name: en('cheque.calendar') })).toBeInTheDocument();
  });
});

describe('copying a day', () => {
  it('copies the day in words and says so in the live region', async () => {
    const copy = vi.fn(async (_text: string) => undefined);
    renderBox({ copy });
    fireEvent.click(screen.getByRole('button', { name: `${en('cheque.copy')} (${en('cheque.step.present')})` }));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(/^Copied: \d+ \w+ \d{4}\.$/); });
    expect(copy).toHaveBeenCalledWith(dateInWords('2027-01-15', 'en'));
  });

  it('says it could not be copied when the copy is refused', async () => {
    const copy = vi.fn(async (_text: string) => { throw new Error('refused'); });
    renderBox({ copy });
    fireEvent.click(screen.getByRole('button', { name: `${en('cheque.copy')} (${en('cheque.step.present')})` }));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(en('cheque.copy_failed')); });
  });

  it('says it could not be copied when there is no clipboard', async () => {
    setClipboard(undefined);
    renderBox();
    fireEvent.click(screen.getByRole('button', { name: `${en('cheque.copy')} (${en('cheque.step.present')})` }));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(en('cheque.copy_failed')); });
  });

  it('copies in the clipboard by default', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    setClipboard({ writeText });
    renderBox();
    fireEvent.click(screen.getByRole('button', { name: `${en('cheque.copy')} (${en('cheque.step.present')})` }));
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(/^Copied: \d+ \w+ \d{4}\.$/); });
    expect(writeText).toHaveBeenCalledWith(dateInWords('2027-01-15', 'en'));
  });
});

// The file is read as one text, with its long lines folded back together.
const unfolded = (text: string): string => text.replace(/\r\n[ \t]/g, '');

describe('the calendar button', () => {
  it('saves one event for each day still to come, and none for a done or missing step', async () => {
    const save = vi.fn((_name: string, _text: string) => undefined);
    renderBox({ rules: CALENDAR_RULES, save });
    fireEvent.click(screen.getByRole('button', { name: en('cheque.calendar') }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0]).toBe('section-138-dates.ics');
    const body = unfolded(save.mock.calls[0]?.[1] ?? '');
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(body).toContain('DTSTART;VALUE=DATE:20270115');
    expect(body).toContain(`SUMMARY:${en('cheque.step.present')} (section 138)`);
    expect(body).toContain(`SUMMARY:${en('cheque.event_safe', { step: `${en('cheque.step.complaint_by')} (section 138)` })}`);
    expect(body).not.toContain('draft-1-s138-notice');
    expect(body).not.toContain('draft-1-s138-pay');
    expect(body).not.toContain('draft-1-s138-complaint_from');
    expect(body).toContain('TRIGGER;RELATED=START:-PT15H');
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(en('cheque.calendar_saved')); });
  });

  it('leaves out the event for a missing step', () => {
    const save = vi.fn((_name: string, _text: string) => undefined);
    renderBox({ rules: MISSING_PRESENT_RULES, save });
    fireEvent.click(screen.getByRole('button', { name: en('cheque.calendar') }));
    const body = unfolded(save.mock.calls[0]?.[1] ?? '');
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).not.toContain('draft-1-s138-present');
  });

  it('is not shown when no step has a day still to come', () => {
    renderBox({ rules: ALL_MISSING_RULES });
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });

  it('writes the same calendar text in Hindi as in English', () => {
    const saveEn = vi.fn((_name: string, _text: string) => undefined);
    const saveHi = vi.fn((_name: string, _text: string) => undefined);
    renderBox({ rules: CALENDAR_RULES, save: saveEn });
    fireEvent.click(screen.getByRole('button', { name: en('cheque.calendar') }));
    cleanup();
    render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={{}} today={TODAY} stamp={STAMP}
      draftId="draft-1" rules={CALENDAR_RULES} onChange={vi.fn()} save={saveHi} /></UiLangProvider>);
    fireEvent.click(screen.getByRole('button', { name: hi('cheque.calendar') }));
    expect(saveHi.mock.calls[0]?.[1]).toBe(saveEn.mock.calls[0]?.[1]);
  });
});

describe('the Hindi screen', () => {
  it('holds no English sentence of this box', () => {
    const { container } = render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={{}} today={TODAY}
      stamp={STAMP} draftId="draft-1" rules={COMING_RULES} onChange={vi.fn()} /></UiLangProvider>);
    const text = container.textContent ?? '';
    for (const key of ['cheque.heading', 'cheque.intro', 'cheque.unconfirmed', 'cheque.refused_note', 'cheque.step.present',
      'cheque.step.complaint_by', 'cheque.status.ahead', 'cheque.status.pay_running', 'cheque.how', 'cheque.copy',
      'cheque.calendar', 'cheque.only_if_unpaid']) {
      expect(text, key).not.toContain(en(key));
    }
    expect(text).toContain(hi('cheque.heading'));
    expect(text).toContain(dateInWords('2027-01-15', 'hi') ?? '#');
  });
});
