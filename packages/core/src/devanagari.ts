// Devanagari numerals and script detection (piece N-10-hindi-document). Pure.
import type { ApplyNumeralScriptFn, HasDevanagariFn, ToDevanagariDigitsFn } from './signaturesNext'

// U+0966 is DEVANAGARI DIGIT ZERO; the digits run without a break to U+096F (nine).
const DEVANAGARI_ZERO = 0x0966;
const ASCII_ZERO = 0x30;
// Only the ten ASCII digits are rewritten. Arabic-Indic digits, already-Devanagari digits, roman numerals, letters,
// brackets and stops all pass through untouched.
const ASCII_DIGIT = /[0-9]/g;

export const toDevanagariDigits: ToDevanagariDigitsFn = (text) =>
  text.replace(ASCII_DIGIT, (digit) => String.fromCharCode(DEVANAGARI_ZERO + digit.charCodeAt(0) - ASCII_ZERO));

export const applyNumeralScript: ApplyNumeralScriptFn = (label, script) =>
  (script === 'devanagari' ? toDevanagariDigits(label) : label);

// The Devanagari block, U+0900 to U+097F, covers the letters, the vowel signs and the digits.
const DEVANAGARI = /[\u0900-\u097F]/;

export const hasDevanagari: HasDevanagariFn = (text) => DEVANAGARI.test(text);
