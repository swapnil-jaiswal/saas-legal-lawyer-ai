// The review of 23 December 2026, in the box: what holds back the later rows, the notes that stay in view, and the words.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import { dateInWords } from '@arzi/core/dateWords';
import { CHEQUE_DATE_SETTINGS } from '@arzi/core/cheque/contract';
import type { ChequeDateSettings } from '@arzi/core/cheque/contract';
import type { T } from '../../contractNext';
import { UiLangProvider } from '../../i18n/language';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);
const TODAY = '2026-12-23';
const STAMP = '2026-12-23T08:00:00Z';
const words = (date: string): string => dateInWords(date, 'en') ?? '';

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
});

const renderBox = (over: Partial<Parameters<typeof ChequeDatesBox>[0]> = {}) => render(
  <ChequeDatesBox t={en} lang="en" values={{}} today={TODAY} stamp={STAMP} draftId="draft-1" rules={chequeDates}
    onChange={vi.fn()} {...over} />,
);
const stepRow = (name: string): HTMLElement => screen.getByText(name).closest('li') as HTMLElement;

// Pay, complaint_from and complaint_by all rest on the notice, which was counted from the return memo and sent late.
const MAYBE_LATE = { return_memo_date: '2026-10-01', notice_date: '2026-11-05', notice_received_date: '2026-11-10' };
// The notice's last day passed and the receipt came after it, so nothing shows the notice was sent in time.
const NOT_SHOWN = { bank_information_date: '2026-10-01', notice_received_date: '2026-11-20' };
const LATE_PRESENTATION = { cheque_date: '2026-06-01', presentation_date: '2026-11-20', return_memo_date: '2026-11-22',
  notice_date: '2026-12-01', notice_received_date: '2026-12-03' };

describe('the line that warns, and the held rows under it', () => {
  it('says the notice may be late when it was counted from the return memo, on three held rows', () => {
    renderBox({ values: MAYBE_LATE });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.maybe_late'));
    expect(screen.getAllByText(en('cheque.status.held_maybe_late'))).toHaveLength(3);
    expect(screen.queryByText(en('cheque.status.pay_over'))).toBeNull();
    expect(stepRow(en('cheque.step.pay'))).toHaveTextContent(en('cheque.status.held_maybe_late'));
  });
  it('says a limit has passed with nothing to show it was done, on three held rows', () => {
    renderBox({ values: NOT_SHOWN });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.not_shown'));
    expect(screen.getAllByText(en('cheque.status.held_not_shown'))).toHaveLength(3);
  });
  it('says the presentation is late, with the held sentence for the later rows', () => {
    renderBox({ values: LATE_PRESENTATION });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.late'));
    expect(stepRow(en('cheque.step.pay'))).toHaveTextContent(en('cheque.status.held'));
  });
  it('shows no safe day, no only-if-unpaid note and no calendar event on a held row', () => {
    renderBox({ values: MAYBE_LATE });
    expect(screen.queryByText(en('cheque.safe_day', { date: words('2026-12-23') }))).toBeNull();
    expect(screen.queryByText(en('cheque.only_if_unpaid'))).toBeNull();
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });
});

describe('a notice counted from the return memo', () => {
  it('always says so in view, outside How this was counted', () => {
    renderBox({ values: { return_memo_date: '2026-12-01' } });
    const note = screen.getByText(en('cheque.memo_note'));
    expect(note.closest('details')).toBeNull();
    expect(note.closest('li')).toBe(stepRow(en('cheque.step.notice')));
  });
  it('says a late notice reads as late if counted from the return memo', () => {
    renderBox({ values: { return_memo_date: '2026-10-01', notice_date: '2026-11-05' } });
    expect(stepRow(en('cheque.step.notice'))).toHaveTextContent(
      en('cheque.status.done_late_memo', { date: words('2026-11-05') }));
  });
});

describe('a date that is only disputed', () => {
  it('shows the earlier day and the disputed status for a presentation on the disputed day', () => {
    renderBox({ values: { cheque_date: '2026-04-30', presentation_date: '2026-07-31' }, today: '2026-08-01' });
    const present = stepRow(en('cheque.step.present'));
    expect(present).toHaveTextContent(en('cheque.disputed_note', { date: words('2026-07-31') }));
    expect(present).toHaveTextContent(en('cheque.status.done_disputed', { date: words('2026-07-31') }));
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.maybe_late'));
  });
  it('says the day is disputed while it may still be open, and offers no calendar event for it', () => {
    const save = vi.fn((_name: string, _text: string) => undefined);
    renderBox({ values: { cheque_date: '2026-04-30' }, today: '2026-07-31', save });
    expect(stepRow(en('cheque.step.present'))).toHaveTextContent(en('cheque.status.disputed', { date: words('2026-07-31') }));
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });
  it('says the complaint time has closed, on the first day of the complaint', () => {
    renderBox({ values: { cheque_date: '2025-12-01', presentation_date: '2025-12-05', return_memo_date: '2025-12-10',
      bank_information_date: '2026-01-05', notice_date: '2026-01-20', notice_received_date: '2026-02-12' }, today: '2026-04-01' });
    expect(stepRow(en('cheque.step.complaint_from'))).toHaveTextContent(en('cheque.status.closed'));
  });
});

