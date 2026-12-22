// The whole send path over a long document answer stays quick: the title before a name is read in a bounded window
// and a page line in one pass, so a realistic answer of about 32,000 characters is prepared and checked in well under
// two seconds on the shared worker machines. Invented names only.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withOutgoingHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const PARTIES = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' }];

const PARAGRAPHS = [
  'The tenant is Imran\nKhan and he paid rent to Smt. Mirel Tandakar on 4 May 2021.',
  'Imran Khan, Advocate. Will King signed the deed before Judge Rovan Selk in Court No. 3.',
  'The deponent met Dr. Balmir Qoshelle and his son, Rovan Selk, at the office of the Municipality.',
  'She said will sign the deed and may attend the hearing fixed on 12 July 2022 at 11:00 a.m.',
  'Notice was served on Smt. Sunita Nagar, Shri Dev Gautam and the Service Tax Officer, Room 214.',
  'The account number 24110-12345 and the register entry through its Manager, Sona Verma, were read.',
  'A copy of the order dated 3 January 2020 runs from line 1 of the record to page 42 of the file.',
  'The landlord, Shri Kelvar Morvek, and the tenant, Smt. Tandakar, signed before the Notary Public.',
];
const PAGE_LINES = ['- 2 -', 'Page 3 of 12', 'pg. 4', 'no. 5', '6', '\u2013 7 \u2013'];

const longAnswer = (): string => {
  const parts: string[] = [];
  let length = 0;
  let turn = 0;
  while (length < 32000) {
    const piece = `${PARAGRAPHS[turn % PARAGRAPHS.length] as string}\n${PAGE_LINES[turn % PAGE_LINES.length] as string}\n`;
    parts.push(piece);
    length += piece.length;
    turn += 1;
  }
  return parts.join('').slice(0, 32000);
};

describe('the send path over a long document answer', () => {
  it('hides the names of a 32,000-character answer and builds the body within two seconds', () => {
    const definition = ALL_DEFINITIONS.find((entry) =>
      entry.questions.some((question) => (question.kind ?? 'text') === 'text'));
    expect(definition).toBeDefined();
    const question = definition!.questions.find((item) => (item.kind ?? 'text') === 'text')!;
    const answer = longAnswer();
    expect(answer.length).toBe(32000);
    const matter: MatterBodyV1 = { ...emptyMatter(), parties: PARTIES, docAnswers: { [question.key]: answer } };
    const request = { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
      matter, context: [], authorities: [] };
    const started = Date.now();
    const map = withOutgoingHidden(buildMaskMapFromParties(PARTIES), definition!, matter);
    const built = buildOutgoing('model', request as never, map);
    const elapsed = Date.now() - started;
    expect(built.ok).toBe(true);
    expect(map.entries.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(2000);
  });
});
