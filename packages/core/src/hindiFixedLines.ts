// Fixed English words and lines a Hindi paper still prints (VERSUS, Place, Date, the opening lines of an affidavit
// and the prayer, the verification clause, ...). One table, one function: the Hindi proposed here is not yet
// confirmed by a certified translator, so it prints only when the draft prints Hindi AND the caller passes
// `hindiLines: true` (the web app turns that on only for VITE_HINDI_LINES === 'on'). With the option off, every
// paper prints exactly its English, letter for letter. Core never reads the environment.
import type { PrintLanguage } from './hindiPrint';
import { printLanguageOf } from './hindiPrint';

export interface HindiFixedLine {
  /** The English the paper prints today: the whole line, or a stable key for a line built in code. */
  en: string;
  /** The Hindi proposed for it, not yet confirmed by a translator. */
  hi: string;
  /** A short note where a second form is common. */
  note?: string;
}

export const HINDI_FIXED_LINES: readonly HindiFixedLine[] = [
  { en: 'VERSUS', hi: 'बनाम' },
  { en: 'Place:', hi: 'स्थान:' },
  { en: 'Date:', hi: 'दिनांक:' },
];

const BY_EN: ReadonlyMap<string, string> = new Map(
  HINDI_FIXED_LINES.map((entry) => [entry.en, entry.hi] as const),
);

export interface HindiFixedLineOptions {
  /** The draft's whole matter, or its print language. */
  matter?: { draftLanguage?: 'en' | 'hi' };
  language?: PrintLanguage;
  /** True only when the caller's switch (VITE_HINDI_LINES === 'on') is on. */
  hindiLines?: boolean;
}

/**
 * The one function every printed surface reads: returns the proposed Hindi of a fixed English line when the draft
 * prints Hindi and the switch is on, else the English exactly as given.
 */
export const hindiFixedLine = (english: string, options: HindiFixedLineOptions = {}): string => {
  const language = options.language ?? (options.matter === undefined ? 'en' : printLanguageOf(options.matter));
  if (language !== 'hi' || options.hindiLines !== true) return english;
  return BY_EN.get(english) ?? english;
};
