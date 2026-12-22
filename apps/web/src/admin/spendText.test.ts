// Admin spend texts (spend-text piece): exact plain-English words for money, averages, drafts per allowance,
// days, overspend and Indian dates. Pure functions, no clock, no I/O. All numbers here are invented.
import { describe, expect, it } from 'vitest';
import { averageText, daysText, draftsPerText, indiaDate, moneyText, overText, windowText } from './spendText';

const COMPANY = /Anthropic|Claude|OpenAI|GPT|Gemini|Google AI|DeepSeek/i;

describe('moneyText', () => {
  it('shows whole micro-dollars as dollars with two decimals', () => {
    expect(moneyText(0)).toBe('$0.00');
    expect(moneyText(1_000_000)).toBe('$1.00');
    expect(moneyText(10_000)).toBe('$0.01');
    expect(moneyText(12_340_000)).toBe('$12.34');
    expect(moneyText(1_500_000)).toBe('$1.50');
    expect(moneyText(500)).toBe('$0.00');
  });

  it('shows a dash for null and for values that are not finite, and never a minus sign', () => {
    expect(moneyText(null)).toBe('—');
    expect(moneyText(Number.NaN)).toBe('—');
    expect(moneyText(Number.POSITIVE_INFINITY)).toBe('—');
    expect(moneyText(Number.NEGATIVE_INFINITY)).toBe('—');
    expect(moneyText(-1_000_000)).toBe('—');
  });

  it('handles the largest safe whole numbers without an exponent or NaN', () => {
    expect(moneyText(Number.MAX_SAFE_INTEGER)).toBe('$9007199254.74');
    expect(moneyText(1_000_000_000_000)).toBe('$1000000.00');
  });
});

describe('averageText', () => {
  it('is a dash at 0 drafts, and never divides by zero', () => {
    expect(averageText(5_000_000, 0)).toBe('—');
    expect(averageText(0, 0)).toBe('—');
    expect(averageText(5_000_000, -2)).toBe('—');
  });

  it('shows money spent per draft with two decimals', () => {
    expect(averageText(5_000_000, 4)).toBe('$1.25');
    expect(averageText(10_000_000, 3)).toBe('$3.33');
    expect(averageText(1_000_000, 1)).toBe('$1.00');
    expect(averageText(0, 7)).toBe('$0.00');
  });

  it('shows a dash for values that are not finite', () => {
    expect(averageText(Number.NaN, 4)).toBe('—');
    expect(averageText(Number.POSITIVE_INFINITY, 4)).toBe('—');
    expect(averageText(5_000_000, Number.NaN)).toBe('—');
    expect(averageText(5_000_000, Number.POSITIVE_INFINITY)).toBe('—');
    expect(averageText(-1_000_000, 4)).toBe('—');
  });
});

describe('draftsPerText', () => {
  it('is too early to say below 5 drafts', () => {
    expect(draftsPerText(1_000_000, 0, 5_000_000)).toBe('Too early to say (0 of 5 drafts).');
    expect(draftsPerText(1_000_000, 1, 5_000_000)).toBe('Too early to say (1 of 5 drafts).');
    expect(draftsPerText(1_000_000, 4, 5_000_000)).toBe('Too early to say (4 of 5 drafts).');
  });

  it('shows drafts the allowance buys at one decimal, based on the drafts so far', () => {
    expect(draftsPerText(1_000_000, 5, 5_000_000)).toBe('25.0 drafts per $5.00, based on 5 drafts.');
    expect(draftsPerText(3_000_000, 10, 5_000_000)).toBe('16.7 drafts per $5.00, based on 10 drafts.');
    expect(draftsPerText(2_000_000, 7, 1_000_000)).toBe('3.5 drafts per $1.00, based on 7 drafts.');
    expect(draftsPerText(5_000_000, 5, 0)).toBe('0.0 drafts per $0.00, based on 5 drafts.');
  });

  it('shows a dash when the average cannot be worked out', () => {
    expect(draftsPerText(0, 6, 5_000_000)).toBe('—');
    expect(draftsPerText(Number.NaN, 6, 5_000_000)).toBe('—');
    expect(draftsPerText(Number.POSITIVE_INFINITY, 6, 5_000_000)).toBe('—');
    expect(draftsPerText(1_000_000, Number.NaN, 5_000_000)).toBe('—');
    expect(draftsPerText(1_000_000, 6, Number.NaN)).toBe('—');
    expect(draftsPerText(1_000_000, 6, Number.POSITIVE_INFINITY)).toBe('—');
    expect(draftsPerText(-1_000_000, 6, 5_000_000)).toBe('—');
  });

  it('handles the largest numbers without an exponent or NaN', () => {
    expect(draftsPerText(Number.MAX_SAFE_INTEGER, 5, Number.MAX_SAFE_INTEGER)).toBe(
      '5.0 drafts per $9007199254.74, based on 5 drafts.',
    );
    expect(draftsPerText(1, 5, 1_000_000)).toBe('5000000.0 drafts per $1.00, based on 5 drafts.');
  });
});

