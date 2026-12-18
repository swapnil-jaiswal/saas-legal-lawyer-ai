// The personal words box: one per line, at most 40 words and 400 characters, kept in this browser for the
// signed-in account only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DictationWordsBox } from './DictationWordsBox';
import {
  DICTATION_WORDS_STORAGE_KEY,
  dictationWordsStorageKey,
  trackPersonalWordsAccount,
} from '../dictation/personalWords';

const t = (key: string): string => `[${key}]`;
const box = () => screen.getByLabelText('[dictation_words_box.label]') as HTMLTextAreaElement;
const stored = () => window.localStorage.getItem(dictationWordsStorageKey('sub-0001'));

describe('DictationWordsBox', () => {
  beforeEach(() => {
    trackPersonalWordsAccount(null);
    window.localStorage.clear();
    trackPersonalWordsAccount('sub-0001');
  });

  afterEach(() => {
    trackPersonalWordsAccount(null);
    window.localStorage.clear();
  });

  it('types words one per line and keeps them in localStorage for this account', () => {
    render(<DictationWordsBox t={t} />);
    expect(screen.getByRole('button', { name: '[dictation_words_box.clear]' })).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'District Court\nMeerut' } });
    expect(box().value).toBe('District Court\nMeerut');
    expect(stored()).toBe('District Court\nMeerut');
    expect(window.localStorage.getItem(DICTATION_WORDS_STORAGE_KEY)).toBeNull();
  });

  it('shows the words saved for this account when it opens', () => {
    window.localStorage.setItem(dictationWordsStorageKey('sub-0001'), 'District Court\nMeerut');
    render(<DictationWordsBox t={t} />);
    expect(box().value).toBe('District Court\nMeerut');
  });

  it('shows nothing of another account\'s words', () => {
    window.localStorage.setItem(dictationWordsStorageKey('sub-0002'), 'Other Court');
    render(<DictationWordsBox t={t} />);
    expect(box().value).toBe('');
  });

  it('clears the box and forgets the saved words', () => {
    window.localStorage.setItem(dictationWordsStorageKey('sub-0001'), 'District Court');
    render(<DictationWordsBox t={t} />);
    fireEvent.click(screen.getByRole('button', { name: '[dictation_words_box.clear]' }));
    expect(box().value).toBe('');
    expect(stored()).toBeNull();
  });

  it('shows the next account\'s words, or none, when the account changes', () => {
    window.localStorage.setItem(dictationWordsStorageKey('sub-0001'), 'District Court');
    window.localStorage.setItem(dictationWordsStorageKey('sub-0002'), 'Other Court');
    render(<DictationWordsBox t={t} />);
    expect(box().value).toBe('District Court');
    act(() => {
      trackPersonalWordsAccount('sub-0002');
    });
    expect(box().value).toBe('Other Court');
    act(() => {
      trackPersonalWordsAccount(null);
    });
    expect(box().value).toBe('');
  });

  it('refuses more than 40 words', () => {
    render(<DictationWordsBox t={t} />);
    const forty = Array.from({ length: 40 }, () => 'w').join(' ');
    fireEvent.change(box(), { target: { value: forty } });
    expect(box().value).toBe(forty);
    fireEvent.change(box(), { target: { value: `${forty} w` } });
    expect(box().value).toBe(forty);
    expect(stored()).toBe(forty);
  });

  it('refuses more than 400 characters', () => {
    render(<DictationWordsBox t={t} />);
    const long = 'a'.repeat(400);
    fireEvent.change(box(), { target: { value: long } });
    expect(box().value).toBe(long);
    fireEvent.change(box(), { target: { value: `${long}a` } });
    expect(box().value).toBe(long);
    expect(stored()).toBe(long);
  });

  it('keeps only letters, digits, spaces, dots and hyphens', () => {
    render(<DictationWordsBox t={t} />);
    fireEvent.change(box(), { target: { value: "Court, Meerut @ 4; O'Brien" } });
    expect(box().value).toMatch(/^[\p{L}\p{N} .\n-]+$/u);
    expect(box().value).not.toMatch(/[,@;']/);
    expect(stored()).not.toMatch(/[,@;']/);
  });

  it('does not crash when the browser refuses storage', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    try {
      render(<DictationWordsBox t={t} />);
      fireEvent.change(box(), { target: { value: 'District Court' } });
      expect(box().value).toBe('District Court');
    } finally {
      spy.mockRestore();
    }
  });
});
