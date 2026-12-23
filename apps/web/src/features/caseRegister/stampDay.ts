// The day of a stored stamp as the register shows it: the day on the clock in India, whatever clock wrote the stamp.
import { indiaDayOf } from '@arzi/core/indiaTime';

/** YYYY-MM-DD in India; a stamp that is no real time is shown as it is held. */
export const stampDay = (stamp: string): string => indiaDayOf(Date.parse(stamp)) ?? stamp.slice(0, 10);
