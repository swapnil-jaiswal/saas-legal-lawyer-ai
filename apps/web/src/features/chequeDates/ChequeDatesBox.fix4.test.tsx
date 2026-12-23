import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import type { T } from '../../contractNext';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);
const TODAY = '2026-12-23';
const STAMP = '2026-12-23T08:00:00Z';

// The cheque was presented after the cheque date, but the notice date is before the return memo: a date problem.
// The notice is then counted from the return memo and is not shown in time, so the box says both.
const MEMO_FIRST = {
  cheque_date: '2026-01-01', return_memo_date: '2026-02-01', notice_date: '2026-01-15',
};

afterEach(() => {
  cleanup();
});

const renderBox = (values: Record<string, string>) => {
  render(
    <ChequeDatesBox t={en} lang="en" values={values} today={TODAY} stamp={STAMP} draftId="draft-1" rules={chequeDates}
      onChange={vi.fn()} save={vi.fn()} />,
  );
};

describe('a date problem says the hold it stands in front of, the date line first', () => {
  it('shows the date line, then the line that a step is not shown in time', () => {
    renderBox(MEMO_FIRST);
    const lines = Array.from(screen.getByRole('alert').querySelectorAll('p')).map((p) => p.textContent);
    expect(lines).toEqual([en('cheque.date_problem'), en('cheque.not_shown')]);
  });

  it('uses the new wording for the date line and the held sentence', () => {
    expect(en('cheque.date_problem')).toBe('One of the dates you typed cannot be used. Correct it before you rely on the days shown.');
    expect(en('cheque.status.held_date_problem')).toBe('Do not rely on this day yet: one of the dates needs correcting.');
  });

  it('has no "above" in the Hindi date line', () => {
    expect(hi('cheque.date_problem')).not.toContain('ऊपर');
    expect(hi('cheque.status.held_date_problem')).not.toContain('एक पिछली तिथि');
  });
});
