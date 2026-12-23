// The usage meter when a monthly limit is zero (means "none"): it says nothing is allowed on the account and
// never promises that new drafts will wait only until next month.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { UsageSnapshot } from '@arzi/core/types';
import { UiLangProvider } from '../i18n/language';
import { englishLeft } from '../i18n/testing';
import { UsageMeter } from './UsageMeter';

const hi = (key: string) => translate('hi', key);

const noneAllowed: UsageSnapshot = {
  month: '2026-12',
  drafts: { used: 0, limit: 0, remaining: 0 },
  summaryReview: { used: 0, limit: 0, remaining: 0 },
};

describe('UsageMeter with a monthly limit of zero', () => {
  it('says nothing is allowed instead of promising the next month', () => {
    render(<UsageMeter usage={noneAllowed} loading={false} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Drafts are not allowed on this account.');
    expect(alert).toHaveTextContent('Summaries and reviews are not allowed on this account.');
    expect(alert.textContent ?? '').not.toMatch(/next month/i);
  });

  it('says the same in Hindi', () => {
    const { container } = render(
      <UiLangProvider value="hi">
        <UsageMeter usage={noneAllowed} loading={false} />
      </UiLangProvider>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(hi('frame.usage.drafts_none'));
    expect(alert).toHaveTextContent(hi('frame.usage.summaries_none'));
    expect(englishLeft(container)).toEqual([]);
  });

  it('still says the monthly limit is reached when the limit is not zero', () => {
    const atLimit: UsageSnapshot = {
      month: '2026-12',
      drafts: { used: 10, limit: 10, remaining: 0 },
      summaryReview: { used: 15, limit: 15, remaining: 0 },
    };
    render(<UsageMeter usage={atLimit} loading={false} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Draft limit reached for this month. New drafts wait until next month.');
    expect(alert).toHaveTextContent('Summary and review limit reached for this month.');
  });
});
