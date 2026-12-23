// Rows that rest on a conflicted date or on an earlier date that is not typed yet.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import { CHEQUE_DATE_SETTINGS } from '@arzi/core/cheque/contract';
import { dateInWords } from '@arzi/core/dateWords';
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

describe('two dates that conflict hold the rows that rest on them', () => {
  it('holds the notice row when the notice is dated before the return memo', () => {
    renderBox({ values: { return_memo_date: '2026-10-09', notice_date: '2026-10-01' } });
    const row = stepRow(en('cheque.step.notice'));
    expect(row).not.toHaveTextContent(words('2026-11-08'));
    expect(row.querySelector('time')).toBeNull();
    expect(row.querySelector('.cheque__copy')).toBeNull();
    expect(row).toHaveTextContent(en('cheque.status.held_date_problem'));
  });

  it('holds the present row when the presentation is dated before the cheque', () => {
    renderBox({ values: { cheque_date: '2026-09-30', presentation_date: '2026-09-10' } });
    const row = stepRow(en('cheque.step.present'));
    expect(row).not.toHaveTextContent(words('2026-12-30'));
    expect(row.querySelector('time')).toBeNull();
    expect(row.querySelector('.cheque__copy')).toBeNull();
    expect(row).toHaveTextContent(en('cheque.status.held_date_problem'));
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });
});

describe('a complaint date resting on earlier dates that are not typed yet', () => {
  it('holds the pay and complaint rows with only the receipt date typed', () => {
    renderBox({ values: { notice_received_date: '2026-02-12' }, today: '2026-03-01' });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.missing_earlier'));
    for (const name of [en('cheque.step.pay'), en('cheque.step.complaint_from'), en('cheque.step.complaint_by')]) {
      const row = stepRow(name);
      expect(row).toHaveTextContent(en('cheque.status.held_missing'));
      expect(row.querySelector('time')).toBeNull();
      expect(row.querySelector('.cheque__copy')).toBeNull();
    }
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });

  it('shows the hold in Hindi too', () => {
    render(
      <UiLangProvider value="hi">
        <ChequeDatesBox t={hi} lang="hi" values={{ notice_received_date: '2026-02-12' }} today="2026-03-01"
          stamp={STAMP} draftId="draft-1" rules={chequeDates} onChange={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(hi('cheque.missing_earlier'));
    expect(stepRow(hi('cheque.step.complaint_by'))).toHaveTextContent(hi('cheque.status.held_missing'));
  });

  it('shows the notice, pay and complaint days when the information, notice and receipt dates are typed', () => {
    renderBox({ values: { bank_information_date: '2026-01-05', notice_date: '2026-01-20',
      notice_received_date: '2026-02-12' }, today: '2026-03-01' });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(screen.queryByText(en('cheque.status.held_missing'))).toBeNull();
    for (const name of [en('cheque.step.notice'), en('cheque.step.pay'), en('cheque.step.complaint_by')]) {
      expect(stepRow(name).querySelector('time')).not.toBeNull();
    }
  });

  it('does not hold when the earlier dates in the chain are typed', () => {
    renderBox({ values: { cheque_date: '2025-12-01', presentation_date: '2025-12-05', return_memo_date: '2025-12-10',
      bank_information_date: '2026-01-05', notice_date: '2026-01-20', notice_received_date: '2026-02-12' }, today: '2026-03-01' });
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    expect(screen.queryByText(en('cheque.status.held_missing'))).toBeNull();
  });
});

describe('a held row shows no day and offers no copy', () => {
  it('hides the day and copy button on held pay and complaint rows', () => {
    renderBox({ values: { return_memo_date: '2026-10-01', notice_date: '2026-11-05', notice_received_date: '2026-11-10' } });
    for (const name of [en('cheque.step.pay'), en('cheque.step.complaint_from'), en('cheque.step.complaint_by')]) {
      const row = stepRow(name);
      expect(row).toHaveTextContent(en('cheque.status.held_maybe_late'));
      expect(row.querySelector('time')).toBeNull();
      expect(row.querySelector('.cheque__copy')).toBeNull();
    }
    expect(screen.queryByRole('button', { name: en('cheque.calendar') })).toBeNull();
  });
});

describe('a return memo under ask does not replace the bank information date', () => {
  it('holds the pay and complaint rows when the bank information date is missing', () => {
    const save = vi.fn((_name: string, _text: string) => undefined);
    renderBox({
      settings: { ...CHEQUE_DATE_SETTINGS, withoutInformationDate: 'ask' },
      values: { cheque_date: '2025-12-01', presentation_date: '2025-12-05', return_memo_date: '2025-12-10',
        notice_date: '2026-01-20', notice_received_date: '2026-02-12' },
      today: '2026-03-01', save,
    });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.missing_earlier'));
    for (const name of [en('cheque.step.pay'), en('cheque.step.complaint_from'), en('cheque.step.complaint_by')]) {
      const row = stepRow(name);
      expect(row).toHaveTextContent(en('cheque.status.held_missing'));
      expect(row.querySelector('time')).toBeNull();
      expect(row.querySelector('.cheque__copy')).toBeNull();
    }
    expect(stepRow(en('cheque.step.notice')).querySelector('time')).toBeNull();
    const calendar = screen.queryByRole('button', { name: en('cheque.calendar') });
    if (calendar !== null) {
      fireEvent.click(calendar);
      const body = (save.mock.calls[0]?.[1] ?? '').replace(/\r\n[ \t]/g, '');
      expect(body).not.toContain('-s138-pay');
      expect(body).not.toContain('-s138-complaint');
    }
  });
});

describe('a receipt date that cannot be used still says the date line', () => {
  it('shows the date line above the held notice row', () => {
    renderBox({ values: { bank_information_date: '2026-10-01', notice_date: '2026-10-20', notice_received_date: '2026-10-05' } });
    const row = stepRow(en('cheque.step.notice'));
    expect(row).toHaveTextContent(en('cheque.status.held_date_problem'));
    expect(row.querySelector('time')).toBeNull();
    expect(row.querySelector('.cheque__copy')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
  });
});
