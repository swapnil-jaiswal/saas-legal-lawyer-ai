// One way to write a time on the clock in India: midnight is "midnight" (आधी रात को in Hindi, and आधी रात in the form
// without को), and Hindi uses सुबह, दोपहर, शाम or रात, never Latin am or pm.
import { describe, expect, it } from 'vitest';
import { indiaTimeText } from './indiaTimeText';

// 11:59 pm IST on 21 December 2026 (18:29 UTC).
const LATE = Date.UTC(2026, 11, 21, 18, 29);
// 00:00 IST on 22 December 2026 (18:30 UTC on 21 December).
const MIDNIGHT = Date.UTC(2026, 11, 21, 18, 30);
// 01:30 IST on 22 December 2026.
const EARLY = Date.UTC(2026, 11, 21, 20, 0);
// 09:00 IST on 22 December 2026.
const MORNING = Date.UTC(2026, 11, 22, 3, 30);
// 13:15 IST on 22 December 2026.
const AFTERNOON = Date.UTC(2026, 11, 22, 7, 45);
// 18:45 IST on 22 December 2026.
const EVENING = Date.UTC(2026, 11, 22, 13, 15);

describe('indiaTimeText', () => {
  it('says twelve at night as midnight in English in both forms', () => {
    expect(indiaTimeText(MIDNIGHT, 'en')).toBe('midnight');
    expect(indiaTimeText(MIDNIGHT, 'en', 'without_ko')).toBe('midnight');
    expect(indiaTimeText(LATE, 'en')).toBe('11:59 pm');
    expect(indiaTimeText(EARLY, 'en')).toBe('1:30 am');
  });

  it('says twelve at night as आधी रात को in Hindi by default and आधी रात without को, never with Latin am or pm', () => {
    expect(indiaTimeText(MIDNIGHT, 'hi')).toBe('आधी रात को');
    expect(indiaTimeText(MIDNIGHT, 'hi', 'with_ko')).toBe('आधी रात को');
    expect(indiaTimeText(MIDNIGHT, 'hi', 'without_ko')).toBe('आधी रात');
    for (const at of [LATE, MIDNIGHT, EARLY, MORNING, AFTERNOON, EVENING]) {
      expect(indiaTimeText(at, 'hi') ?? '').not.toMatch(/\b(?:am|pm)\b/i);
      expect(indiaTimeText(at, 'hi', 'without_ko') ?? '').not.toMatch(/\b(?:am|pm)\b/i);
    }
  });

  it('uses सुबह, दोपहर, शाम and रात in Hindi as the older Hindi time does', () => {
    expect(indiaTimeText(MORNING, 'hi')).toBe('सुबह 9 बजे');
    expect(indiaTimeText(AFTERNOON, 'hi')).toBe('दोपहर 1:15 बजे');
    expect(indiaTimeText(EVENING, 'hi')).toBe('शाम 6:45 बजे');
    expect(indiaTimeText(LATE, 'hi')).toBe('रात 11:59 बजे');
    expect(indiaTimeText(EARLY, 'hi')).toBe('रात 1:30 बजे');
    // Only midnight carries को; the form without को leaves every other time as it stands.
    expect(indiaTimeText(LATE, 'hi', 'without_ko')).toBe('रात 11:59 बजे');
  });

  it('returns null for an unusable instant', () => {
    expect(indiaTimeText(Number.NaN, 'en')).toBeNull();
    expect(indiaTimeText(Number.POSITIVE_INFINITY, 'hi')).toBeNull();
    expect(indiaTimeText(Number.NaN, 'hi', 'without_ko')).toBeNull();
    expect(indiaTimeText(Number.POSITIVE_INFINITY, 'hi', 'without_ko')).toBeNull();
  });
});
