// The day of the last export as both export screens write it.
import { dateInWords } from '@arzi/core/dateWords';
import { indiaDayOf } from '@arzi/core/indiaTime';

/** The Indian day of the stored timestamp, written out in words by the app's own date function. */
export const exportTimeText = (value: string, lang: Parameters<typeof dateInWords>[1]): string => {
  const day = indiaDayOf(new Date(value));
  if (day === null) return value;
  return dateInWords(day, lang) ?? value;
};
