import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import type { T } from '../../contractNext';
import { UiLangProvider } from '../../i18n/language';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);
const TODAY = '2026-12-23';
const STAMP = '2026-12-23T08:00:00Z';

// The presentation is dated before the cheque. The pay and complaint rows are still to come and the notice is counted
// from the bank's information, so it is still to come too.
const WRONG = {
  cheque_date: '2026-10-01', presentation_date: '2026-09-30', bank_information_date: '2026-12-03', notice_received_date: '2026-12-20',
};

afterEach(() => {
  cleanup();
});

const renderBox = (values: Record<string, string>, save = vi.fn((_name: string, _text: string) => undefined)) => {
  render(
    <ChequeDatesBox t={en} lang="en" values={values} today={TODAY} stamp={STAMP} draftId="draft-1" rules={chequeDates}
      onChange={vi.fn()} save={save} />,
  );
  return save;
};

const stepRow = (name: string): HTMLElement => screen.getByText(name).closest('li') as HTMLElement;
const unfolded = (text: string): string => text.replace(/\r\n[ \t]/g, '');

describe('a date that cannot be used holds the pay and complaint rows', () => {
  it('says so above the rows and holds each row that rests on the date', () => {
    renderBox(WRONG);
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'));
    expect(screen.getAllByText(en('cheque.status.held_date_problem'))).toHaveLength(4);
    expect(stepRow(en('cheque.step.present'))).toHaveTextContent(en('cheque.status.held_date_problem'));
    expect(stepRow(en('cheque.step.pay')).querySelector('.cheque__safe')).toBeNull();
    expect(stepRow(en('cheque.step.complaint_by')).querySelector('.cheque__safe')).toBeNull();
  });

  it('keeps the calendar file free of pay and complaint events', () => {
    // The notice date is before the bank's information: the present row is not on that date and keeps its event.
    const save = renderBox({ ...WRONG, presentation_date: '', return_memo_date: '2026-11-10',
      notice_date: '2026-11-05', bank_information_date: '2026-11-11' });
    fireEvent.click(screen.getByRole('button', { name: en('cheque.calendar') }));
    const body = unfolded(save.mock.calls[0]?.[1] ?? '');
    expect(body).toContain('draft-1-s138-present');
    expect(body).not.toContain('-s138-pay');
    expect(body).not.toContain('-s138-complaint');
  });

  it('says the same in Hindi', () => {
    render(
      <UiLangProvider value="hi">
        <ChequeDatesBox t={hi} lang="hi" values={WRONG} today={TODAY} stamp={STAMP} draftId="draft-1" rules={chequeDates}
          onChange={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(hi('cheque.date_problem'));
    expect(screen.getAllByText(hi('cheque.status.held_date_problem'))).toHaveLength(4);
  });

  it('clears the hold once the date is corrected', () => {
    renderBox({ ...WRONG, presentation_date: '2026-11-02' });
    expect(screen.queryByText(en('cheque.date_problem'))).toBeNull();
    expect(screen.queryAllByText(en('cheque.status.held_date_problem'))).toHaveLength(0);
  });
});
