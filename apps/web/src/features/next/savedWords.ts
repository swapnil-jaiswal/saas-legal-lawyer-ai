// The saved-time half of the start screen's one card line (gf57 point 6), from the draft's own updatedAt stamp on
// the clock in India. The words come from savedCardLine in the core, so the card and the draft speak alike.
import { savedCardLine, type SavedLine } from '@arzi/core/nextStep';
import type { UiLang } from '@arzi/core/signaturesNext';

const dayKey = (at: Date): string => new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

export function savedWordsFor(updatedAt: string, today: string, lang: UiLang): SavedLine | null {
  const at = new Date(updatedAt);
  if (Number.isNaN(at.getTime())) return null;
  const todayAt = new Date(`${today}T12:00:00.000Z`);
  const yesterday = Number.isNaN(todayAt.getTime()) ? '' : dayKey(new Date(todayAt.getTime() - 24 * 3600 * 1000));
  const key = dayKey(at);
  const when = key === today ? 'today' : key === yesterday ? 'yesterday' : 'earlier';
  const time = new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN',
    { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(at);
  const date = new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(at);
  return savedCardLine(when, time, date);
}
