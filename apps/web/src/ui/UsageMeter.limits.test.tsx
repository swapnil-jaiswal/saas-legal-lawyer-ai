// The usage meter when a monthly limit is one: the English noun agrees with the limit and the Hindi noun
// still agrees with the number used.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { UsageSnapshot } from '@arzi/core/types';
import { UiLangProvider } from '../i18n/language';
import { englishLeft } from '../i18n/testing';
import { UsageMeter } from './UsageMeter';

const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);

const inHindi = (usage: UsageSnapshot) => (
  <UiLangProvider value="hi">
    <UsageMeter usage={usage} loading={false} />
  </UiLangProvider>
);

const snapshot = (drafts: { used: number; limit: number }, summaries = { used: 0, limit: 15 }): UsageSnapshot => ({
  month: '2026-12',
  drafts: { ...drafts, remaining: Math.max(0, drafts.limit - drafts.used) },
  summaryReview: { ...summaries, remaining: Math.max(0, summaries.limit - summaries.used) },
});

describe('UsageMeter with a limit of one', () => {
  it('says one draft, not one drafts, in English', () => {
    const { rerender } = render(<UsageMeter usage={snapshot({ used: 0, limit: 1 })} loading={false} />);
    expect(screen.getByText('0 of 1 draft used, 1 left')).toBeInTheDocument();
    rerender(<UsageMeter usage={snapshot({ used: 1, limit: 1 })} loading={false} />);
    expect(screen.getByText('1 of 1 draft used, 0 left')).toBeInTheDocument();
  });

  it('says one summary and review, not one summaries and reviews, in English', () => {
    const { rerender } = render(
      <UsageMeter usage={snapshot({ used: 0, limit: 10 }, { used: 0, limit: 1 })} loading={false} />,
    );
    expect(screen.getByText('0 of 1 summary and review used')).toBeInTheDocument();
    rerender(<UsageMeter usage={snapshot({ used: 0, limit: 10 }, { used: 1, limit: 1 })} loading={false} />);
    expect(screen.getByText('1 of 1 summary and review used')).toBeInTheDocument();
  });

  it('keeps the Hindi noun agreeing with the number used when the limit is one', () => {
    const { container, rerender } = render(inHindi(snapshot({ used: 0, limit: 1 }, { used: 0, limit: 1 })));
    expect(screen.getByText(hi('frame.usage.drafts_many', { used: 0, limit: 1, left: 1 }))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.usage.summaries_many', { used: 0, limit: 1 }))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
    rerender(inHindi(snapshot({ used: 1, limit: 1 }, { used: 1, limit: 1 })));
    expect(screen.getByText(hi('frame.usage.drafts_one', { used: 1, limit: 1, left: 0 }))).toBeInTheDocument();
    expect(screen.getByText(hi('frame.usage.summaries_one', { used: 1, limit: 1 }))).toBeInTheDocument();
  });
});
