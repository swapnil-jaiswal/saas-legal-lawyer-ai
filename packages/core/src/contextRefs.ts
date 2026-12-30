// Paragraph references inside a section sent along as context. Stored text keeps its {{para:<id>}} marks; the model
// reading that context is shown the number the paper prints, or "an earlier paragraph" when the reference has none.
// One function serves the request builders and the preview's readable view, in both languages.
import { applyNumeralScript } from './devanagari';

export type ContextLang = 'en' | 'hi';

/** Where a reference's printed label is read from: a document's labels map, or a single printed-label lookup. */
export interface PrintedLabelSource { get(paragraphId: string): string | undefined }

export const contextLang = (m: { draftLanguage?: 'en' | 'hi' }): ContextLang =>
  (m.draftLanguage === 'hi' ? 'hi' : 'en');

const WORD: Readonly<Record<ContextLang, string>> = { en: 'paragraph', hi: 'अनुच्छेद' };
const FALLBACK: Readonly<Record<ContextLang, string>> = { en: 'an earlier paragraph', hi: 'पिछला अनुच्छेद' };

const REF: Readonly<Record<ContextLang, RegExp>> = {
  en: /((?:paragraphs?|paras?)\s+)?\{\{para:([A-Za-z0-9_-]+)\}\}/gi,
  hi: /((?:अनुच्छेदों|अनुच्छेदो|अनुच्छेद|पैराग्राफ़ों|पैराग्राफ़ो|पैराग्राफ़?|पैराग्राफों|पैराग्राफो?)\s+)?\{\{para:([A-Za-z0-9_-]+)\}\}/gi,
};
const PLURAL: Readonly<Record<ContextLang, RegExp>> = {
  en: /^(?:paragraphs|paras)$/i,
  hi: /^(?:अनुच्छेदों|अनुच्छेदो|पैराग्राफ़ों|पैराग्राफ़ो|पैराग्राफों|पैराग्राफो)$/,
};
// What may stand between two marks of one plural list, as the paper prints it ("paragraphs 1 and 2", "1, 2",
// "1 to 2", "1-2", "1 से 2").
const LIST_JOIN = /^(?:[\s,]+|[\s,]*(?:and|or|to|through|&|और|तथा|एवं|व|या|से)[\s,]*|[\s]*[-–—][\s]*)$/iu;

/**
 * Rewrites every paragraph mark in `text` for a reader of the context. A word already before the mark ("paragraph ",
 * "paragraphs ", "अनुच्छेद " or "अनुच्छेदों ") is taken with it, so the sentence never says it twice; the capital of
 * that word is kept. In a plural list only the first mark carries the word: "paragraphs {{para:a}} and {{para:b}}"
 * prints "paragraphs 1 and 2", never "paragraphs paragraph 1 and paragraph 2".
 */
export const resolveContextText = (text: string, labels: PrintedLabelSource, lang: ContextLang,
  numerals: 'latin' | 'devanagari' = 'latin'): string => {
  let pluralList = false;
  let lastEnd = 0;
  return text.replace(REF[lang], (whole: string, word: string | undefined, id: string | undefined,
    offset: number) => {
    const label = id === undefined ? undefined : labels.get(id);
    const numeral = label === undefined ? undefined
      : numerals === 'devanagari' ? applyNumeralScript(label, 'devanagari') : label;
    const written = word === undefined ? '' : word.trim();
    const plural = word !== undefined && PLURAL[lang].test(written);
    const joined = pluralList && word === undefined && LIST_JOIN.test(text.slice(lastEnd, offset));
    lastEnd = offset + whole.length;
    if (plural) {
      // An unknown first item reads as words, not as a number in a list: a later number keeps its own word.
      pluralList = numeral !== undefined;
      return numeral === undefined ? FALLBACK[lang] : `${written} ${numeral}`;
    }
    if (joined) return numeral ?? FALLBACK[lang];
    pluralList = false;
    const printed = numeral === undefined ? FALLBACK[lang] : `${word === undefined ? WORD[lang] : written} ${numeral}`;
    if (word === undefined || !/^[A-Z]/.test(word)) return printed;
    return printed.charAt(0).toUpperCase() + printed.slice(1);
  });
};
