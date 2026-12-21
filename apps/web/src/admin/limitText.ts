// The shared limits form's plain words: minutes from seconds, rupees from micro-USD and the rate, and one value in
// its own screen unit. Pure, no clock, no I/O. No company name appears here.
import type { SharedLimitName } from '@arzi/core/apiAdminLimits';
import { dollars } from './adminAct';

/** Whole minutes, rounded up (used when the ledger's limit is in seconds of dictation). */
export const minutes = (seconds: number): number => Math.ceil(Math.max(0, seconds) / 60);

/** Micro-USD as whole rupees at micro-USD per rupee, Indian digit grouping. 0 when no usable rate is given. */
export const rupees = (micro: number, rate: number): string => {
  if (!Number.isFinite(rate) || rate <= 0) return '0';
  return Math.round(Math.max(0, micro) / rate).toLocaleString('en-IN');
};

/** The lowest value the field accepts, in whole cents or minutes: rounded up, so what the page shows can be typed. */
export const shownLowest = (name: SharedLimitName, value: number): number => {
  const step = name === 'dictation' ? 60 : 10_000;
  return Math.ceil(Math.max(0, value) / step) * step;
};

/** The highest value the field accepts, in whole cents or minutes: rounded down. */
export const shownHighest = (name: SharedLimitName, value: number): number => {
  const step = name === 'dictation' ? 60 : 10_000;
  return Math.floor(Math.max(0, value) / step) * step;
};

/**
 * One limit value in the unit the screen shows: money as dollars (the admin page's shared format), dictation as
 * whole minutes rounded up with the exact seconds beside them.
 */
export const limitValueText = (name: SharedLimitName, value: number): string => {
  if (name !== 'dictation') return dollars(Math.max(0, value));
  const safe = Math.max(0, Math.round(value));
  const whole = minutes(safe);
  return `${whole} ${whole === 1 ? 'minute' : 'minutes'} (${safe} ${safe === 1 ? 'second' : 'seconds'})`;
};
