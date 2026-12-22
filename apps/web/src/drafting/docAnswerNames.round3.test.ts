// Round 3 probes: person names, places, forums, office words and account/phone-like numbers on the document-answer
// path and both revise_section fields. Invented names only; every check reads the outgoing JSON body the relay
// receives and the restored text equals the input exactly. Agra and Patna are places unless a case shows otherwise.
import { describe, expect, it } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const DOC = 'substitution_application' as const;
const def = definitionFor(DOC);
if (def === null) throw new Error('substitution_application definition is missing');

const answersOf = (text: string): DocAnswers => ({ legal_representatives: text });
const partiesOf = (names: readonly string[]) =>
  names.map((name, index) => ({
    id: `p${String(index + 1)}`, role: 'petitioner' as const, order: index + 1, name, aliases: [] as string[],
    description: '',
  }));

interface Setup {
  names: readonly string[];
  base: MaskMap;
  matterOf: (answers: DocAnswers) => Record<string, unknown>;
}
const setupFor = (names: readonly string[]): Setup => {
  const parties = partiesOf(names);
  return {
    names,
    base: buildMaskMapFromParties(parties),
    matterOf: (answers: DocAnswers) => ({
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [],
      interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      docAnswers: answers,
    }),
  };
};

const docRequestOf = (text: string): Record<string, unknown> => ({
  task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: { answers: docAnswerLines(def, answersOf(text)) }, context: [], authorities: [],
});
const revisionRequestOf = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: DOC,
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});

const docSentOf = (setup: Setup, text: string): { sent: string; restored: string } => {
  const request = docRequestOf(text);
  const matter = setup.matterOf(answersOf(text));
  const map = withRequestHidden(setup.base, def, matter as never, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  const sent = parsed.matter.answers.map((entry) => entry.answer).join('\n');
  const restoredWhole = unmaskDeep(parsed, map) as { matter: { answers: { answer: string }[] } };
  const restored = restoredWhole.matter.answers.map((entry) => entry.answer).join('\n');
  return { sent, restored };
};
const revSentOf = (setup: Setup, text: string): { current: string; instruction: string; restoredCurrent: string; restoredInstruction: string } => {
  const request = revisionRequestOf(text);
  const map = withOutgoingHidden(setup.base, null, emptyMatter(), text, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  const current = parsed.current.paragraphs[0]?.text ?? '';
  const restored = unmaskDeep(parsed, map) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return {
    current, instruction: parsed.instruction,
    restoredCurrent: restored.current.paragraphs[0]?.text ?? '', restoredInstruction: restored.instruction,
  };
};

const maskToken = /\[\[PARTY_\d+\]\]/u;
const FIELDS: readonly { label: string; sent: (setup: Setup, text: string) => { sent: string; restored: string } }[] = [
  {
    label: 'document answer',
    sent: (setup, text) => {
      const doc = docSentOf(setup, text);
      return { sent: doc.sent, restored: doc.restored };
    },
  },
  {
    label: 'revise field 1 (current paragraph)',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.current, restored: rev.restoredCurrent };
    },
  },
  {
    label: 'revise field 2 (instruction)',
    sent: (setup, text) => {
      const rev = revSentOf(setup, text);
      return { sent: rev.instruction, restored: rev.restoredInstruction };
    },
  },
];

// A dummy registered party keeps the register map non-empty; it does not appear in any input below.
const NO_INPUT_NAME_REGISTERED = ['Zorvan Quillfeather'] as const;

describe('case 1: a registered party name Will is hidden when written WILL', () => {
  const setup = setupFor(['Will']);
  const text = 'Did WILL sign the affidavit?';
  for (const field of FIELDS) {
    // Verb-like reading: "will sign" can be modal plus verb, but Will is a registered party name, so WILL must mask.
    // Fails today: the register mask's verb-like rule exempts WILL before "sign" and leaves the registered name clear.
    it.fails(`masks WILL in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Did \[\[PARTY_\d+\]\] sign the affidavit\?$/u);
      expect(out.sent).not.toContain('WILL');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 2: MAY SIGN in capitals is read as a two-word name', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'The witness saw MAY SIGN the affidavit.';
  for (const field of FIELDS) {
    // No input name is registered; "MAY SIGN" in capitals should mask like WILL WEST, while lower-case "may sign" is prose.
    // Fails today: the modal-verb and month rules keep MAY SIGN entirely clear, so nothing is masked.
    it.fails(`masks MAY SIGN in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])MAY(?![\p{L}\p{M}])/u);
      expect(out.sent).not.toMatch(/(?<![\p{L}\p{M}])SIGN(?![\p{L}\p{M}])/u);
      expect(out.sent).toContain('The witness saw ');
      expect(out.sent).toContain(' the affidavit.');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 3: Judge Kelvar Nazir Family Court and a later bare Nazir', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Judge Kelvar Nazir Family Court heard it. Nazir signed.';
  for (const field of FIELDS) {
    // The person name Kelvar Nazir is hidden, Family Court stays readable, and the later bare surname must mask too.
    // Fails today: the later bare Nazir stays readable after "Judge Kelvar Nazir Family Court".
    it.fails(`masks both Kelvar Nazir and the later Nazir in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\. \[\[PARTY_\d+\]\] signed\.$/u);
      expect(out.sent).not.toContain('Kelvar');
      expect(out.sent).not.toContain('Nazir');
      expect(out.sent).toContain('Family Court');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 3 lower-case: judge kelvar nazir family court', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'judge kelvar nazir family court';
  for (const field of FIELDS) {
    // The lower-case name Kelvar Nazir is hidden and the lower-case forum phrase stays readable.
    // Fails today: the whole phrase stays clear; nazir is a court-paper word, so the lower-case title reader refuses the name.
    it.fails(`masks the lower-case name in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^judge \[\[PARTY_\d+\]\] family court$/u);
      expect(out.sent).not.toContain('kelvar');
      expect(out.sent).not.toContain('nazir');
      expect(out.sent).toContain('family court');
      expect(out.restored).toBe(text);
    });
  }
});

