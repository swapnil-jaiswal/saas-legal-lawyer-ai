// Long numbers in document answers: every invented 9 to 18 digit number is hidden in the final outgoing JSON,
// whatever its spacing or script, and legal references, dates, amounts, page numbers and PIN codes stay readable.
// Numbers are built from pieces so no source line carries a telephone-like number.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, unmask } from '@arzi/core/masking';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
const DIGITS = '112233445566778899';
const DEV = '०१२३४५६७८९';

const number = (length: number): string => DIGITS.slice(0, length);
const devanagari = (digits: string): string => Array.from(digits, (digit) => DEV[Number(digit)] ?? digit).join('');
const grouped = (digits: string, size: number, separator: string): string => {
  const pieces: string[] = [];
  for (let at = 0; at < digits.length; at += size) pieces.push(digits.slice(at, at + size));
  return pieces.join(separator);
};
const pairs = (digits: string, separator: string): string => grouped(digits, 2, separator);
const singles = (digits: string, separator: string): string => grouped(digits, 1, separator);

const matterOf = (text: string): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docAnswers: { legal_representatives: text } satisfies DocAnswers,
});

const send = (text: string): { json: string; answer: string; map: ReturnType<typeof withRequestHidden> } => {
  const request = {
    task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
    matter: { answers: docAnswerLines(def, { legal_representatives: text } as DocAnswers) }, context: [], authorities: [],
  };
  const map = withRequestHidden(buildMaskMapFromParties(PARTIES), def, matterOf(text) as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, answer: parsed.matter.answers.map((entry) => entry.answer).join('\n'), map };
};

describe('document answers hide every 9 to 18 digit number in the final outgoing JSON', () => {
  it('hides unbroken numbers of every length from 9 to 18 and restores each exactly', () => {
    for (let length = 9; length <= 18; length += 1) {
      const digits = number(length);
      const text = `Account ${digits} was recorded in the application.`;
      const sent = send(text);
      expect(sent.json, text).not.toContain(digits);
      expect(sent.answer, text).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(sent.answer, sent.map), text).toBe(text);
    }
  });

  it('hides every grouping of spaces and dashes for a 14 digit number', () => {
    const digits = number(14);
    const forms = [digits, grouped(digits, 3, ' '), grouped(digits, 4, ' '), grouped(digits, 5, '-'),
      pairs(digits, ' '), pairs(digits, '-'), singles(digits, ' '), singles(digits, '-')];
    for (const typed of forms) {
      const text = `Account ${typed} was recorded.`;
      const sent = send(text);
      expect(sent.json, typed).not.toContain(typed);
      expect(sent.answer, typed).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(sent.answer, sent.map), typed).toBe(text);
    }
  });

  it('hides a number at the start, at the end, inside brackets, after a comma and in Hindi text', () => {
    const digits = number(14);
    const texts = [
      `${digits} was recorded in the application.`,
      'The account was recorded as '.concat(digits),
      `The receipt (${digits}) is on the record.`,
      `The account, ${digits} was noted by the clerk.`,
      `खाता संख्या ${digits} दर्ज है।`,
      `खाता संख्या ${devanagari(digits)} दर्ज है।`,
    ];
    for (const text of texts) {
      const sent = send(text);
      expect(sent.json, text).not.toContain(digits);
      expect(sent.json, text).not.toContain(devanagari(digits));
      expect(sent.answer, text).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(sent.answer, sent.map), text).toBe(text);
    }
  });

  it('hides Devanagari digits of every length from 9 to 18 and restores them exactly', () => {
    for (let length = 9; length <= 18; length += 1) {
      const typed = devanagari(number(length));
      const text = `खाता ${typed} दर्ज है।`;
      const sent = send(text);
      expect(sent.json, text).not.toContain(typed);
      expect(sent.answer, text).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(sent.answer, sent.map), text).toBe(text);
    }
  });
});

describe('document answers keep legal references, dates, amounts, page numbers and PIN codes readable', () => {
  const clear = [
    ['(', '2019', ') ', '4 ', 'SCC', ' ', '123'].join(''),
    ['AIR', ' ', '1973', ' ', 'SC', ' ', '1461'].join(''),
    ['2024', ' ', 'SCC', ' ', 'OnLine', ' ', 'All', ' ', '123'].join(''),
    'Writ Petition No. 1234 of 2024',
    'Civil Appeal No. 5678 of 2023',
    'Section 138',
    '12.03.2026',
    'Rs. 1,25,000',
    '₹ 12,50,000.00',
    'page 123',
    'paragraph 45',
    'PIN 226001',
  ];
  for (const phrase of clear) {
    it(`leaves "${phrase}" in clear in the final outgoing JSON`, () => {
      const text = `The record notes ${phrase} in the application.`;
      const sent = send(text);
      expect(sent.answer, phrase).toBe(text);
      expect(sent.json, phrase).not.toMatch(/\[\[PARTY_\d+\]\]/);
    });
  }
});