describe('the present row', () => {
  it('says the cheque must reach the drawer’s own bank by the day, when it was not in time', () => {
    renderBox({ values: { cheque_date: '2026-01-10' } });
    expect(stepRow(en('cheque.step.present'))).toHaveTextContent(en('cheque.present_note'));
  });
  it('leaves that note out when the cheque was presented in time', () => {
    renderBox({ values: { cheque_date: '2026-08-15', presentation_date: '2026-11-15' } });
    expect(screen.queryByText(en('cheque.present_note'))).toBeNull();
  });
  it('gives the rule with the old six months for a cheque dated before 1 April 2012', () => {
    renderBox({ values: { cheque_date: '2012-03-31' } });
    expect(stepRow(en('cheque.step.present'))).toHaveTextContent(en('cheque.rule.present_old'));
  });
  it('gives the rule with the last sentence about a shorter validity for a newer cheque', () => {
    renderBox({ values: { cheque_date: '2026-10-15' } });
    expect(stepRow(en('cheque.step.present'))).toHaveTextContent(en('cheque.rule.present'));
    expect(en('cheque.rule.present')).toContain('check that yourself.');
  });
});

describe('the warnings above the rows', () => {
  it('warns when the bank’s information is dated before the return memo', () => {
    renderBox({ values: { presentation_date: '2026-10-01', return_memo_date: '2026-10-05', bank_information_date: '2026-10-03',
      notice_date: '2026-10-04' } });
    const list = screen.getByText(en('cheque.warning.information_before_memo')).closest('[role="note"]');
    expect(list).not.toBeNull();
    expect(list).toHaveTextContent(en('cheque.warning.information_before_memo'));
  });
  it('warns when the notice is dated after its last day and later than today', () => {
    renderBox({ values: { bank_information_date: '2026-12-01', notice_date: '2027-01-05' } });
    expect(screen.getByText(en('cheque.warning.notice_planned_late'))).toBeInTheDocument();
  });
  it('shows no warning list when nothing needs a check', () => {
    renderBox({ values: { bank_information_date: '2026-12-01', notice_date: '2026-12-31' } });
    expect(screen.queryByText(en('cheque.warning.notice_planned_late'))).toBeNull();
  });
});

describe('the Sunday note on the notice row', () => {
  it('says to send the notice before a Sunday last day', () => {
    renderBox({ values: { bank_information_date: '2026-10-16' }, today: '2026-11-01' });
    expect(stepRow(en('cheque.step.notice'))).toHaveTextContent(en('cheque.sunday_notice'));
  });
});

describe('the unconfirmed note and its margin', () => {
  it('names the 3-day margin from the settings', () => {
    renderBox();
    expect(screen.getByText(en('cheque.unconfirmed', { days: '3' }))).toBeInTheDocument();
  });
  it('leaves the margin out when there is none', () => {
    const settings: ChequeDateSettings = { ...CHEQUE_DATE_SETTINGS, safeDaysBefore: 0 };
    renderBox({ settings });
    expect(screen.getByText(en('cheque.unconfirmed_no_margin'))).toBeInTheDocument();
    expect(screen.queryByText(/margin/)).toBeNull();
  });
});

describe('the Hindi words', () => {
  it('names each date in the same words as its box', () => {
    for (const key of ['cheque_date', 'presentation_date', 'return_memo_date', 'notice_date']) {
      expect(hi(`doctype.date.${key}`)).toContain(hi(`cheque.field.${key}`));
    }
    expect(hi('cheque.label.bank_information_date')).toContain(hi('cheque.field.bank_information_date'));
    expect(hi('cheque.label.notice_received_date')).toContain(hi('cheque.field.notice_received_date'));
  });
  it('says the late complaint rests on these dates, not on them alone', () => {
    expect(hi('cheque.late')).toContain('इन तिथियों के आधार पर दाखिल परिवाद');
    expect(hi('cheque.late')).not.toContain('इन तिथियों पर दाखिल परिवाद');
  });
  it('shows the Hindi notice names in the Hindi screen', () => {
    render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={{ return_memo_date: '2026-12-01' }} today={TODAY}
      stamp={STAMP} draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByText(hi('cheque.memo_note'))).toBeInTheDocument();
  });
});
