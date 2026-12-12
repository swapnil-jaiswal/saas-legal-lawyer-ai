import type { FC } from 'react';
import type { UsageMeterProps } from '../contract';

/** Never show a negative count: a counter can drift past its limit. */
const atLeastZero = (value: number): number => (value > 0 ? value : 0);

const lineForDrafts = (used: number, limit: number, remaining: number): string =>
  `${used} of ${limit} drafts used, ${atLeastZero(remaining)} left`;

const lineForSummaryReview = (used: number, limit: number): string =>
  `${used} of ${limit} summaries and reviews used`;

export const UsageMeter: FC<UsageMeterProps> = ({ usage, loading, error }) => {
  if (loading) {
    return (
      <p className="usage-meter usage-meter--loading" role="status">
        Loading usage…
      </p>
    );
  }

  if (error) {
    return (
      <p className="usage-meter usage-meter--error" role="alert">
        {error}
      </p>
    );
  }

  if (usage === null) {
    return <p className="usage-meter">Usage is not available yet.</p>;
  }

  const draftsAtLimit = usage.drafts.used >= usage.drafts.limit;
  const summaryAtLimit = usage.summaryReview.used >= usage.summaryReview.limit;
  const notices = [
    draftsAtLimit ? 'Draft limit reached for this month. New drafts wait until next month.' : null,
    summaryAtLimit ? 'Summary and review limit reached for this month.' : null,
  ].filter((notice): notice is string => notice !== null);

  return (
    <div className="usage-meter">
      <p>{lineForDrafts(usage.drafts.used, usage.drafts.limit, usage.drafts.remaining)}</p>
      <p>{lineForSummaryReview(usage.summaryReview.used, usage.summaryReview.limit)}</p>
      {notices.length > 0 && <p role="alert">{notices.join(' ')}</p>}
    </div>
  );
};
