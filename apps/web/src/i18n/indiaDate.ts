// One way to write a day on the clock in India in the interface language. The allowance banner's day and the
// reading's "sent on" date both use it, so a Hindi screen writes hi-IN in both places.
import type { UiLang } from '@arzi/core/signaturesNext';

const INDIA = 'Asia/Kolkata';

/** The day on the clock in India, for example "22 December 2026", in the interface language; null when the value
 *  cannot be read. */
export const indiaDateText = (ms: number, lang: UiLang): string | null => {
  if (!Number.isFinite(ms)) return null;
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: INDIA }).format(at);
  } catch {
    return null;
  }
};
