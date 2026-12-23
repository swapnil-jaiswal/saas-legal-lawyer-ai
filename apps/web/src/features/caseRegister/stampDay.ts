// The day of a stored stamp as the register shows it: the day on the clock in India, whatever clock wrote the stamp.
import { dateInWordsBy } from '@arzi/core/dateWords';
import { indiaDayOf } from '@arzi/core/indiaTime';

/** "23 December 2026", the day in India in the words of the interface; a stamp that is no real time is shown as held. */
export const stampDay = (stamp: string, t: (key: string) => string): string => {
  const day = indiaDayOf(Date.parse(stamp)) ?? stamp.slice(0, 10);
  return dateInWordsBy(day, t) ?? day;
};
