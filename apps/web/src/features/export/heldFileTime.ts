// The last change of a chosen file, as the screen writes it: the browser's own lastModified, on the clock in
// India (Asia/Kolkata), in a fixed shape. English: "22 Dec 2026, 11:45 pm IST" and "22 Dec 2026, midnight IST".
// Hindi: the catalogue's own month words and the shared India-time words. Null when the value is not a usable
// instant, including 0 (a value some sources give for a file with no change time).
import { dateInWords } from '@arzi/core/dateWords';
import { indiaDayOf, toIndiaTime } from '@arzi/core/indiaTime';
import type { UiLang } from '@arzi/core/signaturesNext';
import { indiaTimeText } from '../../i18n/indiaTimeText';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** The time the file last changed, written in the interface language on the Indian clock; null when unusable. */
export const heldFileTimeText = (ms: number, lang: UiLang): string | null => {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return null;
  const time = indiaTimeText(ms, lang);
  if (time === null) return null;
  if (lang === 'hi') {
    const day = indiaDayOf(at);
    const date = day === null ? null : dateInWords(day, 'hi');
    if (date === null) return null;
    return `${date}, ${time}, भारतीय समय`;
  }
  const india = toIndiaTime(at);
  return `${india.getUTCDate()} ${MONTHS_SHORT[india.getUTCMonth()]} ${india.getUTCFullYear()}, ${time} IST`;
};
