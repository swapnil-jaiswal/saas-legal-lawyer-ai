// One way to write a time on the clock in India in the interface language. Midnight is said as "midnight"
// (आधी रात को in Hindi), as an older Hindi time in the app says सुबह, दोपहर, शाम or रात, never Latin "am" or "pm".
// Null when the value is not a usable instant.
import type { UiLang } from '@arzi/core/signaturesNext';
import { toIndiaTime } from '@arzi/core/indiaTime';

const INDIA = 'Asia/Kolkata';

/** The time on the clock in India: "11:59 pm", "midnight" (आधी रात को in Hindi), "रात 11:59 बजे", "सुबह 9 बजे". */
export const indiaTimeText = (ms: number, lang: UiLang): string | null => {
  if (!Number.isFinite(ms)) return null;
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) return null;
  const india = toIndiaTime(at);
  const hours = india.getUTCHours();
  const minutes = india.getUTCMinutes();
  if (hours === 0 && minutes === 0) {
    if (lang !== 'hi') return 'midnight';
    return 'आधी रात को';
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
