import type { FC } from 'react';
import type { UsageMeterProps } from '../contract';
import { useT } from '../i18n/language';
import type { T } from '../contractNext';

/** Never show a negative count: a counter can drift past its limit. */
const atLeastZero = (value: number): number => (value > 0 ? value : 0);

// One count, one whole sentence: Hindi needs a different noun for one than for many, so each count has two keys.
const lineForDrafts = (t: T, used: number, limit: number, remaining: number): string =>
  t(used === 1 ? 'frame.usage.drafts_one' : 'frame.usage.drafts_many', {
    used,
    limit,
    left: atLeastZero(remaining),
  });

const lineForSummaryReview = (t: T, used: number, limit: number): string =>
  t(used === 1 ? 'frame.usage.summaries_one' : 'frame.usage.summaries_many', { used, limit });

export const UsageMeter: FC<UsageMeterProps> = ({ usage, loading, error }) => {
  const t = useT();

  if (loading) {
    return (
      <p className="usage-meter usage-meter--loading" role="status">
        {t('frame.usage.loading')}
      </p>
    );
  }

  if (error) {
    // The error comes from elsewhere: shown as it came, never translated.
    return (
      <p className="usage-meter usage-meter--error" role="alert">
        {error}
      </p>
    );
  }

  if (usage === null) {
    return <p className="usage-meter">{t('frame.usage.not_available')}</p>;
  }

  const draftsAtLimit = usage.drafts.used >= usage.drafts.limit;
  const summaryAtLimit = usage.summaryReview.used >= usage.summaryReview.limit;
  const notices = [
    draftsAtLimit ? t('frame.usage.drafts_at_limit') : null,
    summaryAtLimit ? t('frame.usage.summaries_at_limit') : null,
  ].filter((notice): notice is string => notice !== null);

  return (
    <div className="usage-meter">
      <p>{lineForDrafts(t, usage.drafts.used, usage.drafts.limit, usage.drafts.remaining)}</p>
      <p>{lineForSummaryReview(t, usage.summaryReview.used, usage.summaryReview.limit)}</p>
      {notices.length > 0 && <p role="alert">{notices.join(' ')}</p>}
    </div>
  );
};
