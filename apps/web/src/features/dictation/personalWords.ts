// Personal words for dictation: names of local courts, places and surnames the advocate expects the speech
// service to hear. Kept on this device only, in localStorage through safeStorage, and never logged.
import {
  DICTATION_WORDS_MAX_CHARS,
  DICTATION_WORDS_MAX_COUNT,
  isDictationWords,
} from '@arzi/core/apiDictation';
import { safeStorage } from '../../auth/safeStorage';
import type { GuardedStorage } from '../../auth/safeStorage';

/** The localStorage key of the personal words box. */
export const DICTATION_WORDS_STORAGE_KEY = 'arzi.dictationWords';

const allowedInLine = /[^\p{L}\p{M}\p{N} .-]/gu;
const allowedAll = /[^\p{L}\p{M}\p{N} .\-\r\n]/gu;

/** Drops every character outside letters, digits, spaces, dots and hyphens (in any script); others become spaces. */
export const sanitizeWordsText = (raw: string): string => raw.replace(allowedAll, ' ');

/** Number of words, counted across lines. */
export const countWords = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length;

/** Lines trimmed, spaces inside a line collapsed to one, blank lines and stray characters dropped. */
export const cleanWordsText = (raw: string): string =>
  raw
    .split(/\r?\n/)
    .map((line) => line.replace(allowedInLine, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');

/** Keeps the first words within both limits: at most 40 words and 400 characters in all. */
export const limitWordsText = (text: string): string => {
  const lines: string[] = [];
  let words = 0;
  for (const line of text.split('\n')) {
    const kept: string[] = [];
    for (const word of line.split(' ')) {
      if (word.length === 0) continue;
      if (words >= DICTATION_WORDS_MAX_COUNT) break;
      const candidate = lines.join('\n') + (lines.length > 0 ? '\n' : '') + [...kept, word].join(' ');
      if (candidate.length > DICTATION_WORDS_MAX_CHARS) break;
      kept.push(word);
      words += 1;
    }
    if (kept.length > 0) lines.push(kept.join(' '));
    if (words >= DICTATION_WORDS_MAX_COUNT) break;
  }
  return lines.join('\n');
};

const storageOrNull = (): GuardedStorage | null => {
  try {
    return safeStorage('local');
  } catch {
    return null;
  }
};

/** The saved words as the box shows them, cleaned and inside the limits. A blocked storage reads as empty. */
export const loadStoredWords = (): string => {
  const store = storageOrNull();
  if (store === null) return '';
  try {
    const raw = store.getItem(DICTATION_WORDS_STORAGE_KEY);
    if (typeof raw !== 'string') return '';
    return limitWordsText(cleanWordsText(raw));
  } catch {
    return '';
  }
};

/** Saves the words on this device only. A blocked storage is ignored, never thrown. */
export const saveStoredWords = (raw: string): void => {
  const store = storageOrNull();
  if (store === null) return;
  const text = limitWordsText(cleanWordsText(raw));
  try {
    if (text === '') store.removeItem(DICTATION_WORDS_STORAGE_KEY);
    else store.setItem(DICTATION_WORDS_STORAGE_KEY, text);
  } catch {
    // The box keeps working for this session even when the browser refuses storage.
  }
};

/** Forgets the saved words. */
export const clearStoredWords = (): void => {
  const store = storageOrNull();
  if (store === null) return;
  try {
    store.removeItem(DICTATION_WORDS_STORAGE_KEY);
  } catch {
    // Nothing was saved that this call could remove.
  }
};

/** The words as one request field: lines become spaces. Empty or not valid: ''. */
export const wordsForRequest = (text: string): string => {
  const wire = cleanWordsText(text).replace(/\s+/g, ' ').trim();
  return isDictationWords(wire) ? wire : '';
};

/** The saved words as one request field, read fresh for each piece. */
export const storedWordsForRequest = (): string => wordsForRequest(loadStoredWords());