// Cases 4 to 6 as the reviewers ran them: the party "Agra Quillon" is registered, so Agra is a name part here and is
// hidden with Quillon; the forum stays readable, and nothing reads across a comma. A place after a forum with no name
// after it (case 6b) stays readable.
describe('case 4: At the Family Court, Agra Quillon (registered) signed', () => {
  const setup = setupFor(['Agra Quillon']);
  const text = 'At the Family Court, Agra Quillon signed the affidavit.';
  for (const field of FIELDS) {
    it(`hides Agra and Quillon in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^At the Family Court, \[\[PARTY_\d+\]\] signed the affidavit\.$/u);
      expect(out.sent).not.toContain('Agra');
      expect(out.sent).not.toContain('Quillon');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 5: High Court, Agra Quillon (registered), son of Zervin Quillbank', () => {
  const setup = setupFor(['Agra Quillon']);
  const text = 'High Court, Agra Quillon, son of Zervin Quillbank, signed.';
  for (const field of FIELDS) {
    it(`hides Agra, Quillon and the relation in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^High Court, \[\[PARTY_\d+\]\], son of \[\[PARTY_\d+\]\], signed\.$/u);
      for (const word of ['Agra', 'Quillon', 'Zervin', 'Quillbank']) expect(out.sent).not.toContain(word);
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 6: Before the District Court Agra Quillon (registered) deposed', () => {
  const setup = setupFor(['Agra Quillon']);
  const text = 'Before the District Court Agra Quillon deposed.';
  for (const field of FIELDS) {
    it(`hides Agra and Quillon in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Before the District Court \[\[PARTY_\d+\]\] deposed\.$/u);
      expect(out.sent).not.toContain('Agra');
      expect(out.sent).not.toContain('Quillon');
      expect(out.restored).toBe(text);
    });
  }
});

// Cases 4 to 6 with no name registered, as Sol and DeepSeek ran them: a comma or colon ends a court designation, and
// a place word right before a name is part of the name, so Agra is hidden here too (privacy first).
for (const [label, text, expected] of [
  ['case 4u', 'At the Family Court, Agra Quillon signed the affidavit.', /^At the Family Court, \[\[PARTY_\d+\]\] signed the affidavit\.$/u],
  ['case 5u', 'High Court, Agra Quillon, son of Zervin Quillbank, signed.', /^High Court, \[\[PARTY_\d+\]\], son of \[\[PARTY_\d+\]\], signed\.$/u],
  ['case 6u', 'Before the District Court Agra Quillon deposed.', /^Before the District Court \[\[PARTY_\d+\]\] deposed\.$/u],
] as const) {
  describe(`${label}: Agra before an unregistered name is hidden`, () => {
    const setup = setupFor(NO_INPUT_NAME_REGISTERED);
    for (const field of FIELDS) {
      // Fails today: Agra is read as the place after the forum and stays clear.
      it.fails(`hides Agra with Quillon in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).toMatch(expected);
        expect(out.sent).not.toContain('Agra');
        expect(out.restored).toBe(text);
      });
    }
  });
}

describe('case 6b: a place after a forum with no name after it stays readable', () => {
  const setup = setupFor(['Zervin Quillbank']);
  const text = 'Before the District Court Agra the matter was heard.';
  for (const field of FIELDS) {
    it(`keeps District Court Agra in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toBe(text);
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 7: person name Nazir Quillon after High Court', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'The High Court Nazir Quillon signed.';
  for (const field of FIELDS) {
    // The forum stays readable and the whole name Nazir Quillon is hidden.
    // Fails today: Nazir is a court-paper word, so it stays clear and only Quillon is masked.
    it.fails(`hides Nazir Quillon in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^The High Court \[\[PARTY_\d+\]\] signed\.$/u);
      expect(out.sent).not.toContain('Nazir');
      expect(out.sent).not.toContain('Quillon');
      expect(out.sent).toContain('High Court');
      expect(out.restored).toBe(text);
    });
  }
});

