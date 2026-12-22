// The wording of the case register: plain English, and a Hindi that is marked as waiting for an advocate's check.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { caseRegisterWords } from './case_register';

const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'case_register.ts'), 'utf8');

describe('the case register words, as a file', () => {
  it('says that the English is plain and the Hindi waits for an advocate to check it', () => {
    expect(SOURCE).toContain('plain text for a first-time advocate');
    expect(SOURCE).toContain("waiting for a practising advocate's check");
  });
});

describe('the English of the case register', () => {
  it('uses no dash in place of a stop, and " and" rather than ", and"', () => {
    for (const [key, words] of Object.entries(caseRegisterWords)) {
      expect(words.en, key).not.toMatch(/[\u2013\u2014]/);
      expect(words.en, key).not.toContain(', and ');
    }
  });

  it('keeps every sentence short enough to read at a glance', () => {
    for (const [key, words] of Object.entries(caseRegisterWords)) {
      const longest = words.en.split(/(?<=[.!?])\s+/).reduce((most, sentence) => Math.max(most, sentence.split(' ').length), 0);
      expect(longest, key).toBeLessThanOrEqual(25);
    }
  });
});
