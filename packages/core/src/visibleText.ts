// One shared decision: does a stored value show any visible character on paper? Whitespace, format characters
// (U+200B, U+200C, U+200D, U+2060, U+FEFF, U+00AD, U+180E and the rest of Cf), default-ignorable characters
// (U+3164, U+FFA0, U+115F, U+FE0F and variants), the braille blank U+2800 and combining marks with no base
// character show nothing. Real text is never changed: only the empty-or-not decision reads this.
import { scrubExportText } from './exportRefs';

const VISIBLE_CHARACTER = /[^\s\p{Cf}\p{Default_Ignorable_Code_Point}\u2800\p{M}]/u;

export const hasVisibleText = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  try {
    return VISIBLE_CHARACTER.test(value);
  } catch {
    return false;
  }
};

// A paragraph shows text on paper only if something is left once the export sweeps its leftover placeholder marks: a
// paragraph of only "}}" or "[[]]" prints nothing, so like a paragraph with no text it takes no number and no gap.
export const showsText = (text: string): boolean => hasVisibleText(scrubExportText(text).text);
