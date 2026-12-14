// The day of the last export as both export screens write it.
import { dateInWords } from '@arzi/core/dateWords';

/** The local day of the stored timestamp, written out in words by the app's own date function. */
export const exportTimeText = (value: string, lang: Parameters<typeof dateInWords>[1]): string => {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const day = `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return dateInWords(day, lang) ?? value;
};
