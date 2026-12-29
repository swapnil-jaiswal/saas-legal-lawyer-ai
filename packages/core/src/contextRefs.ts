// Paragraph references inside a section sent along as context. Stored text keeps its {{para:<id>}} marks; the model
// reading that context is shown the number the paper prints, or "an earlier paragraph" when the reference has none.
// One function serves the request builders and the preview's readable view, in both languages.
import { applyNumeralScript } from './devanagari';

export type ContextLang = 'en' | 'hi';

export const contextLang = (m: { draftLanguage?: 'en' | 'hi' }): ContextLang =>
  (m.draftLanguage === 'hi' ? 'hi' : 'en');

const WORD: Readonly<Record<ContextLang, string>> = { en: 'paragraph', hi: 'अनुच्छेद' };
const FALLBACK: Readonly<Record<ContextLang, string>> = { en: 'an earlier paragraph', hi: 'पिछला अनुच्छेद' };

const REF: Readonly<Record<ContextLang, RegExp>> = {
  en: /((?:paragraph)\s+)?\{\{para:([A-Za-z0-9_-]+)\}\}/gi,
  hi: /((?:अनुच्छेद|पैराग्राफ़?)\s+)?\{\{para:([A-Za-z0-9_-]+)\}\}/gi,
};

/**
 * Rewrites every paragraph mark in `text` for a reader of the context. A word already before the mark ("paragraph "
 * or "अनुच्छेद ") is taken with it, so the sentence never says it twice; the capital of that word is kept.
 */
export const resolveContextText = (text: string, labels: ReadonlyMap<string, string>, lang: ContextLang,
  numerals: 'latin' | 'devanagari' = 'latin'): string => text.replace(REF[lang], (whole: string, word: string | undefined,
  id: string | undefined) => {
    const label = id === undefined ? undefined : labels.get(id);
    const printed = label === undefined ? FALLBACK[lang]
      : `${WORD[lang]} ${numerals === 'devanagari' ? applyNumeralScript(label, 'devanagari') : label}`;
    if (word === undefined || !/^[A-Z]/.test(word)) return printed;
    return printed.charAt(0).toUpperCase() + printed.slice(1);
  });
