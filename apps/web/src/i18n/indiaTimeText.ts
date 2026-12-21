// One way to write a time on the clock in India in the interface language. Midnight is said as "midnight"
// (आधी रात को in Hindi by default, and आधी रात in the form without को so a sentence can place को after its own words),
// as an older Hindi time in the app says सुबह, दोपहर, शाम or रात, never Latin "am" or "pm".
// Null when the value is not a usable instant.
import type { UiLang } from '@arzi/core/signaturesNext';
import { toIndiaTime } from '@arzi/core/indiaTime';

const INDIA = 'Asia/Kolkata';

/** The two forms of midnight in Hindi: with को for a sentence that uses the time as it stands, and without को for a
 *  sentence that puts को after its own words. */
export type IndiaTimeForm = 'with_ko' | 'without_ko';

/** The time on the clock in India: "11:59 pm", "midnight" (आधी रात को in Hindi, or आधी रात with 'without_ko'),
 *  "रात 11:59 बजे", "सुबह 9 बजे". */
export const indiaTimeText = (ms: number, lang: UiLang, form: IndiaTimeForm = 'with_ko'): string | null => {
  if (!Number.isFinite(ms)) return null;
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return null;
  const india = toIndiaTime(at);
  const hours = india.getUTCHours();
  const minutes = india.getUTCMinutes();
  if (hours === 0 && minutes === 0) {
    if (lang !== 'hi') return 'midnight';
    return form === 'without_ko' ? 'आधी रात' : 'आधी रात को';
  }
  if (lang === 'hi') {
    const part = hours < 4 ? 'रात' : hours < 12 ? 'सुबह' : hours < 16 ? 'दोपहर' : hours < 20 ? 'शाम' : 'रात';
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return minutes === 0 ? `${part} ${hour12} बजे` : `${part} ${hour12}:${String(minutes).padStart(2, '0')} बजे`;
  }
  try {
    return new Intl.DateTimeFormat('en-IN',
      { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: INDIA }).format(at);
  } catch {
    return null;
  }
};
