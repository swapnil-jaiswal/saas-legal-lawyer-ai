// FX8 point A: a date no calendar holds is not printed as a date; the stored text is given back as it stands.
import { describe, expect, it } from 'vitest';
import { PAPER_DATE_STYLES, formatPaperDate } from './paperChoices';

describe('formatPaperDate refuses impossible calendar dates', () => {
  it('keeps 2025-02-30 as stored in every style', () => {
    for (const style of PAPER_DATE_STYLES) expect(formatPaperDate('2025-02-30', style), style).toBe('2025-02-30');
  });

  it('keeps the other impossible days and months as stored', () => {
    for (const text of ['2025-02-29', '2026-04-31', '2026-06-31', '2026-09-31', '2026-11-31', '2026-01-00',
      '2026-00-10', '2026-13-01', '2026-01-32']) {
      for (const style of PAPER_DATE_STYLES) expect(formatPaperDate(text, style), `${text} ${style}`).toBe(text);
    }
  });

  it('still prints a real leap day and month lengths', () => {
    expect(formatPaperDate('2024-02-29', 'dmy_words')).toBe('29 February 2024');
    expect(formatPaperDate('2000-02-29', 'dmy_dot')).toBe('29.02.2000');
    expect(formatPaperDate('2026-04-30', 'dmy_slash')).toBe('30/04/2026');
    expect(formatPaperDate('2026-01-31', 'dmy_words')).toBe('31 January 2026');
  });
});
