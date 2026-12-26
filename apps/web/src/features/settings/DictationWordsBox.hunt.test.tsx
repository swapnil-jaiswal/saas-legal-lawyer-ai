// The personal words box with the same account open in a second tab.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DictationWordsBox } from './DictationWordsBox';
import { dictationWordsStorageKey, trackPersonalWordsAccount } from '../dictation/personalWords';

const t = (key: string): string => `[${key}]`;
const box = () => screen.getByLabelText('[dictation_words_box.label]') as HTMLTextAreaElement;
const KEY = dictationWordsStorageKey('sub-0001');

describe('DictationWordsBox, hunted', () => {
  beforeEach(() => {
    window.localStorage.clear();
    trackPersonalWordsAccount('sub-0001');
  });

  afterEach(() => {
    cleanup();
    trackPersonalWordsAccount(null);
    window.localStorage.clear();
  });

  it('follows words saved in another tab, so typing here does not erase them', () => {
    window.localStorage.setItem(KEY, 'Invented Nagar');
    render(<DictationWordsBox t={t} />);
    window.localStorage.setItem(KEY, 'Invented Nagar\nNamunapur');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    });
    expect(box().value).toBe('Invented Nagar\nNamunapur');
    fireEvent.change(box(), { target: { value: `${box().value}\nKalpitganj` } });
    expect(window.localStorage.getItem(KEY)).toBe('Invented Nagar\nNamunapur\nKalpitganj');
  });

  it('keeps a Hindi word typed or pasted with a joiner as one word', () => {
    render(<DictationWordsBox t={t} />);
    fireEvent.change(box(), { target: { value: 'श्रीवास्\u200Dतव\nअर्\u200Cजुनगंज' } });
    expect(box().value).toBe('श्रीवास्तव\nअर्जुनगंज');
    expect(window.localStorage.getItem(KEY)).toBe('श्रीवास्तव\nअर्जुनगंज');
  });
});
