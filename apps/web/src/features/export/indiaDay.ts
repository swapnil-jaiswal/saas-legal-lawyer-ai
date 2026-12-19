// The calendar day a file name carries is the day in India, the advocate's own day. The date the export hook holds
// is a UTC stamp, so just after midnight in India it still shows the day before; this reads the stamp in Asia/Kolkata
// (UTC+05:30 all year, no daylight saving) and gives YYYY-MM-DD.
import type { IsoDate } from '@arzi/core/types';

const INDIA_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export const indiaDay = (at: string): IsoDate => {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return at.slice(0, 10);
  return new Date(ms + INDIA_OFFSET_MS).toISOString().slice(0, 10);
};
