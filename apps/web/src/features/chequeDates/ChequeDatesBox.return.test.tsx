// Invented dates: a refused notice shows its inputs, its last day and the plain warning when no day is left.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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

  it('says plainly, in English and Hindi, when a refusal leaves no day to complain', () => {
    const values = { notice_return_date: '2026-11-20', notice_refusal_date: '2026-11-01' };
    const { container, unmount } = render(<UiLangProvider value="en"><ChequeDatesBox t={en} lang="en" values={values}
      today="2026-12-23" stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(container.textContent).toContain(en('cheque.warning.notice_refusal_no_day'));
    unmount();
    render(<UiLangProvider value="hi"><ChequeDatesBox t={hi} lang="hi" values={values} today="2026-12-23"
      stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByText(hi('cheque.warning.notice_refusal_no_day'))).toBeInTheDocument();
  });
});
