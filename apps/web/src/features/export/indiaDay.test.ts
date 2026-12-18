// The day a file name carries is the day in India, whatever the UTC clock says.
import { describe, expect, it } from 'vitest';
import { indiaDay } from './indiaDay';
import { exportFileName } from '../../export/download';

describe('indiaDay', () => {
  it('just after midnight in India takes the next day even while UTC is still on the day before', () => {
    // 1:20 AM IST on 19 December 2026 is 7:50 PM UTC on 18 December.
    expect(indiaDay('2026-12-18T19:50:00.000Z')).toBe('2026-12-19');
    expect(exportFileName('Quillfeather writ', 'petition', indiaDay('2026-12-18T19:50:00.000Z')))
      .toBe('Quillfeather-writ-2026-12-19.docx');
  });

  it('keeps the same day when both clocks agree and the day before when UTC is already ahead', () => {
    expect(indiaDay('2026-12-19T06:00:00.000Z')).toBe('2026-12-19');
    expect(indiaDay('2026-12-18T18:29:59.000Z')).toBe('2026-12-18');
    // 00:30 IST on 1 January is still 31 December in UTC.
    expect(indiaDay('2026-12-31T19:00:00.000Z')).toBe('2027-01-01');
  });
});
