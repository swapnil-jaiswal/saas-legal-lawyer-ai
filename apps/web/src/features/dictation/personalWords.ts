// Personal words for dictation: names of local courts, places and surnames the advocate expects the speech
// service to hear. Kept in this browser, under the signed-in account's own key, and never logged.
// The words are cleared on sign-out and never read for another account.
import {
  DICTATION_WORDS_MAX_CHARS,
  DICTATION_WORDS_MAX_COUNT,
  isDictationWords,
} from '@arzi/core/apiDictation';
import { safeStorage } from '../../auth/safeStorage';
import type { GuardedStorage } from '../../auth/safeStorage';

/** The old device-wide localStorage key of the personal words box. Never read; deleted when seen. */
export const DICTATION_WORDS_STORAGE_KEY = 'arzi.dictationWords';

/** Every account's words live under this prefix followed by the account key. */
export const DICTATION_WORDS_KEY_PREFIX = `${DICTATION_WORDS_STORAGE_KEY}.`;

/** The localStorage key of one account's personal words. */
export const dictationWordsStorageKey = (accountKey: string): string =>
  `${DICTATION_WORDS_KEY_PREFIX}${encodeURIComponent(accountKey)}`;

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

// The account whose words this browser may load, save and send. Null while nobody is signed in: no words are
// read or sent then, and a save has nowhere to go.
let activeAccount: string | null = null;
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) listener();
};

/** The account whose words are live now, or null between sign-ins. */
export const personalWordsAccount = (): string | null => activeAccount;

/** One listener for account changes, for useSyncExternalStore. */
export const subscribePersonalWordsAccount = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * The old device-wide words belong to no account, so they are never given to one: the old key is deleted as
 * soon as this module loads and again whenever an account is tracked, and its contents are never read.
 */
export const dropLegacyWords = (): void => {
  const store = storageOrNull();
  if (store === null) return;
  try {
    store.removeItem(DICTATION_WORDS_STORAGE_KEY);
  } catch {
    // A refused delete leaves the old words where they are; they are still never read.
  }
};

// Delete the old device-wide words on first load, before any account signs in.
dropLegacyWords();

/** Deletes every account-keyed words entry except the one for the account signing in now. */
const clearOtherAccountsWords = (keepAccountKey: string): void => {
  const store = storageOrNull();
  if (store === null) return;
  const keep = dictationWordsStorageKey(keepAccountKey);
  try {
    const storage = window.localStorage as unknown as { length?: number; key?(index: number): string | null };
    const count = typeof storage.length === 'number' ? storage.length : 0;
    const stale: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const key = typeof storage.key === 'function' ? storage.key(index) : null;
      if (typeof key === 'string' && key.startsWith(DICTATION_WORDS_KEY_PREFIX) && key !== keep) stale.push(key);
    }
    for (const key of stale) store.removeItem(key);
  } catch {
    // Words this call could not see or remove are never read for this account.
  }
};

/**
 * Tells the words module which account is signed in. A real switch clears the words of any other account before
 * anything of the next account is read. Signing out (null) reads and sends nothing but keeps the words stored,
 * because a session can also become null on token expiry without a sign-out; the sign-out path clears them with
 * clearStoredWords.
 */
export const trackPersonalWordsAccount = (accountKey: string | null): void => {
  const next = accountKey === null || accountKey === '' ? null : accountKey;
  dropLegacyWords();
  if (next === activeAccount) return;
  if (next !== null) clearOtherAccountsWords(next);
  activeAccount = next;
  notify();
};

/** The saved words as the box shows them, cleaned and inside the limits. No account reads as empty. */
export const loadStoredWords = (accountKey: string | null = activeAccount): string => {
  if (accountKey === null || accountKey === '') return '';
  const store = storageOrNull();
  if (store === null) return '';
  try {
    const raw = store.getItem(dictationWordsStorageKey(accountKey));
    if (typeof raw !== 'string') return '';
    return limitWordsText(cleanWordsText(raw));
  } catch {
    return '';
  }
};

/** Saves the words for one account in this browser only. No account or a blocked storage is ignored. */
export const saveStoredWords = (raw: string, accountKey: string | null = activeAccount): void => {
  if (accountKey === null || accountKey === '') return;
  const store = storageOrNull();
  if (store === null) return;
  const text = limitWordsText(cleanWordsText(raw));
  const key = dictationWordsStorageKey(accountKey);
  try {
    if (text === '') store.removeItem(key);
    else store.setItem(key, text);
  } catch {
    // The box keeps working for this session even when the browser refuses storage.
  }
};

/** Forgets one account's saved words. No account means nothing to clear: the old device-wide key is never touched. */
export const clearStoredWords = (accountKey: string | null = activeAccount): void => {
  if (accountKey === null || accountKey === '') return;
  const store = storageOrNull();
  if (store === null) return;
  try {
    store.removeItem(dictationWordsStorageKey(accountKey));
  } catch {
    // Nothing was saved that this call could remove.
  }
};

/** The words as one request field: lines become spaces. Empty or not valid: ''. */
export const wordsForRequest = (text: string): string => {
  const wire = cleanWordsText(text).replace(/\s+/g, ' ').trim();
  return isDictationWords(wire) ? wire : '';
};

/** The signed-in account's saved words as one request field, read fresh for each piece. Nobody signed in: ''. */
export const storedWordsForRequest = (accountKey: string | null = activeAccount): string =>
  accountKey === null || accountKey === '' ? '' : wordsForRequest(loadStoredWords(accountKey));
