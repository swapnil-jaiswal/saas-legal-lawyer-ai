// Personal dictation words belong to the signed-in account: kept under a key that includes the account, never
// read or sent for another account, cleared on sign-out, and the old device-wide list is moved once or dropped.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DICTATION_WORDS_KEY_PREFIX,
  DICTATION_WORDS_STORAGE_KEY,
  clearStoredWords,
  dictationWordsStorageKey,
  loadStoredWords,
  personalWordsAccount,
  saveStoredWords,
  storedWordsForRequest,
  trackPersonalWordsAccount,
} from './personalWords';

const keysWithPrefix = (): string[] => {
  const out: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (typeof key === 'string' && key.startsWith(DICTATION_WORDS_KEY_PREFIX)) out.push(key);
  }
  return out;
};

beforeEach(() => {
  trackPersonalWordsAccount(null);
  window.localStorage.clear();
});

afterEach(() => {
  trackPersonalWordsAccount(null);
  window.localStorage.clear();
});

describe('personal words per account', () => {
  it('stores the words under a key that includes the account key, never under the old device-wide key', () => {
    trackPersonalWordsAccount('sub-a');
    saveStoredWords('District Court\nMeerut');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBe('District Court\nMeerut');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
    expect(keysWithPrefix()).toEqual([`${DICTATION_WORDS_KEY_PREFIX}sub-a`]);
    expect(loadStoredWords()).toBe('District Court\nMeerut');
    expect(storedWordsForRequest()).toBe('District Court Meerut');
  });

  it('never reads or sends one account\'s words for another account', () => {
    trackPersonalWordsAccount('sub-a');
    saveStoredWords('District Court');
    trackPersonalWordsAccount('sub-b');
    expect(loadStoredWords()).toBe('');
    expect(storedWordsForRequest()).toBe('');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBeNull();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-b'))).toBeNull();
  });

  it('clears the words on sign-out and reads nothing while nobody is signed in', () => {
    trackPersonalWordsAccount('sub-a');
    saveStoredWords('District Court');
    trackPersonalWordsAccount(null);
    expect(personalWordsAccount()).toBeNull();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBeNull();
    expect(loadStoredWords()).toBe('');
    expect(storedWordsForRequest()).toBe('');
    // A save with no account goes nowhere: nothing is made device-wide again.
    saveStoredWords('District Court');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
    expect(keysWithPrefix()).toEqual([]);
  });

  it('moves the old device-wide words to the first account that signs in', () => {
    window.localStorage.setItem(DICTATION_WORDS_STORAGE_KEY, 'District Court\nMeerut');
    trackPersonalWordsAccount('sub-a');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBe('District Court\nMeerut');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
    expect(loadStoredWords()).toBe('District Court\nMeerut');
  });

  it('drops the old words when account-keyed words are already stored', () => {
    window.localStorage.setItem(DICTATION_WORDS_STORAGE_KEY, 'Old Court');
    window.localStorage.setItem(dictationWordsStorageKey('sub-b'), 'Other Court');
    trackPersonalWordsAccount('sub-a');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBeNull();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-b'))).toBe('Other Court');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
    expect(loadStoredWords()).toBe('');
  });

  it('drops the old words rather than overwrite the same account\'s stored words', () => {
    window.localStorage.setItem(DICTATION_WORDS_STORAGE_KEY, 'Old Court');
    window.localStorage.setItem(dictationWordsStorageKey('sub-a'), 'New Court');
    trackPersonalWordsAccount('sub-a');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBe('New Court');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
  });

  it('gives a cleared account a clean list and keeps its own words apart', () => {
    trackPersonalWordsAccount('sub-a');
    saveStoredWords('District Court');
    clearStoredWords();
    expect(loadStoredWords()).toBe('');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-a'))).toBeNull();
    saveStoredWords('Meerut');
    expect(storedWordsForRequest()).toBe('Meerut');
    expect(loadStoredWords('sub-a')).toBe('Meerut');
    expect(loadStoredWords('sub-b')).toBe('');
  });
});
