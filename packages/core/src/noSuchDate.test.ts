import { describe, expect, it } from 'vitest';
import { noSuchDate } from './noSuchDate';

describe('noSuchDate', () => {
  it('speaks of a full date no calendar holds, in the forms an advocate writes', () => {
    for (const text of ['31.02.2020', '29/02/2021', '31-04-2019', '2020-02-30', '31 February 2020', '31st Feb., 2020',
      'February 30, 2020', '31-Sep-2020', '३१.०२.२०२०', '३१ फरवरी २०२०', '३१ फ़रवरी सन् २०२०', '31.02.2020.',
      '31 फरवरी ईसवी 2020', '31 फरवरी ईस्वी सन् 2020',
      ' 31.02.2020\u00a0', '31\u00a0February\u00a02020', '00.05.2020', '32.01.2020', '31.13.2020']) {
      expect(noSuchDate(text), text).toBe(true);
    }
  });
  it('says nothing of a date that exists, or of anything that is not one clear full date', () => {
    for (const text of ['', 'today', '29.02.2020', 'dt. 29.02.2020', 'dated 12/03/2020', 'updated 31.02.2024', '12/13/2021', '31.02.20', '31.02', '31 February', 'February 2020',
      'on 31.02.2020', '31.02.2020 and after', '31.02-2020', '12 of 2020', '31.02.20205', 'आज', '1.1.2020']) {
      expect(noSuchDate(text), text).toBe(false);
    }
  });
  it('speaks of a date no calendar holds when "dt." or "dated" stands before it', () => {
    for (const text of ['dt. 31.02.2024', 'dt.31.02.2024', 'Dated 30/02/2025', 'dated: 30-02-2025', 'dtd. 31.02.2024',
      'दिनांक ३१.०२.२०२४', 'dt. 31 February 2024', 'dated February 30, 2025']) {
      expect(noSuchDate(text), text).toBe(true);
    }
  });
  it('is silent on every real day of four years, in each written form', () => {
    let spoke = 0;
    let runs = 0;
    for (let at = Date.UTC(2019, 0, 1); at < Date.UTC(2023, 0, 1); at += 86_400_000) {
      const d = new Date(at);
      const [day, month, year] = [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()];
      const long = d.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
      const short = long.slice(0, 3);
      const hindi = d.toLocaleString('hi-IN', { month: 'long', timeZone: 'UTC' });
      for (const text of [`${day}.${month}.${year}`, `${month}/${day}/${year}`, d.toISOString().slice(0, 10),
        `${day} ${long} ${year}`, `${day}th day of ${long}, ${year}`, `${long} ${day}, ${year}`,
        `${day}-${short}-${year}`, `${day} ${hindi} ${year}`]) {
        runs += 1;
        if (noSuchDate(text)) spoke += 1;
      }
    }
    expect([runs, spoke]).toEqual([11688, 0]);
  });
});
