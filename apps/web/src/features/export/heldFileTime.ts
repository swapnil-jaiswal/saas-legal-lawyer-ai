// The last change of a chosen file, as the screen writes it: the browser's own lastModified, on the clock in
// India (Asia/Kolkata), in a fixed shape. English: "22 Dec 2026, 11:45 PM IST". Hindi: the catalogue's own month
// words and clock words. Null when the value is not a usable instant.
import { dateInWords } from '@arzi/core/dateWords';
import { indiaDayOf, toIndiaTime } from '@arzi/core/indiaTime';
import type { UiLang } from '@arzi/core/signaturesNext';
import { indiaTimeText } from '../../i18n/indiaTimeText';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** The time the file last changed, written in the interface language on the Indian clock; null when unusable. */
export const heldFileTimeText = (ms: number, lang: UiLang): string | null => {
  if (!Number.isFinite(ms)) return null;
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return null;
  if (lang === 'hi') {
    const day = indiaDayOf(at);
    const date = day === null ? null : dateInWords(day, 'hi');
    const time = indiaTimeText(ms, 'hi');
    if (date === null || time === null) return null;
    return `${date}, ${time}, भारतीय समय`;
  }
  const india = toIndiaTime(at);
  const hours = india.getUTCHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(india.getUTCMinutes()).padStart(2, '0');
  const meridiem = hours < 12 ? 'AM' : 'PM';
  return `${india.getUTCDate()} ${MONTHS_SHORT[india.getUTCMonth()]} ${india.getUTCFullYear()}, `
    + `${hour12}:${minutes} ${meridiem} IST`;
};