describe('daysText', () => {
  it('says days in the plural and 1 day in the singular, for the days used too', () => {
    expect(daysText(14, 3)).toBe('14 days since the period began, used on 3 days.');
    expect(daysText(2, 1)).toBe('2 days since the period began, used on 1 day.');
    expect(daysText(1, 1)).toBe('1 day since the period began, used on 1 day.');
    expect(daysText(3, 0)).toBe('3 days since the period began, used on 0 days.');
  });

  it('says it began today on the first day, used or not', () => {
    expect(daysText(0, 1)).toBe('Began today, used on 1 day.');
    expect(daysText(0, 0)).toBe('Began today, not used yet.');
  });

  it('never shows a minus sign and shows a dash when a value is not finite', () => {
    expect(daysText(-3, -1)).toBe('Began today, not used yet.');
    expect(daysText(Number.NaN, 2)).toBe('—');
    expect(daysText(2, Number.NaN)).toBe('—');
    expect(daysText(Number.POSITIVE_INFINITY, 2)).toBe('—');
    expect(daysText(2, Number.NEGATIVE_INFINITY)).toBe('—');
  });

  it('handles the largest safe whole numbers', () => {
    expect(daysText(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe(
      '9007199254740991 days since the period began, used on 9007199254740991 days.',
    );
  });
});

describe('overText', () => {
  it('is null when nothing is over', () => {
    expect(overText(5_000_000, 5_000_000)).toBeNull();
    expect(overText(4_000_000, 5_000_000)).toBeNull();
    expect(overText(0, 0)).toBeNull();
  });

  it('says how far over the allowance is, with the money in dollars', () => {
    expect(overText(6_000_000, 5_000_000)).toBe('Over by $1.00.');
    expect(overText(7_500_000, 5_000_000)).toBe('Over by $2.50.');
    expect(overText(1_000_000, 0)).toBe('Over by $1.00.');
    expect(overText(Number.MAX_SAFE_INTEGER, 0)).toBe('Over by $9007199254.74.');
  });

  it('is null when a value is not finite or negative', () => {
    expect(overText(Number.NaN, 5_000_000)).toBeNull();
    expect(overText(Number.POSITIVE_INFINITY, 5_000_000)).toBeNull();
    expect(overText(6_000_000, Number.NaN)).toBeNull();
    expect(overText(6_000_000, Number.POSITIVE_INFINITY)).toBeNull();
    expect(overText(-1_000_000, -2_000_000)).toBeNull();
  });
});

describe('indiaDate', () => {
  it('shows the day as 21 Dec 2026 in India time', () => {
    expect(indiaDate(Date.UTC(2026, 11, 21, 6, 30))).toBe('21 Dec 2026');
    expect(indiaDate(Date.UTC(2026, 0, 1, 0, 0))).toBe('1 Jan 2026');
    expect(indiaDate(Date.UTC(2026, 8, 9, 12, 0))).toBe('9 Sep 2026');
  });

  it('turns the day at midnight in India, not at midnight UTC', () => {
    // 18:29:59.999 UTC on 20 Dec is 23:59:59.999 IST on 20 Dec.
    expect(indiaDate(Date.UTC(2026, 11, 20, 18, 29, 59, 999))).toBe('20 Dec 2026');
    // 18:30:00 UTC on 20 Dec is 00:00 IST on 21 Dec.
    expect(indiaDate(Date.UTC(2026, 11, 20, 18, 30, 0, 0))).toBe('21 Dec 2026');
    // A year end in India: 31 Dec 2025 18:30 UTC is 1 Jan 2026 IST.
    expect(indiaDate(Date.UTC(2025, 11, 31, 18, 30))).toBe('1 Jan 2026');
    // 30 Dec 2025 18:29 UTC is still 30 Dec 2025 IST.
    expect(indiaDate(Date.UTC(2025, 11, 30, 18, 29))).toBe('30 Dec 2025');
  });

  it('shows a dash for values that are not finite', () => {
    expect(indiaDate(Number.NaN)).toBe('—');
    expect(indiaDate(Number.POSITIVE_INFINITY)).toBe('—');
    expect(indiaDate(Number.NEGATIVE_INFINITY)).toBe('—');
  });

  it('handles the ends of the representable range', () => {
    expect(indiaDate(0)).toBe('1 Jan 1970');
    expect(indiaDate(-1)).toBe('1 Jan 1970');
    // The largest instant that still has room for India's +05:30 before the date range ends.
    expect(indiaDate(8.64e15 - 19_800_000)).toMatch(/^\d+ [A-Z][a-z]{2} \d+$/);
    // An instant so late that India's clock would run past the end of the date range shows a dash, not NaN.
    expect(indiaDate(8.64e15)).toBe('—');
  });
});

describe('every text is plain English with no company name and no stray NaN', () => {
  it('no output names a company or shows NaN or a minus sign', () => {
    const outputs = [
      moneyText(0),
      moneyText(1_000_000),
      moneyText(null),
      averageText(5_000_000, 4),
      averageText(5_000_000, 0),
      draftsPerText(1_000_000, 5, 5_000_000),
      draftsPerText(1_000_000, 2, 5_000_000),
      daysText(1, 1),
      daysText(14, 3),
      overText(6_000_000, 5_000_000) ?? '',
      indiaDate(Date.UTC(2026, 11, 21)),
    ];
    for (const text of outputs) {
      expect(text).not.toBe('');
      expect(text).not.toMatch(COMPANY);
      expect(text).not.toContain('NaN');
      expect(text).not.toContain('undefined');
      expect(text.replace(/\$[\d.]+/g, '')).not.toContain('-');
    }
  });
});

describe('windowText: the counting window of an allowance', () => {
  const START = Date.UTC(2026, 11, 20, 18, 30); // 21 Dec 2026 00:00 IST
  const END = START + 30 * 86_400_000; // 20 Jan 2027 00:00 IST

  it('names the start, the end and both caps when all are set', () => {
    expect(windowText(START, END, 25_000_000, 100)).toBe(
      'Counting since 21 Dec 2026. This allowance would end on 20 Jan 2027, At $25.00 or at 100 drafts, whichever comes first.',
    );
  });

  it('shows No limit and no end date when every cap is 0 and days is 0', () => {
    const text = windowText(START, START, 0, 0);
    expect(text).toBe('Counting since 21 Dec 2026. No limit and no end date.');
    expect(text).not.toContain('$0.00');
    expect(text).not.toContain('would end');
  });

  it('shows No limit for a 0 cap beside a real one, only for that part', () => {
    // Decision (admin-allowance-2, LOW): one 0 cap says "no limit" for that part alone; there is nothing to compare
    // "whichever comes first" against.
    expect(windowText(START, END, 0, 100)).toBe(
      'Counting since 21 Dec 2026. This allowance would end on 20 Jan 2027, at 100 drafts (no limit on dollars).',
    );
    expect(windowText(START, END, 25_000_000, 0)).toBe(
      'Counting since 21 Dec 2026. This allowance would end on 20 Jan 2027, at $25.00 (no limit on drafts).',
    );
    expect(windowText(START, START, 0, 100)).toBe(
      'Counting since 21 Dec 2026. No end date. At 100 drafts (no limit on dollars).',
    );
    expect(windowText(START, START, 25_000_000, 0)).toBe(
      'Counting since 21 Dec 2026. No end date. At $25.00 (no limit on drafts).',
    );
  });

  it('shows no end date when days is 0 even with limits', () => {
    expect(windowText(START, START, 25_000_000, 100)).toBe(
      'Counting since 21 Dec 2026. No end date. At $25.00 or at 100 drafts.',
    );
  });
});
