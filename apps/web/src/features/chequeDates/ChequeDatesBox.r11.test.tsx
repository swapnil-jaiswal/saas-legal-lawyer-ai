// R11 and R12: what the section 138 dates box shows for impossible receipt dates, a first day after the last
// day, and a receipt-side date typed on its own.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { dateInWords } from '@arzi/core/dateWords';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import type { T } from '../../contractNext';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);
const TODAY = '2026-12-23';
const STAMP = '2026-12-23T08:00:00Z';
const words = (date: string): string => dateInWords(date, 'en') ?? '';

afterEach(() => {
  cleanup();
});

const renderBox = (over: Partial<Parameters<typeof ChequeDatesBox>[0]> = {}) => render(
  <ChequeDatesBox t={en} lang="en" values={{}} today={TODAY} stamp={STAMP} draftId="draft-1" rules={chequeDates}
    onChange={vi.fn()} {...over} />,
);
const stepRow = (name: string): HTMLElement => screen.getByText(name).closest('li') as HTMLElement;

describe('a receipt-side date that cannot be true holds the complaint rows', () => {
  const heldNames = [en('cheque.step.pay'), en('cheque.step.complaint_from'), en('cheque.step.complaint_by')];

  it('holds the complaint rows for a future received date and says which date to correct', () => {
    renderBox({ values: { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_received_date: '2026-12-25', notice_return_date: '2026-11-20' } });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
    expect(screen.getByText(en('cheque.problem.after_today', {
      field: en('cheque.field.notice_received_date'),
    }))).toBeInTheDocument();
    for (const name of heldNames) {
      const row = stepRow(name);
      expect(row).toHaveTextContent(en('cheque.status.held_date_problem'));
      expect(row.querySelector('time')).toBeNull();
    }
    expect(document.body.textContent).not.toContain(words('2027-01-05'));
  });

  it('holds the complaint rows for a received date before the notice', () => {
    renderBox({ values: { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_received_date: '2026-10-15', notice_return_date: '2026-11-20' } });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
    expect(screen.getByText(en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.notice_received_date'), than: en('cheque.field.notice_date'),
    }))).toBeInTheDocument();
    for (const name of heldNames) {
      const row = stepRow(name);
      expect(row).toHaveTextContent(en('cheque.status.held_date_problem'));
      expect(row.querySelector('time')).toBeNull();
    }
    expect(document.body.textContent).not.toContain(words('2027-01-05'));
  });

  it('applies the same rule to a future returned date and a refused date before the notice', () => {
    renderBox({ values: { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_return_date: '2026-12-25' } });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
    expect(screen.getByText(en('cheque.problem.after_today', {
      field: en('cheque.field.notice_return_date'),
    }))).toBeInTheDocument();
    expect(stepRow(en('cheque.step.complaint_by')).querySelector('time')).toBeNull();
    expect(stepRow(en('cheque.step.complaint_by'))).toHaveTextContent(en('cheque.needs', {
      field: en('cheque.field.notice_return_date'),
    }));
    cleanup();
    renderBox({ values: { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_refusal_date: '2026-10-15' } });
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
    expect(screen.getByText(en('cheque.problem.before_earlier_step', {
      field: en('cheque.field.notice_refusal_date'), than: en('cheque.field.notice_date'),
    }))).toBeInTheDocument();
    expect(stepRow(en('cheque.step.complaint_by')).querySelector('time')).toBeNull();
    expect(stepRow(en('cheque.step.complaint_by'))).toHaveTextContent(en('cheque.needs', {
      field: en('cheque.field.notice_refusal_date'),
    }));
  });
});

describe('a first complaint day after the last complaint day', () => {
  it('shows no firm complaint days and asks for the dates to be checked, in English and Hindi', () => {
    const values = { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_received_date: '2026-10-25', notice_return_date: '2026-11-27' };
    const { container, unmount } = renderBox({ values });
    expect(container.textContent).toContain(en('cheque.warning.receipt_dates_order'));
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.warning.receipt_dates_order'));
    expect(screen.getByRole('alert')).not.toHaveTextContent(en('cheque.date_problem'));
    for (const name of [en('cheque.step.complaint_from'), en('cheque.step.complaint_by')]) {
      expect(stepRow(name).querySelector('time')).toBeNull();
      expect(stepRow(name)).toHaveTextContent(en('cheque.status.held_dates_order'));
    }
    expect(container.textContent).not.toContain(words('2026-12-13'));
    expect(container.textContent).not.toContain(words('2026-12-10'));
    unmount();
    const hiBox = render(<ChequeDatesBox t={hi} lang="hi" values={values} today={TODAY} stamp={STAMP} draftId="draft-1"
      rules={chequeDates} onChange={vi.fn()} />);
    expect(hiBox.container.querySelector('.cheque__warnings')).toHaveTextContent(hi('cheque.warning.receipt_dates_order'));
    expect(screen.getByRole('alert')).toHaveTextContent(hi('cheque.warning.receipt_dates_order'));
    expect(screen.getByRole('alert')).not.toHaveTextContent(hi('cheque.date_problem'));
    expect(stepRow(hi('cheque.step.complaint_by')).querySelector('time')).toBeNull();
    expect(stepRow(hi('cheque.step.complaint_by'))).toHaveTextContent(hi('cheque.status.held_dates_order'));
  });

  it('shows no firm complaint days or calendar events when a refusal date makes the first day fall after the last', () => {
    for (const key of ['notice_received_date', 'notice_return_date']) {
      const save = vi.fn((_name: string, _text: string) => undefined);
      const values = { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
        [key]: '2026-10-25', notice_refusal_date: '2026-11-27' };
      const { container, unmount } = renderBox({ values, today: '2026-12-01', save });
      expect(container.textContent).toContain(en('cheque.warning.receipt_dates_order'));
      for (const name of [en('cheque.step.complaint_from'), en('cheque.step.complaint_by')]) {
        expect(stepRow(name).querySelector('time')).toBeNull();
        expect(stepRow(name)).toHaveTextContent(en('cheque.status.held_dates_order'));
      }
      expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.warning.receipt_dates_order'));
      expect(screen.getByRole('alert')).not.toHaveTextContent(en('cheque.date_problem'));
      expect(container.textContent).not.toContain(words('2026-12-13'));
      expect(container.textContent).not.toContain(words('2026-12-10'));
      fireEvent.click(screen.getByRole('button', { name: en('cheque.calendar') }));
      expect(save).toHaveBeenCalled();
      const text = save.mock.calls[0]?.[1] ?? '';
      expect(text).not.toContain('s138-complaint');
      unmount();
    }
  });
});

describe('a receipt-side date typed on its own', () => {
  for (const [lang, t] of [['en', en], ['hi', hi]] as const) {
    for (const key of ['notice_received_date', 'notice_return_date', 'notice_refusal_date']) {
      it(`holds the pay and complaint rows for ${key} alone in ${lang}`, () => {
        render(<ChequeDatesBox t={t} lang={lang} values={{ [key]: '2026-11-01' }} today={TODAY}
          stamp={STAMP} draftId="draft-1" rules={chequeDates} onChange={vi.fn()} />);
        expect(screen.getByRole('alert')).toHaveTextContent(t('cheque.missing_earlier'));
        for (const name of [t('cheque.step.pay'), t('cheque.step.complaint_from'), t('cheque.step.complaint_by')]) {
          const row = stepRow(name);
          expect(row).toHaveTextContent(t('cheque.status.held_missing'));
          expect(row.querySelector('time')).toBeNull();
        }
        cleanup();
      });
    }
  }
});
