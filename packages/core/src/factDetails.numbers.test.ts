// The numbers a fact states, read into one form on both sides: letters, digits and their order, without spaces,
// dots, hyphens and slashes, with the year separators and Hindi digits read as the same value. A false line is bad,
// a missed change of a number is worse.
import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import type { DetailFact } from './factDetails';

const fact = (text: string): DetailFact => ({ id: 'f1', text, status: 'confirmed' });

interface Pair { name: string; facts: string; draft: string; same: boolean }

// The daily spellings of Indian court papers in English and Hindi.
const PAIRS: readonly Pair[] = [
  // Writ
  { name: 'writ with kind word in the fact', facts: 'Registered as Case No. WP-123/2026.', draft: 'WP 123 of 2026.', same: true },
  { name: 'writ dotted in the fact and written out in the draft', facts: 'Registered as W.P. No. 123/2026.', draft: 'Writ Petition No. 123 of 2026.', same: true },
  { name: 'writ with petition in the draft', facts: 'Registered as WP-123/2026.', draft: 'The writ petition is numbered 123/2026.', same: true },
  { name: 'writ year changed', facts: 'Registered as Case No. WP-123/2026.', draft: 'WP 123 of 2027.', same: false },
  { name: 'writ number changed', facts: 'Registered as W.P. No. 123/2026.', draft: 'WP No. 124/2026.', same: false },
  { name: 'writ Hindi facts and English draft', facts: 'रिट याचिका संख्या WP-123/2026.', draft: 'W.P. No. 123 of 2026.', same: true },
  { name: 'writ Hindi draft', facts: 'Case No. WP-123/2026.', draft: 'रिट याचिका संख्या १२३/२०२६.', same: true },
  // Bail application
  { name: 'bail application Hindi draft', facts: 'Bail Application No. 456/2026.', draft: 'जमानत आवेदन संख्या 456/2026.', same: true },
  { name: 'bail application number changed', facts: 'Bail Application No. 456/2026.', draft: 'Bail Application No. 457/2026.', same: false },
  { name: 'bail application Hindi facts', facts: 'जमानत आवेदन संख्या 456/2026.', draft: 'bail application number 456 of 2026.', same: true },
  { name: 'bail application digits changed', facts: 'Bail Application No. 456/2026.', draft: 'Bail Application No. 465/2026.', same: false },
  // FIR
  { name: 'FIR dotted and of', facts: 'FIR No. 112/2030.', draft: 'F.I.R. No. 112 of 2030.', same: true },
  { name: 'FIR dotted in facts', facts: 'F.I.R. No. 12/2026.', draft: 'FIR 12 of 2026.', same: true },
  { name: 'FIR number changed behind dots', facts: 'F.I.R. No. 12/2026.', draft: 'FIR No. 13/2026.', same: false },
  { name: 'FIR number changed', facts: 'FIR No. 112/2030.', draft: 'F.I.R. 113 of 2030.', same: false },
  { name: 'FIR Hindi facts', facts: 'एफआईआर संख्या 45/2026.', draft: 'FIR No. 45/2026.', same: true },
  { name: 'FIR Hindi digits in draft', facts: 'FIR No. 45/2026.', draft: 'एफआईआर ४५/२०२६.', same: true },
  { name: 'FIR Hindi number changed', facts: 'एफआईआर संख्या 45/2026.', draft: 'FIR No. 46/2026.', same: false },
  // Crime number
  { name: 'crime number in words', facts: 'Crime No. 78/2026.', draft: 'Crime Number 78 of 2026.', same: true },
  { name: 'crime number changed', facts: 'Crime No. 78/2026.', draft: 'Crime No. 79/2026.', same: false },
  { name: 'crime Hindi facts', facts: 'अपराध संख्या 78/2026.', draft: 'Crime No. 78/2026.', same: true },
  { name: 'crime Hindi digits changed', facts: 'अपराध संख्या 78/2026.', draft: 'अपराध संख्या 87/2026.', same: false },
  // Case number
  { name: 'case number in words', facts: 'Case No. 123/2026.', draft: 'Case Number 123 of 2026.', same: true },
  { name: 'case number changed', facts: 'Case No. 123/2026.', draft: 'Case No. 132/2026.', same: false },
  { name: 'case Hindi facts', facts: 'वाद संख्या 123/2026.', draft: 'Case No. 123/2026.', same: true },
  { name: 'case suit Hindi changed', facts: 'मुकदमा संख्या 123/2026.', draft: 'मुकदमा संख्या 124/2026.', same: false },
  { name: 'case kind word left out of draft', facts: 'Case No. 123/2026.', draft: 'W.P. No. 123 of 2026.', same: true },
  // Vehicle
  { name: 'vehicle spaces against joined', facts: 'The goods were carried in vehicle UP 32 AB 1234.', draft: 'The goods were carried in vehicle UP32AB1234.', same: true },
  { name: 'vehicle letters changed with spaces', facts: 'The goods were carried in vehicle UP 32 AB 1234.', draft: 'The goods were carried in vehicle UP 32 CD 1234.', same: false },
  { name: 'vehicle hyphens against spaces in Hindi', facts: 'The goods were carried in vehicle UP-32-AB-1234.', draft: 'माल वाहन UP 32 AB 1234 से ले जाया गया।', same: true },
  { name: 'vehicle Hindi digits', facts: 'वाहन UP32AB1234 से माल ले जाया गया।', draft: 'वाहन UP३२AB१२३४ से माल ले जाया गया।', same: true },
  { name: 'vehicle digit changed in Hindi', facts: 'वाहन UP32AB1234 से माल ले जाया गया।', draft: 'वाहन UP32AB1235 से माल ले जाया गया।', same: false },
  { name: 'vehicle lower case spaces', facts: 'The goods were carried in vehicle up 32 ab 1234.', draft: 'The goods were carried in vehicle UP 32 AB 1234.', same: true },
  { name: 'vehicle lower case changed', facts: 'The goods were carried in vehicle up 32 ab 1234.', draft: 'The goods were carried in vehicle up 32 cd 1234.', same: false },
  // Cheque
  { name: 'cheque Hindi digits', facts: 'The cheque number is 445566.', draft: 'चेक संख्या ४४५५६६।', same: true },
  { name: 'cheque number changed', facts: 'The cheque number is 445566.', draft: 'The cheque number is 445567.', same: false },
  { name: 'cheque bearing number', facts: 'cheque number 445566', draft: 'cheque bearing number 445566', same: true },
  { name: 'cheque Hindi number changed', facts: 'चेक संख्या 445566।', draft: 'चेक संख्या 455566।', same: false },
  // Account
  { name: 'account prefix joined in draft', facts: 'Account No. SBIN 0001 2345.', draft: 'Account No. SBIN00012345.', same: true },
  { name: 'account prefix changed with a space', facts: 'Account No. SBIN 0001 2345.', draft: 'Account No. HDFC 0001 2345.', same: false },
  { name: 'account digit changed with spaces', facts: 'Account No. SBIN 0001 2345.', draft: 'Account No. SBIN 0001 2346.', same: false },
  { name: 'account Hindi joined draft', facts: 'खाता संख्या SBIN 0001 2345।', draft: 'खाता संख्या SBIN00012345।', same: true },
  { name: 'account Hindi digits', facts: 'Account No. SBIN 0001 2345.', draft: 'खाता संख्या SBIN ०००१ २३४५।', same: true },
  { name: 'loan account plain digits', facts: 'Loan Account No. 00012345.', draft: 'खाता संख्या 00012345।', same: true },
  // IFSC
  { name: 'IFSC code colon in draft', facts: 'IFSC Code SBIN0001234.', draft: 'IFSC: SBIN0001234.', same: true },
  { name: 'IFSC bank code changed', facts: 'IFSC Code SBIN0001234.', draft: 'IFSC Code HDFC0001234.', same: false },
  { name: 'IFSC last digit changed', facts: 'IFSC Code SBIN0001234.', draft: 'IFSC Code SBIN0001235.', same: false },
  { name: 'IFSC Hindi draft', facts: 'IFSC Code SBIN0001234.', draft: 'आईएफएससी SBIN0001234।', same: true },
  // Khasra
  { name: 'khasra Hindi digits', facts: 'Khasra No. 123/2.', draft: 'खसरा संख्या १२३/२।', same: true },
  { name: 'khasra digit swapped', facts: 'Khasra No. 123/2.', draft: 'Khasra No. 132/2.', same: false },
  { name: 'khasra Hindi facts', facts: 'खसरा संख्या 245/1।', draft: 'Khasra 245/1.', same: true },
  { name: 'khasra Hindi part changed', facts: 'खसरा संख्या 245/1।', draft: 'खसरा संख्या 245/2।', same: false },
  // Plot
  { name: 'plot Hindi draft', facts: 'Plot No. 18.', draft: 'प्लॉट संख्या 18।', same: true },
  { name: 'plot number swapped', facts: 'Plot No. 18.', draft: 'Plot No. 81.', same: false },
  { name: 'plot Hindi facts', facts: 'प्लॉट संख्या 18।', draft: 'Plot No. 18.', same: true },
  // PIN
  { name: 'PIN Hindi digits', facts: 'PIN Code 226001.', draft: 'पिन कोड २२६००१।', same: true },
  { name: 'PIN last digit changed', facts: 'PIN Code 226001.', draft: 'PIN Code 226002.', same: false },
  { name: 'PIN without code word in facts', facts: 'PIN 226001', draft: 'PIN Code 226001', same: true },
  { name: 'PIN digits reordered Hindi', facts: 'पिन कोड 226001।', draft: 'पिन कोड 220601।', same: false },
  // Phone
  { name: 'phone Hindi draft', facts: 'Phone No. 0522233445.', draft: 'फोन नंबर 0522233445।', same: true },
  { name: 'phone last digit changed', facts: 'Phone No. 0522233445.', draft: 'Phone No. 0522233446.', same: false },
  { name: 'phone Hindi facts', facts: 'फोन नंबर 0522233445।', draft: 'Phone 0522233445.', same: true },
  // Letter numbers with slashes
  { name: 'letter Hindi draft', facts: 'Letter No. 123/2026.', draft: 'पत्र संख्या 123/2026।', same: true },
  { name: 'letter year changed', facts: 'Letter No. ABC/123/2026.', draft: 'Letter No. ABC/123/2027.', same: false },
  { name: 'letter of year separator', facts: 'Letter No. ABC/123/2026.', draft: 'पत्र संख्या ABC/123 of 2026।', same: true },
  { name: 'letter letters changed', facts: 'पत्र संख्या ABC/123/2026।', draft: 'पत्र संख्या ABD/123/2026।', same: false },
  // Kind words left out or written another way
  { name: 'FIR kind word left out', facts: 'F.I.R. No. 12/2026.', draft: '12/2026.', same: true },
  { name: 'FIR year changed behind dots', facts: 'F.I.R. No. 12/2026.', draft: 'F.I.R. 12/2027.', same: false },
  { name: 'writ year separator Hindi', facts: 'FIR No. 12/2026.', draft: 'FIR 12 सन् 2026.', same: true },
  { name: 'FIR varsha separator', facts: 'FIR No. 12/2026.', draft: 'FIR 12 वर्ष 2026.', same: true },
  { name: 'FIR number word separator', facts: 'FIR No. 12/2026.', draft: 'FIR 12 number 2026.', same: true },
  { name: 'writ after a copula', facts: 'The case is WP-123/2026.', draft: 'WP 123 of 2026.', same: true },
  { name: 'FIR dotted with spaces', facts: 'F. I. R. No. 12/2026.', draft: 'FIR 12/2026.', same: true },
  { name: 'writ dotted with spaces', facts: 'W. P. No. 123/2026.', draft: 'WP 123/2026.', same: true },
  { name: 'IFSC dotted', facts: 'I.F.S.C. SBIN0001234.', draft: 'IFSC SBIN0001234.', same: true },
  { name: 'PIN dotted', facts: 'P. I. N. 226001.', draft: 'PIN 226001.', same: true },
  { name: 'writ written out in facts', facts: 'Writ Petition No. 123 of 2026.', draft: 'W.P. No. 123/2026.', same: true },
  { name: 'bail kind word left out of draft', facts: 'Bail Application No. 456/2026.', draft: '456 of 2026.', same: true },
  { name: 'crime kind word left out of draft', facts: 'Crime No. 78/2026.', draft: '78/2026.', same: true },
  { name: 'account hyphenated prefix', facts: 'Account No. SBIN-0001-2345.', draft: 'SBIN 0001 2345.', same: true },
  { name: 'vehicle joined in facts spaced in draft', facts: 'vehicle UP32AB1234', draft: 'vehicle UP 32 AB 1234', same: true },
  { name: 'vehicle hyphen letters changed', facts: 'vehicle UP-32-AB-1234', draft: 'vehicle UP-32-CD-1234', same: false },
  { name: 'PIN code word in facts', facts: 'PIN code 226001.', draft: 'PIN 226001.', same: true },
  { name: 'letter bearing number', facts: 'letter bearing number ABC/123/2026', draft: 'letter No. ABC/123/2026', same: true },
  { name: 'IFSC code lower case in facts', facts: 'IFSC code SBIN0001234', draft: 'IFSC code HDFC0001234', same: false },
  { name: 'cheque followed by of Rs', facts: 'Cheque No. 445566 of Rs 40,000.', draft: 'Cheque No. 445566 for Rs 40,000.', same: true },
  { name: 'khasra Hindi digits in draft', facts: 'Khasra 245/1.', draft: 'Khasra २४५/१.', same: true },
  { name: 'case Devanagari digits in facts', facts: 'मुकदमा संख्या १२३/२०२६।', draft: 'Case No. 123 of 2026.', same: true },
  { name: 'account longer digit run in draft', facts: 'Account No. SBIN 0001 2345.', draft: 'Account No. SBIN 0001 23450.', same: false },
  { name: 'writ slash and hyphen alike', facts: 'Case No. WP-123/2026.', draft: 'Case No. WP-123-2026.', same: true },
  { name: 'writ dotted draft', facts: 'Case No. WP-123/2026.', draft: 'W.P. No. 123/2026.', same: true },
  { name: 'letter number changed', facts: 'Letter No. 123/2026.', draft: 'Letter No. 123/2027.', same: false },
  { name: 'FIR with spaces between number and year', facts: 'FIR No. 12/2026.', draft: 'FIR No. 12 2026.', same: true },
  { name: 'Hindi number word with a zero in facts', facts: 'खसरा नं० 123 है।', draft: 'खसरा 123 है।', same: true },
  { name: 'Hindi number word with an ASCII zero', facts: 'खसरा नं0 123 है।', draft: 'खसरा 123 है।', same: true },
  { name: 'Hindi kramank word with a zero', facts: 'FIR क्र० 45 दर्ज है।', draft: 'FIR 45 दर्ज है।', same: true },
];

