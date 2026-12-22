// Admin spend texts (spend-text piece): plain words for money, averages, drafts per allowance, days since the
// period began, overspend and Indian dates. Pure: no clock, no fetch, no storage. No company name appears here.
import { toIndiaTime } from '@arzi/core/indiaTime';

/** Shown instead of NaN, a minus sign or an empty cell. */
const DASH = '—';

const MONTHS: readonly string[] = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const real = (value: number): boolean => Number.isFinite(value);

/** Whole micro-dollars as dollars with two decimals; a dash for null, a negative or a value that is not finite. */
export const moneyText = (micro: number | null): string => {
  if (micro === null || !real(micro) || micro < 0) return DASH;
  return `$${(micro / 1_000_000).toFixed(2)}`;
};

/** Money spent per draft; a dash at 0 drafts or when either value is negative or not finite. */
export const averageText = (micro: number, drafts: number): string => {
  if (!real(micro) || !real(drafts) || micro < 0 || drafts <= 0) return DASH;
  return moneyText(micro / drafts);
};

/**
 * How many drafts the allowance buys at the average spend per draft so far, with one decimal, or the too-early
 * line below 5 drafts. A dash when the average cannot be worked out.
 */
export const draftsPerText = (micro: number, drafts: number, allowanceMicro: number): string => {
  if (!real(micro) || !real(drafts) || !real(allowanceMicro)) return DASH;
  if (micro < 0 || drafts < 0 || allowanceMicro < 0) return DASH;
  if (drafts < 5) return `Too early to say (${drafts} of 5 drafts).`;
  const perDraft = micro / drafts;
  if (!(perDraft > 0)) return DASH;
  const value = allowanceMicro / perDraft;
  if (!real(value)) return DASH;
  return `${value.toFixed(1)} drafts per ${moneyText(allowanceMicro)}, based on ${drafts} drafts.`;
};

/** Days since the period began and days used, with 1 day in the singular. A dash when a value is not finite. */
export const daysText = (since: number, used: number): string => {
  if (!real(since) || !real(used)) return DASH;
  const days = Math.max(0, since);
  const usedDays = Math.max(0, used);
  if (days === 0) {
    if (usedDays === 0) return 'Began today, not used yet.';
    return `Began today, used on ${usedDays} ${usedDays === 1 ? 'day' : 'days'}.`;
  }
  const usedUnit = usedDays === 1 ? 'day' : 'days';
  return `${days} ${days === 1 ? 'day' : 'days'} since the period began, used on ${usedDays} ${usedUnit}.`;
};

/** The days line of one advocate's current allowance. */
export const periodDaysText = daysText;

/** While allowances are only counted: when the current one began and what would end it. A cap of 0 is "No limit",
 *  and a period with no days limit (endsMs not after startMs) has no end date. */
export const windowText = (startMs: number, endsMs: number, microUsd: number, drafts: number): string => {
  const start = indiaDate(startMs);
  const hasEnd = real(endsMs) && real(startMs) && endsMs > startMs;
  const noMoney = microUsd === 0;
  const noDrafts = drafts === 0;
  if (noMoney && noDrafts) {
    return hasEnd
      ? `Counting since ${start}. This allowance would end on ${indiaDate(endsMs)}. No limit on dollars or drafts.`
      : `Counting since ${start}. No limit and no end date.`;
  }
  // Only one cap is 0: "No limit" belongs to that part alone, and there is nothing to compare "whichever comes first".
  if (noMoney) {
    return hasEnd
      ? `Counting since ${start}. This allowance would end on ${indiaDate(endsMs)}, at ${drafts} drafts (no limit on dollars).`
      : `Counting since ${start}. No end date. At ${drafts} drafts (no limit on dollars).`;
  }
  if (noDrafts) {
    return hasEnd
      ? `Counting since ${start}. This allowance would end on ${indiaDate(endsMs)}, at ${moneyText(microUsd)} (no limit on drafts).`
      : `Counting since ${start}. No end date. At ${moneyText(microUsd)} (no limit on drafts).`;
  }
  const caps = `At ${moneyText(microUsd)} or at ${drafts} drafts`;
  return hasEnd
    ? `Counting since ${start}. This allowance would end on ${indiaDate(endsMs)}, ${caps}, whichever comes first.`
    : `Counting since ${start}. No end date. ${caps}.`;
};

/** Money of this month that no current allowance holds. */
export const outsideText = (microUsd: number): string => `Outside the current allowance: ${moneyText(microUsd)}.`;

/** "Over by $1.00." when spend is above the allowance; null when it is not, or a value is not finite. */
export const overText = (spent: number, allowance: number): string | null => {
  if (!real(spent) || !real(allowance)) return null;
  if (spent < 0 || allowance < 0 || spent <= allowance) return null;
  return `Over by ${moneyText(spent - allowance)}.`;
};

/** An instant as the Indian calendar day, like 21 Dec 2026; a dash when the instant is not a real time. */
export const indiaDate = (ms: number): string => {
  if (!real(ms)) return DASH;
  const india = toIndiaTime(ms);
  if (!real(india.getTime())) return DASH;
  return `${india.getUTCDate()} ${MONTHS[india.getUTCMonth()] ?? ''} ${india.getUTCFullYear()}`;
};
