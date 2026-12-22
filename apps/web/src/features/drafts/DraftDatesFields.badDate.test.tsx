// A date box refuses a mistyped year on save: the old value stays shown, the existing field error style says what a
// real date is in English and Hindi, and the box carries the min and max bounds. A year typed digit by digit is
// held on screen and never clears the saved date.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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

/** Chrome reports '' with validity.badInput while a part of the date is blanked or impossible; fireEvent cannot set it. */
const setBadInput = (box: Element, badInput: boolean): void => {
  Object.defineProperty(box, 'validity', { configurable: true, get: () => ({ badInput }) });
};

type PendingSave = { patch: DraftDatesPatch; settle(ok: boolean): void };

/** A parent whose saves settle later, as the Drafts list's store does; only a successful save changes its values. */
const DelayedHarness = ({ initialDue, initialNext, pending, log }: {
  initialDue: string | null;
  initialNext: string | null;
  pending: PendingSave[];
  log: DraftDatesPatch[];
}) => {
  const [current, setCurrent] = useState<DraftDatesValues>({
    status: 'in_progress', dueDate: initialDue, urgent: false, nextDate: initialNext, orderNote: '',
  });
  return (
    <DraftDatesFields
      fieldId="f"
      values={current}
      statuses={STATUSES}
      t={tEn}
      onChange={(patch) => {
        log.push(patch);
        return new Promise<boolean>((resolve) => {
          pending.push({
            patch,
            settle: (ok) => {
              if (ok) {
                setCurrent((before) => ({
                  ...before,
                  ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
                  ...(patch.nextDate !== undefined ? { nextDate: patch.nextDate } : {}),
                }));
              }
              resolve(ok);
            },
          });
        });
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

  it('shows the error on blur for a partial year, resets the box to the saved date, and clears it once complete', () => {
    const log: DraftDatesPatch[] = [];
    render(<Harness dueDate="2026-12-20" nextDate={null} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '0002-12-12' } });
    expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
    fireEvent.blur(due);
    expect(screen.getByText(translate('en', 'date.not_a_date'))).toBeInTheDocument();
    expect(due).toHaveValue('2026-12-20');
    expect(log).toEqual([]);
    fireEvent.change(due, { target: { value: '2027-12-12' } });
    expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
    expect(log).toEqual([{ dueDate: '2027-12-12' }]);
  });

  it('holds an empty value reported with validity.badInput and never clears the saved date', () => {
    for (const label of [/Due date/, /Next date/] as const) {
      const log: DraftDatesPatch[] = [];
      const view = render(<Harness dueDate="2026-12-20" nextDate="2027-01-05" log={log} />);
      const box = screen.getByLabelText(label);
      const saved = label.source?.includes('Due') ? '2026-12-20' : '2027-01-05';
      setBadInput(box, true);
      fireEvent.change(box, { target: { value: '' } });
      expect(box).toHaveValue('');
      expect(log).toEqual([]);
      expect(screen.queryByText(translate('en', 'date.not_a_date'))).toBeNull();
      fireEvent.blur(box);
      expect(box).toHaveValue(saved);
      expect(log).toEqual([]);
      expect(screen.getByText(translate('en', 'date.not_a_date'))).toBeInTheDocument();
      setBadInput(box, false);
      view.unmount();
    }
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

describe('DraftDatesFields: a delayed parent and a failed save', () => {
  it('never lets a late save overwrite newer typing in the box', async () => {
    const pending: PendingSave[] = [];
    const log: DraftDatesPatch[] = [];
    render(<DelayedHarness initialDue="2026-12-20" initialNext={null} pending={pending} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '2027-12-12' } });
    expect(pending).toHaveLength(1);
    expect(due).toHaveValue('2027-12-12');
    // The user retypes the year before the first save settles.
    fireEvent.change(due, { target: { value: '0002-12-12' } });
    expect(due).toHaveValue('0002-12-12');
    await act(async () => {
      pending[0]!.settle(true);
      await Promise.resolve();
    });
    expect(due).toHaveValue('0002-12-12');
    // A later complete date is typed while the first save is still what the parent last stored.
    fireEvent.change(due, { target: { value: '2028-01-01' } });
    expect(pending).toHaveLength(2);
    await act(async () => {
      pending[1]!.settle(true);
      await Promise.resolve();
    });
    expect(due).toHaveValue('2028-01-01');
    expect(log).toEqual([{ dueDate: '2027-12-12' }, { dueDate: '2028-01-01' }]);
  });

  it('resets the box to the stored date when a save fails, for due and next', async () => {
    const pending: PendingSave[] = [];
    const log: DraftDatesPatch[] = [];
    render(<DelayedHarness initialDue="2026-12-20" initialNext="2027-01-05" pending={pending} log={log} />);
    const due = screen.getByLabelText(/Due date/);
    fireEvent.change(due, { target: { value: '2027-12-12' } });
    expect(due).toHaveValue('2027-12-12');
    await act(async () => {
      pending[0]!.settle(false);
      await Promise.resolve();
    });
    expect(due).toHaveValue('2026-12-20');
    const next = screen.getByLabelText(/Next date/);
    fireEvent.change(next, { target: { value: '2028-02-02' } });
    expect(next).toHaveValue('2028-02-02');
    await act(async () => {
      pending[1]!.settle(false);
      await Promise.resolve();
    });
    expect(next).toHaveValue('2027-01-05');
  });
});
