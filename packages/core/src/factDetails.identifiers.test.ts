// The whole number of the facts is held only by a whole identifier of the draft: a longer one that merely starts
// or ends with it is a different number, while a full stop, comma, bracket or dash that ends the words is no part.
import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import type { DetailFact } from './factDetails';

const fact = (text: string): DetailFact => ({ id: 'f1', text, status: 'confirmed' });
const numbers = (facts: string, draft: string): string[] =>
  detailGaps({ facts: [fact(facts)], draft }).filter((gap) => gap.kind === 'number').map((gap) => gap.detail);

describe('detailGaps numbers: whole identifiers only', () => {
  it('reports a plot number the draft gives a part after a slash', () => {
    expect(numbers('Plot No. 123 is recorded in the revenue map.', 'Plot No. 123/2 is recorded in the revenue map.'))
      .toEqual(['Plot 123']);
  });

  it('reports a cheque number the draft glues to letters before it', () => {
    expect(numbers('Cheque no. 123456 was returned.', 'Cheque no. AB123456 was returned.'))
      .toEqual(['Cheque 123456']);
  });

  it('reports a number glued to a letter after it', () => {
    expect(numbers('Cheque no. 123456 was returned.', 'Cheque no. 123456AB was returned.'))
      .toEqual(['Cheque 123456']);
  });

  it('reports a shorter number inside a longer one across a dash or a dot', () => {
    expect(numbers('Plot No. 123 is recorded.', 'Plot No. 123-4 is recorded.')).toEqual(['Plot 123']);
    expect(numbers('Plot No. 123 is recorded.', 'Plot No. 123.4 is recorded.')).toEqual(['Plot 123']);
    expect(numbers('Plot No. 123 is recorded.', 'Plot No. 123A is recorded.')).toEqual(['Plot 123']);
  });

  it('reports a shorter number that follows a longer part', () => {
    expect(numbers('Plot No. 123 is recorded.', 'Plot No. 1/123 is recorded.')).toEqual(['Plot 123']);
    expect(numbers('Plot No. 123 is recorded.', 'Plot No. 1,123 is recorded.')).toEqual(['Plot 123']);
    expect(numbers('Cheque no. 123456 was returned.', 'Cheque no. X123456 was returned.'))
      .toEqual(['Cheque 123456']);
  });

  it('holds a number before a full stop, comma, bracket or dash that ends the words', () => {
    for (const draft of [
      'Plot No. 123. The sale was registered.',
      'Plot No. 123, the sale was registered.',
      'Plot No. 123) was recorded.',
      '(Plot No. 123) was recorded.',
      'Plot No. 123 - the sale was registered.',
      'Plot No. 123; the sale was registered.',
    ]) {
      expect(numbers('Plot No. 123 was recorded.', draft), draft).toEqual([]);
    }
  });

  it('holds a number directly before a dash that ends the words', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123- the sale was registered.')).toEqual([]);
  });

  it('holds a number after an abbreviation full stop with no space', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No.123 was recorded.')).toEqual([]);
    expect(numbers('FIR No. 12/2026 was registered.', 'F.I.R.12/2026 was registered.')).toEqual([]);
  });

  it('holds the Hindi spelling before a danda', () => {
    expect(numbers('Plot No. 123 was recorded.', 'प्लॉट संख्या 123। दर्ज है।')).toEqual([]);
  });

  it('still holds a kind word left out before a prefixed number', () => {
    expect(numbers('Case No. WP-123/2026 was filed.', 'WP-123/2026 was filed.')).toEqual([]);
  });


  it('holds a number before a long dash that ends the words and before a comma glued to the next word', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123—the sale was registered.')).toEqual([]);
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123,was registered.')).toEqual([]);
  });

  it('still reports a slash continuation written with spaces around it', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123 / 2 was recorded.')).toEqual(['Plot 123']);
  });
  it('treats a spaced dash followed by digits as a continuation of the number', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123 - 4 was recorded.')).toEqual(['Plot 123']);
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123 – 4 was recorded.')).toEqual(['Plot 123']);
  });
  it('treats a semicolon before prose as punctuation', () => {
    expect(numbers('Plot No. 123 was recorded.', 'Plot No. 123;the sale was registered.')).toEqual([]);
  });
  it('still warns when the year part differs', () => {
    expect(numbers('Case No. WP-123/2026 was filed.', 'WP-123/2027 was filed.')).toEqual(['Case WP-123/2026']);
  });
});