const numberGaps = (facts: string, draft: string) =>
  detailGaps({ facts: [fact(facts)], draft }).filter((gap) => gap.kind === 'number');

describe('detailGaps numbers: one form on both sides', () => {
  for (const pair of PAIRS) {
    it(`${pair.same ? 'holds' : 'warns for'} ${pair.name}`, () => {
      const gaps = numberGaps(pair.facts, pair.draft);
      if (pair.same) expect(gaps).toEqual([]);
      else expect(gaps.length).toBeGreaterThan(0);
    });
  }

  it('has at least forty pairs in the table', () => {
    expect(PAIRS.length).toBeGreaterThanOrEqual(40);
  });

  it('reports the whole changed value as the fact wrote it', () => {
    const gaps = numberGaps('The goods were carried in vehicle UP 32 AB 1234.', 'The goods were carried in vehicle UP 32 CD 1234.');
    expect(gaps[0]?.detail).toBe('vehicle UP 32 AB 1234');
  });

  it('reports a changed account prefix with a space', () => {
    const gaps = numberGaps('Account No. SBIN 0001 2345.', 'Account No. HDFC 0001 2345.');
    expect(gaps[0]?.detail).toBe('Account SBIN 0001 2345');
  });

  it('keeps an ordinary sentence with a number in it quiet', () => {
    expect(numberGaps('In paragraph 4 of the order, the second respondent refused.',
      'The second respondent refused.')).toEqual([]);
  });

  it('does not read a short prose word after a number as part of it', () => {
    expect(numberGaps('Cheque No. 445566 dt 4 May 2031.', 'Cheque No. 445566 dated 4 May 2031.')).toEqual([]);
  });
});
