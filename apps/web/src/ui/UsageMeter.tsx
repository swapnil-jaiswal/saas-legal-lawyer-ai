import type { FC } from 'react';
import type { UsageMeterProps } from '../contract';
import { useT } from '../i18n/language';
import type { T } from '../contractNext';

/** Never show a negative count: a counter can drift past its limit. */
const atLeastZero = (value: number): number => (value > 0 ? value : 0);

/** The bar never runs past its track, whatever the counter says. */
const shareOfLimit = (used: number, limit: number): string => {
  if (limit <= 0) return '0%';
  const share = Math.min(100, Math.max(0, (used / limit) * 100));
  return `${share}%`;
};

// One count, one whole sentence: Hindi needs a different noun for one than for many, so each count has two keys.
const lineForDrafts = (t: T, used: number, limit: number, remaining: number): string =>
  t(used === 1 ? 'frame.usage.drafts_one' : 'frame.usage.drafts_many', {
    used,
    limit,
    left: atLeastZero(remaining),
  });

const lineForSummaryReview = (t: T, used: number, limit: number): string =>
  t(used === 1 ? 'frame.usage.summaries_one' : 'frame.usage.summaries_many', { used, limit });

// Dictation minutes left today: whole minutes rounded down, and plain words below one minute. Never a colour alone.
const lineForDictation = (t: T, secondsLeftToday: number): string => {
  const seconds = Math.max(0, Math.floor(secondsLeftToday));
  if (seconds < 60) return t('dictation_meter.less_than_a_minute');
  const minutes = Math.floor(seconds / 60);
  return t(minutes === 1 ? 'dictation_meter.minute_left' : 'dictation_meter.minutes_left', { minutes });
};

export const UsageMeter: FC<UsageMeterProps & { compact?: boolean }> = ({
  usage,
  loading,
  error,
  dictation,
  compact = false,
}) => {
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

  // The dictation line shows only while dictation is on and the relay sent a real number, in either form of the meter.
  const showDictation = dictation?.enabled === true && Number.isFinite(dictation.secondsLeftToday);
  const draftsAtLimit = usage.drafts.used >= usage.drafts.limit;
  const summaryAtLimit = usage.summaryReview.used >= usage.summaryReview.limit;
  const notices = [
    draftsAtLimit ? t('frame.usage.drafts_at_limit') : null,
    summaryAtLimit ? t('frame.usage.summaries_at_limit') : null,
  ].filter((notice): notice is string => notice !== null);

  // The quiet form sits in the status row of Due and Drafts: the same words, without the bars. The full card stays in
  // Settings.
  if (compact) {
    return (
      <div className="usage-meter usage-meter--compact">
        <p style={{ margin: 0 }}>
          {lineForDrafts(t, usage.drafts.used, usage.drafts.limit, usage.drafts.remaining)}
          {' · '}
          {lineForSummaryReview(t, usage.summaryReview.used, usage.summaryReview.limit)}
        </p>
        {showDictation ? (
          <p className="figures" style={{ margin: 0 }}>{lineForDictation(t, dictation.secondsLeftToday)}</p>
        ) : null}
        {notices.length > 0 && <p role="alert">{notices.join(' ')}</p>}
      </div>
    );
  }

  return (
    <div className="usage-meter">
      <div className="usage-meter__item">
        <p className="figures">{lineForDrafts(t, usage.drafts.used, usage.drafts.limit, usage.drafts.remaining)}</p>
        <div className="usage-meter__track" aria-hidden="true" style={{ height: 6 }}>
          <div
            className="usage-meter__fill"
            style={{ width: shareOfLimit(usage.drafts.used, usage.drafts.limit), height: '100%' }}
          />
        </div>
      </div>
      <div className="usage-meter__item">
        <p className="figures">
          {lineForSummaryReview(t, usage.summaryReview.used, usage.summaryReview.limit)}
        </p>
        <div className="usage-meter__track" aria-hidden="true" style={{ height: 6 }}>
          <div
            className="usage-meter__fill"
            style={{ width: shareOfLimit(usage.summaryReview.used, usage.summaryReview.limit), height: '100%' }}
          />
        </div>
      </div>
      {showDictation ? (
        <div className="usage-meter__item">
          <p className="figures">{lineForDictation(t, dictation.secondsLeftToday)}</p>
        </div>
      ) : null}
      {notices.length > 0 && <p role="alert">{notices.join(' ')}</p>}
    </div>
  );
};
