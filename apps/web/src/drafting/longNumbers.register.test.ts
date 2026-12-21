// A standalone long number in a register tail: the register map itself hides it and the final outgoing JSON
// carries no digit of it, in every grouping and in both digit scripts. Numbers are invented, built from pieces.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, mask, unmask } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DIGITS = '112233445566778899';
const DEV = '०१२३४५६७८९';
const number = (length: number): string => DIGITS.slice(0, length);
const devanagari = (digits: string): string => Array.from(digits, (digit) => DEV[Number(digit)] ?? digit).join('');
const grouped = (digits: string, size: number, separator: string): string => {
  const pieces: string[] = [];
  for (let at = 0; at < digits.length; at += size) pieces.push(digits.slice(at, at + size));
  return pieces.join(separator);
};

const registerMap = (party: string) =>
  buildMaskMapFromParties([{ id: 'p1', order: 1, name: party, aliases: [] }] as never);

const sentOut = (party: string, answer: string): { json: string; party: string; answer: string; map: ReturnType<typeof withRequestHidden> } => {
  const request = {
    task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
    matter: { parties: [{ name: party, role: 'respondent', description: '' }], answers: [{ question: 'Q', answer }] },
    context: [], authorities: [],
  };
  const hidden = withRequestHidden(registerMap(party), null, emptyMatter(), request);
  const built = buildOutgoing('model', request as never, hidden);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as {
    matter: { parties: { name: string }[]; answers: { answer: string }[] };
  };
  return { json: built.body.json, party: parsed.matter.parties[0]?.name ?? '',
    answer: parsed.matter.answers[0]?.answer ?? '', map: hidden };
};

const cases: [string, string][] = (() => {
  const lone = number(14);
  const spaces = grouped(lone, 4, ' ');
  const dashes = grouped(lone, 3, '-');
  const dev = devanagari(lone);
  const short = number(9);
  return [
    [`M/s Zorvan Traders through District Court, ${lone}`, lone],
    [`M/s Zorvan Traders through its proprietor Mr Rera (${lone})`, lone],
    [`M/s Zorvan Traders through District Court, ${spaces}`, spaces],
    [`M/s Zorvan Traders through its proprietor Mr Rera (${dashes})`, dashes],
    [`M/s Zorvan Traders through District Court, ${dashes}`, dashes],
    [`M/s Zorvan Traders through District Court, ${dev}`, dev],
    [`M/s Zorvan Traders through District Court, ${short}`, short],
    [`M/s Zorvan Traders through its proprietor Mr Rera (${short})`, short],
  ];
})();

describe('the register map hides a standalone long number in the register tail', () => {
  for (const [party, typed] of cases) {
    it(`hides and restores exactly the number in "${party}"`, () => {
      const map = registerMap(party);
      const masked = mask(party, map);
      expect(masked, party).not.toContain(typed);
      expect(masked, party).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(masked, map), party).toBe(party);
    });
  }
});

describe('the final outgoing JSON carries no digit of a standalone number in the register tail', () => {
  for (const [party, typed] of cases) {
    it(`hides and restores exactly the number in "${party}"`, () => {
      const sent = sentOut(party, `The witness gave ${typed} in evidence.`);
      expect(sent.json, party).not.toContain(typed);
      expect(sent.party, party).not.toContain(typed);
      expect(sent.answer, party).not.toContain(typed);
      expect(sent.party, party).toMatch(/\[\[PARTY_\d+\]\]/);
      expect(unmask(sent.party, sent.map), party).toBe(party);
      expect(unmask(sent.answer, sent.map), party).toBe(`The witness gave ${typed} in evidence.`);
    });
  }
});
