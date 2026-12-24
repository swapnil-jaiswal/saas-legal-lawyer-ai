// The words of the name questions card and the spellings row, in English and Hindi.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from '../i18n';
import { caseNamesWords } from './case_names';

const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'case_names.ts'), 'utf8');
const DEVANAGARI = /[\u0900-\u097F]/;

describe('caseNamesWords', () => {
  it('are registered, start with the area name and fill both languages', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      expect(key).toMatch(/^case_names\./);
      expect(UI_CATALOGUE[key]).toEqual(words);
      expect(words.en.trim(), key).not.toBe('');
      expect(words.hi.trim(), key).not.toBe('');
      expect(words.hi, key).toMatch(DEVANAGARI);
      expect(words.hi, key).not.toBe(words.en);
    }
  });

  it('keeps the same placeholders in both languages', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      const params = (text: string): string[] => [...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!).sort();
      expect(params(words.hi), key).toEqual(params(words.en));
    }
  });

  it('says that the English is plain and the Hindi waits for an advocate to check it', () => {
    expect(SOURCE).toContain('plain text for a first-time advocate');
    expect(SOURCE).toContain("waiting for a practising advocate's check");
  });

  it('uses no dash in place of a stop, no ", and" and short sentences', () => {
    for (const [key, words] of Object.entries(caseNamesWords)) {
      expect(words.en, key).not.toMatch(/[\u2013\u2014]/);
      expect(words.en, key).not.toContain(', and ');
      const longest = words.en.split(/(?<=[.!?])\s+/).reduce((most, sentence) => Math.max(most, sentence.split(' ').length), 0);
      expect(longest, key).toBeLessThanOrEqual(25);
    }
  });

  it('holds the title, the plain line, the buttons and the last line verbatim', () => {
    expect(caseNamesWords['case_names.title']!.en).toBe('Is this a person in your case?');
    expect(caseNamesWords['case_names.nothing_sent']!.en).toBe('Nothing is sent until every word is answered.');
    expect(caseNamesWords['case_names.hide']!.en).toBe('Hide in this case');
    expect(caseNamesWords['case_names.leave']!.en).toBe('Leave');
    expect(caseNamesWords['case_names.hide_all']!.en).toBe('Hide all');
    expect(caseNamesWords['case_names.cancel']!.en).toBe('Cancel');
    expect(caseNamesWords['case_names.hide_wherever']!.en).toBe('Hide wherever it stands alone');
    expect(caseNamesWords['case_names.ask_each']!.en).toBe('Ask me in each paper');
    expect(caseNamesWords['case_names.not_found_line']!.en).toBe("A spelling that isn't listed here is not found.");
  });
});
