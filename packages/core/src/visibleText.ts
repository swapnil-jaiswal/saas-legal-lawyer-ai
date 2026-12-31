// One shared decision: does a stored value show any visible character on paper? Whitespace, format characters
// (U+200B, U+200C, U+200D, U+2060, U+FEFF, U+00AD, U+180E and the rest of Cf), default-ignorable characters
// (U+3164, U+FFA0, U+115F, U+FE0F and variants), the braille blank U+2800 and combining marks with no base
// character show nothing. Real text is never changed: only the empty-or-not decision reads this.
import { isNewPaperLayout } from './paperLayout';

const VISIBLE_CHARACTER = /[^\s\p{Cf}\p{Default_Ignorable_Code_Point}\u2800\p{M}]/u;

export const hasVisibleText = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  try {
    return VISIBLE_CHARACTER.test(value);
  } catch {
    return false;
  }
};

// The one rule a printed value reads: a new draft (paperLayout 2) treats an invisible mark alone as blank;
// an old draft keeps the rule it shipped with, where only whitespace trims to blank.
export const hasDraftText = (matter: { paperLayout?: unknown }, value: unknown): boolean =>
  isNewPaperLayout(matter) ? hasVisibleText(value) : typeof value === 'string' && value.trim() !== '';