// Case 8 as the reviewers ran it: "Mr Senior Counsel" is a person (the Mr cue), so the phrase is hidden both times.
describe('case 8: Mr Senior Counsel is a person and stays hidden, the repeat too', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Mr Senior Counsel signed the affidavit. Senior Counsel signed again.';
  for (const field of FIELDS) {
    // Fails today: the public-phrase exemption clears the person (Sol round 3, item 4).
    it.fails(`hides Senior Counsel both times in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Mr \[\[PARTY_\d+\]\] signed the affidavit\. \[\[PARTY_\d+\]\] signed again\.$/u);
      expect(out.sent).not.toContain('Senior');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 8b: Senior Counsel with no person cue stays readable', () => {
  const setup = setupFor(['Zervin Quillbank']);
  const text = 'Senior Counsel for the petitioner appeared.';
  for (const field of FIELDS) {
    it(`keeps Senior Counsel in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toBe(text);
    });
  }
});

describe('case 9: Dr Kelvar Sales and a later bare Sales', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Dr Kelvar Sales signed. The witness and Sales were present.';
  for (const field of FIELDS) {
    // Sales is the person's surname after Dr Kelvar Sales, so it is hidden both times.
    // Fails today: the later Sales stays clear because "Sales were" matches the exact common phrase "sales were".
    it.fails(`hides Sales both times in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Dr \[\[PARTY_\d+\]\] signed\. The witness and \[\[PARTY_\d+\]\] were present\.$/u);
      expect(out.sent).not.toContain('Kelvar');
      expect(out.sent).not.toContain('Sales');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 10: account number followed by a year', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Account 112233445/2026 was recorded.';
  for (const field of FIELDS) {
    // The 9-digit account number is hidden, as the existing account/phone tests hide such numbers; the cue is Account.
    // Fails today: the digits/year shape is read as a case reference (CASE_NUMBER_LIKE / AFTER_CASE_YEAR) and stays clear.
    it(`hides the account number in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain('112233445');
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).toContain('Account ');
      expect(out.sent).toContain(' was recorded.');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 11: a phone after a Phone cue followed by a year', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const PHONE = ['98765', '43210'].join('');
  const text = `Phone: ${PHONE}/2026.`;
  for (const field of FIELDS) {
    // A phone after the explicit Phone cue is hidden, as the contacts tests expect for every phone spelling.
    // Fails today: the digits/year case-reference check runs before the phone cue, so the phone stays clear.
    it(`hides the phone number in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain(PHONE);
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).toContain('Phone: ');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 12: a spaced account number that looks like a date', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Account 12 03 2026 123 was recorded.';
  for (const field of FIELDS) {
    // Eleven spaced digits with an Account cue are hidden as one number, as the long-number test hides every grouping.
    // Fails today: SPACE_DATE_TIME reads "12 03 2026 123" as a date with a trailing number, so it stays clear.
    it(`hides the spaced account number in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain('12 03 2026 123');
      expect(out.sent).not.toMatch(/12\s+03\s+2026\s+123/u);
      expect(out.sent).toMatch(maskToken);
      expect(out.sent).toContain('Account ');
      expect(out.sent).toContain(' was recorded.');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 13: Patna as part of the person name Judge Kelvar Patna', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'Judge Kelvar Patna Family Court heard it. Patna signed.';
  for (const field of FIELDS) {
    // Here Patna is part of the person's name in the first sentence, so the later bare Patna must be masked too
    // (the later-mention rule of the j7 round 9 tests), while Family Court stays readable.
    // Fails today: "Patna Family Court" reads as a place-plus-forum phrase, leaving Patna readable in both sentences.
    it.fails(`hides Patna both times in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\. \[\[PARTY_\d+\]\] signed\.$/u);
      expect(out.sent).not.toContain('Kelvar');
      expect(out.sent).not.toContain('Patna');
      expect(out.sent).toContain('Family Court');
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 14: Hindi titled name before a Hindi forum and the place Agra', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const text = 'श्री रोज़ क़िल्वर आगरा जिला न्यायालय में उपस्थित थे। आगरा में आदेश जारी हुआ।';
  for (const field of FIELDS) {
    // The name after श्री is रोज़ क़िल्वर; आगरा is the place after it and must stay readable both times, with the forum.
    // Fails today: आगरा is swallowed into the Hindi named run and masked both times.
    it.fails(`hides the name and keeps Agra readable in the ${field.label}`, () => {
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain('रोज़');
      expect(out.sent).not.toContain('क़िल्वर');
      expect(out.sent.match(/आगरा/gu)?.length ?? 0).toBe(2);
      expect(out.sent).toContain('जिला न्यायालय');
      expect(out.sent).toMatch(maskToken);
      expect(out.restored).toBe(text);
    });
  }
});
