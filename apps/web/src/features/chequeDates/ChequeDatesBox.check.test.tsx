// The check of the review changes: what a row may not say once the dates typed show otherwise.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import { dateInWords } from '@arzi/core/dateWords';
import type { T } from '../../contractNext';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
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

describe('a notice shown as sent by the day it was received', () => {
  const sent = () => en('cheque.status.notice_received_by_then');
  it('says so once the last day has passed', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_received_date: '2026-10-20' } });
    expect(stepRow(en('cheque.step.notice'))).toHaveTextContent(sent());
    expect(stepRow(en('cheque.step.notice'))).not.toHaveTextContent(en('cheque.status.passed'));
  });
  it('asks for nothing more before the last day: no aim, no Sunday advice, no calendar event', () => {
    const save = vi.fn();
    renderBox({ values: { cheque_date: '2026-12-01', bank_information_date: '2026-12-04', notice_received_date: '2026-12-10' }, save });
    const row = stepRow(en('cheque.step.notice'));
    expect(row).toHaveTextContent(sent());
    expect(row).not.toHaveTextContent(en('cheque.safe_day', { date: words('2026-12-31') }));
    expect(row).not.toHaveTextContent(en('cheque.sunday_notice'));
    screen.getByRole('button', { name: en('cheque.calendar') }).click();
    expect(save.mock.calls[0]?.[1]).not.toContain(en('cheque.step.notice'));
  });
  it('does not say so over a notice date that cannot be used', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-09-01', notice_received_date: '2026-10-20' } });
    expect(stepRow(en('cheque.step.notice'))).not.toHaveTextContent(sent());
  });
});

describe('a receipt by the notice’s last day stands for its date', () => {
  it('shows the pay and complaint days with no earlier-dates hold', () => {
    renderBox({ values: { cheque_date: '2026-12-01', bank_information_date: '2026-12-04', notice_received_date: '2026-12-10' } });
    expect(screen.getByRole('alert')).not.toHaveTextContent(en('cheque.missing_earlier'));
    expect(stepRow(en('cheque.step.pay'))).not.toHaveTextContent(en('cheque.status.held_missing'));
    expect(stepRow(en('cheque.step.pay'))).toHaveTextContent(words('2026-12-25'));
    expect(stepRow(en('cheque.step.complaint_from'))).toHaveTextContent(words('2026-12-26'));
    expect(stepRow(en('cheque.step.complaint_by'))).toHaveTextContent(words('2027-01-25'));
  });
});

describe('advice that can no longer be followed, or is not certain', () => {
  it('does not say to send a notice before a Sunday once it is dated as sent', () => {
    renderBox({ values: { bank_information_date: '2026-10-02', notice_date: '2026-10-20' } });
    expect(screen.queryByText(en('cheque.sunday_notice'))).toBeNull();
  });
  it('does not say to send it earlier when the last day has passed', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-12-28' } });
    expect(screen.queryByText(en('cheque.warning.notice_planned_late'))).toBeNull();
    expect(screen.getByText(en('cheque.warning.notice_planned_late_passed'))).toBeInTheDocument();
  });
  it('does not say a complaint can be filed when the last day has passed and only a disputed reading leaves it open', () => {
    renderBox({ values: { cheque_date: '2025-12-01', presentation_date: '2025-12-05', return_memo_date: '2025-12-10',
      bank_information_date: '2026-01-05', notice_date: '2026-01-20', notice_received_date: '2026-02-12' }, today: '2026-03-30' });
    const row = stepRow(en('cheque.step.complaint_from'));
    expect(row).not.toHaveTextContent(en('cheque.status.from'));
    expect(row).toHaveTextContent(en('cheque.status.from_disputed'));
  });
});

describe('dates that contradict each other', () => {
  it('says the received date is before the notice date, and does not call the complaint lost', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-10-20',
      notice_received_date: '2026-10-15' } });
    const message = en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.notice_received_date'), than: en('cheque.field.notice_date'),
    });
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/lost/i);
  });

  it('says the return date is before the notice date, and does not call the complaint lost', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-10-20',
      notice_return_date: '2026-10-15' } });
    const message = en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.notice_return_date'), than: en('cheque.field.notice_date'),
    });
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/lost/i);
  });

  it('says the notice date is before the bank information date, and does not call the complaint lost', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-09-30' } });
    const message = en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.notice_date'), than: en('cheque.field.bank_information_date'),
    });
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/lost/i);
  });

  it('says the notice was sent after its last day when more than 30 days follow the information, and does not call the complaint lost', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-11-05' } });
    expect(screen.getByRole('alert')).toHaveTextContent('after its last day');
    expect(document.body.textContent).not.toMatch(/lost/i);
  });
});

describe('the Hindi note on presenting', () => {
  it('agrees in gender with the word for delay', () => {
    expect(translate('hi', 'cheque.present_note')).toContain('देर हो सकती है');
  });
});
