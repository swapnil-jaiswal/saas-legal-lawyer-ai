// U11-FRAME: the usage line in Hindi. Both counts, the numbers agree with the noun, and the two limits are said in
// Hindi without the warning being made softer.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { UsageSnapshot } from '@arzi/core/types';
import { UiLangProvider } from '../i18n/language';
import { englishLeft, renderHindi } from '../i18n/testing';
import { UsageMeter } from './UsageMeter';

const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);

const snapshot = (draftsUsed: number, summariesUsed = 0): UsageSnapshot => ({
  month: '2026-12',
  drafts: { used: draftsUsed, limit: 10, remaining: 10 - draftsUsed },
  summaryReview: { used: summariesUsed, limit: 15, remaining: 15 - summariesUsed },
});

describe('UsageMeter in Hindi', () => {
  it('says it is loading in Hindi', () => {
    const { container } = renderHindi(<UsageMeter usage={null} loading={true} />);
    expect(screen.getByRole('status')).toHaveTextContent(hi('frame.usage.loading'));
    expect(englishLeft(container)).toEqual([]);
  });

  it('says usage is not available yet in Hindi', () => {
    const { container } = renderHindi(<UsageMeter usage={null} loading={false} />);
    expect(screen.getByText(hi('frame.usage.not_available'))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('keeps the error text out of the translation and says nothing else in English', () => {
    // The error arrives from elsewhere, so it is data: it stays exactly as it came.
    const { container } = renderHindi(<UsageMeter usage={null} loading={false} error="Zorvan Quillfeather outage" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Zorvan Quillfeather outage');
    expect(englishLeft(container, ['Zorvan Quillfeather outage'])).toEqual([]);
  });

  it('counts many drafts in Hindi', () => {
    const { container } = renderHindi(<UsageMeter usage={snapshot(2, 3)} loading={false} />);
    expect(
      screen.getByText(hi('frame.usage.drafts_many', { used: 2, limit: 10, left: 8 })),
    ).toBeInTheDocument();
    expect(
      screen.getByText(hi('frame.usage.summaries_many', { used: 3, limit: 15 })),
    ).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('counts one draft in Hindi with the noun for one', () => {
    const { container } = renderHindi(<UsageMeter usage={snapshot(1, 1)} loading={false} />);
    expect(
      screen.getByText(hi('frame.usage.drafts_one', { used: 1, limit: 10, left: 9 })),
    ).toBeInTheDocument();
    expect(
      screen.getByText(hi('frame.usage.summaries_one', { used: 1, limit: 15 })),
    ).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('says both limits are reached in Hindi', () => {
    const { container } = renderHindi(<UsageMeter usage={snapshot(10, 15)} loading={false} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(hi('frame.usage.drafts_at_limit'));
    expect(alert).toHaveTextContent(hi('frame.usage.summaries_at_limit'));
    expect(englishLeft(container)).toEqual([]);
  });

  it('reads the same numbers in the new language when the language changes', () => {
    const Screen = ({ lang }: { lang: UiLang }) => (
      <UiLangProvider value={lang}>
        <UsageMeter usage={snapshot(2, 0)} loading={false} />
      </UiLangProvider>
    );
    const { rerender } = render(<Screen lang="en" />);
    expect(screen.getByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    rerender(<Screen lang="hi" />);
    expect(screen.getByText(hi('frame.usage.drafts_many', { used: 2, limit: 10, left: 8 }))).toBeInTheDocument();
    rerender(<Screen lang="en" />);
    expect(screen.getByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
  });

  it('says the dictation minutes left today in Hindi', () => {
    const { container } = renderHindi(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 185 }} />,
    );
    const line = screen.getByText(hi('dictation_meter.minutes_left', { minutes: 3 }));
    expect(line).toBeInTheDocument();
    expect(line).toHaveClass('figures');
    expect(englishLeft(container)).toEqual([]);
  });

  it('says one dictation minute and less than a minute in Hindi', () => {
    const { container, rerender } = renderHindi(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 60 }} />,
    );
    expect(screen.getByText(hi('dictation_meter.minute_left', { minutes: 1 }))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
    rerender(
      <UiLangProvider value="hi">
        <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 59 }} />
      </UiLangProvider>,
    );
    expect(screen.getByText(hi('dictation_meter.less_than_a_minute'))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('says nothing about dictation in Hindi while it is off or missing', () => {
    const { container, rerender } = renderHindi(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: false, secondsLeftToday: 300 }} />,
    );
    expect(container.querySelectorAll('.usage-meter__item')).toHaveLength(2);
    expect(screen.queryByText(new RegExp(hi('dictation_meter.less_than_a_minute').slice(0, 6)))).not.toBeInTheDocument();
    rerender(
      <UiLangProvider value="hi">
        <UsageMeter usage={snapshot(2)} loading={false} />
      </UiLangProvider>,
    );
    expect(container.querySelectorAll('.usage-meter__item')).toHaveLength(2);
    expect(englishLeft(container)).toEqual([]);
  });
});
