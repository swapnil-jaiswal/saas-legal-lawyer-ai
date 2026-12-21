// The shared "sent on" date helper: the same day on the clock in India in the interface language, used by the
// allowance banner and by the reading's Request more answer (a Hindi screen writes hi-IN in both places).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { indiaDateText } from './indiaDate';

// 12:00 am IST on 16 May 2030 is 18:30 UTC on 15 May 2030.
const MIDNIGHT_16_MAY = Date.UTC(2030, 4, 15, 18, 30);

const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('indiaDateText', () => {
  it('writes the day in India time, in English for the English screen and in Hindi for the Hindi screen', () => {
    expect(indiaDateText(MIDNIGHT_16_MAY, 'en')).toBe('16 May 2030');
    expect(indiaDateText(MIDNIGHT_16_MAY, 'hi')).toBe('16 मई 2030');
  });

  it('gives null for a value that cannot be read', () => {
    expect(indiaDateText(Number.NaN, 'en')).toBeNull();
    expect(indiaDateText(Number.POSITIVE_INFINITY, 'hi')).toBeNull();
  });

  it('is the one helper both screens use for the day', () => {
    const workspace = source('../app/MatterWorkspace.tsx');
    // The sent-on date of the reading's Request more goes through the helper with the screen's language.
    expect(workspace).toContain('indiaDateText(');
    expect(workspace).not.toContain(
      "new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })",
    );
    expect(source('../app/AllowanceBanner.tsx')).toContain('indiaDateText(');
  });
});
