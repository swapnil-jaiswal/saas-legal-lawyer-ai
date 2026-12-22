// A date box refuses a mistyped year on save: the old value stays shown, the existing field error style says what a
// real date is in English and Hindi, and the box carries the min and max bounds.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftStatus } from '@arzi/core/types';
import { DraftDatesFields } from './DraftDatesFields';

const STATUSES: readonly DraftStatus[] = ['in_progress', 'filed'];
const tEn = (key: string, params?: Record<string, string | number>) => translate('en', key, params);
const tHi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
const values = { status: 'in_progress' as DraftStatus, dueDate: '2026-12-20', urgent: false, nextDate: '2027-01-05', orderNote: '' };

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
