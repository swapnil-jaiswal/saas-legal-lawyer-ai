// The calendar day the app treats as today: the day on India's clock, whatever time zone this machine keeps.
import type { IsoDate } from '@arzi/core/types';
import { indiaDay } from '@arzi/core/indiaTime';

/** Today's Indian calendar day, so a due date matches the day the advocate sees. */
export const todayIso = (now: Date | number = Date.now()): IsoDate => indiaDay(now);
