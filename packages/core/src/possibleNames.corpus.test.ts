// Measures the possible-name rule on 40 newly written passages (25 English, 15 Hindi) that the word lists were not
// built from. Every passage is invented, 30 to 80 words, and its names are marked by hand. The targets are at most
// 3 false marks per 100 words and recall of at least 85 percent of English single first names and 70 percent of
// Hindi single first names.
import { describe, expect, it } from 'vitest';
import { CORPUS } from './possibleNames.corpus';
import { findPossibleNames } from './possibleNames';

const wordKey = (word: string): string => word.normalize('NFC').toLowerCase();
const wordsOf = (text: string): string[] => text.match(/[\p{L}\p{M}]+/gu) ?? [];

interface Measure {
  words: number;
  falseMarks: number;
  falseRate: number;
  enFound: number;
  enTotal: number;
  hiFound: number;
  hiTotal: number;
  enRate: number;
  hiRate: number;
  missedEn: string[];
  missedHi: string[];
  falseWords: string[];
}

const measureCorpus = (): Measure => {
  let words = 0;
  let falseMarks = 0;
  let enFound = 0;
  let enTotal = 0;
  let hiFound = 0;
  let hiTotal = 0;
  const missedEn: string[] = [];
  const missedHi: string[] = [];
  const falseWords: string[] = [];
  for (const passage of CORPUS) {
    words += wordsOf(passage.text).length;
    const found = findPossibleNames(passage.text, { limit: Number.MAX_SAFE_INTEGER }).names;
    const foundKeys = new Set(found.map(wordKey));
    const expectedKeys = new Set(passage.names.map(wordKey));
    for (const word of found) {
      if (!expectedKeys.has(wordKey(word))) {
        falseMarks += 1;
        falseWords.push(`${passage.id}:${word}`);
      }
    }
    for (const name of passage.singleFirstNames) {
      const ok = foundKeys.has(wordKey(name));
      if (passage.lang === 'en') {
        enTotal += 1;
        if (ok) enFound += 1; else missedEn.push(`${passage.id}:${name}`);
      } else {
        hiTotal += 1;
        if (ok) hiFound += 1; else missedHi.push(`${passage.id}:${name}`);
      }
    }
  }
  return {
    words, falseMarks, falseRate: (falseMarks / words) * 100,
    enFound, enTotal, hiFound, hiTotal,
    enRate: enTotal === 0 ? 0 : (enFound / enTotal) * 100,
    hiRate: hiTotal === 0 ? 0 : (hiFound / hiTotal) * 100,
    missedEn, missedHi, falseWords,
  };
};

describe('possible names on invented passages the lists were not built from', () => {
  it('has 25 English and 15 Hindi passages of 30 to 80 words with about 50 hand-marked names', () => {
    expect(CORPUS.filter((p) => p.lang === 'en')).toHaveLength(25);
    expect(CORPUS.filter((p) => p.lang === 'hi')).toHaveLength(15);
    for (const passage of CORPUS) {
      const count = wordsOf(passage.text).length;
      expect(count, passage.id).toBeGreaterThanOrEqual(30);
      expect(count, passage.id).toBeLessThanOrEqual(80);
      for (const name of passage.singleFirstNames) expect(passage.names).toContain(name);
    }
    const nameCount = CORPUS.reduce((sum, passage) => sum + passage.names.length, 0);
    expect(nameCount).toBeGreaterThanOrEqual(45);
    expect(nameCount).toBeLessThanOrEqual(60);
  });

  it('marks at most 3 false words per 100 words and finds the single first names', () => {
    const m = measureCorpus();
    console.log(`CORPUS ${JSON.stringify({ ...m, falseWords: m.falseWords.slice(0, 40) })}`);
    expect(m.falseRate).toBeLessThanOrEqual(3);
    expect(m.enRate).toBeGreaterThanOrEqual(85);
    expect(m.hiRate).toBeGreaterThanOrEqual(70);
  });
});
