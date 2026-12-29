// Invented dates: a refused notice shows its inputs, its last day, its count line and the plain warning.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { dateInWords } from '@arzi/core/dateWords';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import type { T } from '../../contractNext';
import { UiLangProvider } from '../../i18n/language';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);
const hi: T = (key, params) => translate('hi', key, params);

describe('a notice that came back unclaimed or was refused', () => {
  it('shows the two new date inputs in English', () => {
    render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en" values={{}} today="2026-12-23"
      stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByLabelText(en('cheque.label.notice_return_date'))).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText(en('cheque.label.notice_refusal_date'))).toHaveAttribute('type', 'date');
  });

  it('describes the received, return and refusal inputs with the same note', () => {
    render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en" values={{}} today="2026-12-23"
      stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    const note = screen.getByText(en('cheque.refused_note'));
    expect(note.id).not.toBe('');
    for (const key of ['notice_received_date', 'notice_return_date', 'notice_refusal_date']) {
      expect(screen.getByLabelText(en(`cheque.label.${key}`))).toHaveAttribute('aria-describedby',
        expect.stringContaining(note.id));
    }
  });

  it('holds the pay and complaint rows when a return date is typed without the earlier dates', () => {
    const { container } = render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en"
      values={{ notice_return_date: '2026-11-01' }} today="2026-12-23" stamp="2026-12-23T08:00:00Z"
      draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(container.textContent).toContain(en('cheque.missing_earlier'));
  });

  it('says plainly, in English and Hindi, when a late return leaves no day safe on both counts', () => {
    const values = { notice_return_date: '2026-12-02', notice_refusal_date: '2026-11-01' };
    const { container, unmount } = render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en" values={values}
      today="2026-12-23" stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(container.textContent).toContain(en('cheque.warning.notice_refusal_no_day'));
    expect(container.textContent).not.toContain('lost');
    unmount();
    render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={values} today="2026-12-23"
      stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByText(hi('cheque.warning.notice_refusal_no_day'))).toBeInTheDocument();
  });

  it('holds the pay and complaint rows when only the refusal date is typed', () => {
    const { container } = render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en"
      values={{ notice_refusal_date: '2026-11-01' }} today="2026-12-23" stamp="2026-12-23T08:00:00Z"
      draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(container.textContent).toContain(en('cheque.missing_earlier'));
    expect(container.textContent).not.toContain(dateInWords('2026-11-17', 'en') ?? '2026-11-17');
    expect(container.textContent).not.toContain(dateInWords('2026-12-17', 'en') ?? '2026-12-17');
  });

  it('shows the refusal count with the refusal date and the cause of action on the refusal view', () => {
    const values = { bank_information_date: '2026-05-10', notice_date: '2026-05-12',
      notice_return_date: '2026-06-08', notice_refusal_date: '2026-06-01' };
    const { container, unmount } = render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en" values={values}
      today="2026-07-01" stamp="2026-07-01T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(container.textContent).toContain(en('cheque.count.refusal', {
      date: dateInWords('2026-06-01', 'en') ?? '2026-06-01', cause: dateInWords('2026-06-17', 'en') ?? '2026-06-17' }));
    unmount();
    render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={values} today="2026-07-01"
      stamp="2026-07-01T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByText(hi('cheque.count.refusal', {
      date: dateInWords('2026-06-01', 'hi') ?? '2026-06-01', cause: dateInWords('2026-06-17', 'hi') ?? '2026-06-17' }))).toBeInTheDocument();
  });
});
