// The wording of the case register's name screens: plain English, and a Hindi that is marked as waiting for an advocate's check.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from '../i18n';
import { caseNamesWords } from './case_names';

const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'case_names.ts'), 'utf8');

describe('the case names words, as a file', () => {
  it('says that the English is plain and the Hindi waits for an advocate to check it', () => {
    expect(SOURCE).toContain('plain text for a first-time advocate');
    expect(SOURCE).toContain("waiting for a practising advocate's check");
  });
});

describe('the English of the case names', () => {
  it('uses no dash in place of a stop, and " and" rather than ", and"', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      expect(words.en, key).not.toMatch(/[\u2013\u2014]/);
      expect(words.en, key).not.toContain(', and ');
    }
  });

  it('keeps every sentence short enough to read at a glance', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      const longest = words.en.split(/(?<=[.!?])\s+/).reduce((most, sentence) => Math.max(most, sentence.split(' ').length), 0);
      expect(longest, key).toBeLessThanOrEqual(25);
    }
  });
});

describe('both languages of the case names', () => {
  it('are registered, start with the area name, claim nothing as verified and carry the same placeholders', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      expect(key).toMatch(/^case_names\./);
      expect(UI_CATALOGUE[key]).toEqual(words);
      expect(words.en).not.toMatch(/verif/i);
      expect(words.hi, key).toMatch(/[\u0900-\u097F]/);
      const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
      expect(holes(words.hi ?? ''), key).toEqual(holes(words.en));
    }
  });
});
