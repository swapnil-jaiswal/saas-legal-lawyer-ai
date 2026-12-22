// A date box refuses a mistyped year on save: the old value stays shown, the existing field error style says what a
// real date is in English and Hindi, and the box carries the min and max bounds. A year typed digit by digit is
// held on screen and never clears the saved date.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftStatus } from '@arzi/core/types';
import { DraftDatesFields } from './DraftDatesFields';
import type { DraftDatesPatch, DraftDatesValues } from './DraftDatesFields';

const STATUSES: readonly DraftStatus[] = ['in_progress', 'filed'];
const tEn = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const tHi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
const values = { status: 'in_progress' as DraftStatus, dueDate: '2026-12-20', urgent: false, nextDate: '2027-01-05', orderNote: '' };
const DIGITS = ['0002-12-12', '0020-12-12', '0202-12-12', '2027-12-12'] as const;

/** A parent that writes each patch into its values at once, as the list and the Due sheet do. */
const Harness = ({ dueDate, nextDate, log }: {
  dueDate: string | null;
  nextDate: string | null;
  log: DraftDatesPatch[];
}) => {
  const [current, setCurrent] = useState<DraftDatesValues>({
    status: 'in_progress', dueDate, urgent: false, nextDate, orderNote: '',
  });
  return (
    <DraftDatesFields
      fieldId="f"
      values={current}
      statuses={STATUSES}
      t={tEn}
      onChange={(patch) => {
        log.push(patch);
        setCurrent((before) => ({
          ...before,
          ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
          ...(patch.nextDate !== undefined ? { nextDate: patch.nextDate } : {}),
        }));
      }}
    />
  );
};

describe('DraftDatesFields bad date', () => {
  it('has a max of 9999-12-31 and a sensible min on both date boxes', () => {
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={vi.fn()} t={tEn} />);
    for (const label of [/Due date/, /Next date/]) {
      const box = screen.getByLabelText(label);
      expect(box).toHaveAttribute('max', '9999-12-31');
      expect(box).toHaveAttribute('min', '1000-01-01');
    }
  });

  it('refuses 20266, keeps the old value and shows the error in English', () => {
    const onChange = vi.fn();
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={tEn} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '20266-01-05' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(due).toHaveValue('2026-12-20');
    expect(screen.getByText(translate('en', 'date.not_a_date'))).toBeInTheDocument();
    fireEvent.blur(due);
    expect(due).toHaveValue('2026-12-20');
    expect(screen.getByText(translate('en', 'date.not_a_date'))).toBeInTheDocument();
  });

  it('shows the error in Hindi too', () => {
    const onChange = vi.fn();
    render(<DraftDatesFields fieldId="f" values={values} statuses={STATUSES} onChange={onChange} t={tHi} />);
    const next = screen.getByLabelText(/अगली तिथि/);
    fireEvent.change(next, { target: { value: '20266-01-05' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(next).toHaveValue('2027-01-05');
    const message = screen.getByText(translate('hi', 'date.not_a_date'));
    expect(message).toBeInTheDocument();
    expect(message.textContent).toMatch(/[\u0900-\u097F]/);
  });
});

describe('DraftDatesFields: a year typed digit by digit', () => {
  it('fills an empty due date and saves only the complete 2027-12-12', () => {
    const log: DraftDatesPatch[] = [];
    render(<Harness dueDate={null} nextDate={null} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    for (const value of DIGITS.slice(0, -1)) {
      fireEvent.change(due, { target: { value } });
      expect(due).toHaveValue(value);
      expect(log).toEqual([]);
      expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
    }
    fireEvent.change(due, { target: { value: DIGITS[3] } });
    expect(due).toHaveValue('2027-12-12');
    expect(log).toEqual([{ dueDate: '2027-12-12' }]);
    expect(log.some((patch) => patch.dueDate === null)).toBe(false);
  });

  it('keeps a saved due date while the year is retyped and never clears it in between', () => {
    const log: DraftDatesPatch[] = [];
    render(<Harness dueDate="2026-12-20" nextDate={null} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    for (const value of DIGITS.slice(0, -1)) {
      fireEvent.change(due, { target: { value } });
      expect(due).toHaveValue(value);
      expect(log).toEqual([]);
    }
    fireEvent.change(due, { target: { value: DIGITS[3] } });
    expect(due).toHaveValue('2027-12-12');
    expect(log).toEqual([{ dueDate: '2027-12-12' }]);
    expect(log.some((patch) => patch.dueDate === null)).toBe(false);
  });

  it('does the same for the next-date box, empty and holding a date', () => {
    for (const start of [null, '2027-01-05'] as const) {
      const log: DraftDatesPatch[] = [];
      const view = render(<Harness dueDate={null} nextDate={start} log={log} />);
      const next = screen.getByLabelText(/Next date/);
      for (const value of DIGITS.slice(0, -1)) {
        fireEvent.change(next, { target: { value } });
        expect(next).toHaveValue(value);
        expect(log).toEqual([]);
      }
      fireEvent.change(next, { target: { value: DIGITS[3] } });
      expect(next).toHaveValue('2027-12-12');
      expect(log).toEqual([{ nextDate: '2027-12-12', nextDateFrom: 'advocate' }]);
      expect(log.some((patch) => patch.nextDate === null)).toBe(false);
      view.unmount();
    }
  });

  it('shows the error on blur for a partial year, and clears it once the date is complete', () => {
    const log: DraftDatesPatch[] = [];
    render(<Harness dueDate="2026-12-20" nextDate={null} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '0002-12-12' } });
    expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
    fireEvent.blur(due);
    expect(screen.getByText(translate('en', 'date.not_a_date'))).toBeInTheDocument();
    expect(log).toEqual([]);
    fireEvent.change(due, { target: { value: '2027-12-12' } });
    expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
    expect(log).toEqual([{ dueDate: '2027-12-12' }]);
  });

  it('clears the date when the box is cleared on purpose', () => {
    const log: DraftDatesPatch[] = [];
    render(<Harness dueDate="2026-12-20" nextDate="2027-01-05" log={log} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '' } });
    expect(due).toHaveValue('');
    expect(log).toEqual([{ dueDate: null }]);
    const next = screen.getByLabelText(/Next date/);
    fireEvent.change(next, { target: { value: '' } });
    expect(next).toHaveValue('');
    expect(log).toEqual([{ dueDate: null }, { nextDate: null, nextDateFrom: 'advocate' }]);
  });
});
