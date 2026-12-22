// p98-w7: round 3 fixes on the document-answer path and both revise_section fields. Every check reads the outgoing
// JSON body the relay receives and the restored text equals the input exactly. Invented names only.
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

describe('case 1: title or name evidence beats the stop list', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const cases: readonly (readonly [string, RegExp, readonly string[]])[] = [
    ['Judge Kelvar Nazir Family Court signed. Nazir appeared later.',
      /^Judge \[\[PARTY_\d+\]\] Family Court signed\. \[\[PARTY_\d+\]\] appeared later\.$/u, ['Kelvar', 'Nazir']],
    ['Justice Kelvar Nazir Family Court signed. Nazir appeared later.',
      /^Justice \[\[PARTY_\d+\]\] Family Court signed\. \[\[PARTY_\d+\]\] appeared later\.$/u, ['Kelvar', 'Nazir']],
    ['Dr Kelvar Nazir Family Court signed. Nazir appeared later.',
      /^Dr \[\[PARTY_\d+\]\] Court signed\. \[\[PARTY_\d+\]\] appeared later\.$/u, ['Kelvar', 'Nazir']],
    ['Dr Kelvar Nazir signed. Nazir appeared later.',
      /^Dr \[\[PARTY_\d+\]\] signed\. \[\[PARTY_\d+\]\] appeared later\.$/u, ['Kelvar', 'Nazir']],
    ['judge kelvar nazir family court signed. nazir appeared later.',
      /^judge \[\[PARTY_\d+\]\] family court signed\. \[\[PARTY_\d+\]\] appeared later\.$/u, ['kelvar', 'nazir']],
    ['judge kelvar nazir family court',
      /^judge \[\[PARTY_\d+\]\] family court$/u, ['kelvar', 'nazir']],
  ];
  for (const field of FIELDS) {
    for (const [text, expected, hidden] of cases) {
      it(`hides the name and the later bare surname in "${text}" in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).toMatch(expected);
        for (const word of hidden) expect(out.sent).not.toContain(word);
        expect(out.restored).toBe(text);
      });
    }
  }
});

describe('case 2: a comma or colon ends the forum phrase', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  // A place word before a name after the punctuation is part of the name (privacy first): both hide.
  const placeAndName: readonly (readonly [string, RegExp])[] = [
    ['High Court, Agra West signed.', /^High Court, \[\[PARTY_\d+\]\] signed\.$/u],
    ['High Court: Agra West signed.', /^High Court: \[\[PARTY_\d+\]\] signed\.$/u],
    ['Before the District Court, Agra West deposed.', /^Before the District Court, \[\[PARTY_\d+\]\] deposed\.$/u],
    ['Before the District Court: Agra West deposed.', /^Before the District Court: \[\[PARTY_\d+\]\] deposed\.$/u],
    ['Family Court, Agra West signed.', /^Family Court, \[\[PARTY_\d+\]\] signed\.$/u],
    ['Family Court: Agra West signed.', /^Family Court: \[\[PARTY_\d+\]\] signed\.$/u],
    ['High Court: Agra Quillon signed.', /^High Court: \[\[PARTY_\d+\]\] signed\.$/u],
  ];
  // A name after a forum and its punctuation is read as its own phrase, never as part of the forum.
  const nameAfterPunctuation: readonly (readonly [string, RegExp, readonly string[]])[] = [
    ['High Court, Qorrel signed.', /^High Court, \[\[PARTY_\d+\]\] signed\.$/u, ['Qorrel']],
    ['High Court: Qorrel signed.', /^High Court: \[\[PARTY_\d+\]\] signed\.$/u, ['Qorrel']],
    ['Family Court: Qorrel signed.', /^Family Court: \[\[PARTY_\d+\]\] signed\.$/u, ['Qorrel']],
    ['Real Estate Regulatory Authority: Qorrel signed.',
      /^Real Estate Regulatory Authority: \[\[PARTY_\d+\]\] signed\.$/u, ['Qorrel']],
  ];
  for (const field of FIELDS) {
    for (const [text, expected] of placeAndName) {
      it(`hides the place and name after punctuation in "${text}" in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).toMatch(expected);
        expect(out.sent).not.toContain('Agra');
        expect(out.sent).not.toContain('Quillon');
        expect(out.sent).not.toContain('West');
        expect(out.restored).toBe(text);
      });
    }
    for (const [text, expected, hidden] of nameAfterPunctuation) {
      it(`hides the name after punctuation in "${text}" in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).toMatch(expected);
        for (const word of hidden) expect(out.sent).not.toContain(word);
        expect(out.restored).toBe(text);
      });
    }
  }
});

describe('case 3: Patna is part of the person name after a title', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const cases: readonly (readonly [string, RegExp])[] = [
    ['Judge Kelvar Patna Family Court heard it. Patna signed.',
      /^Judge \[\[PARTY_\d+\]\] Family Court heard it\. \[\[PARTY_\d+\]\] signed\.$/u],
    ['Judge Kelvar Patna signed. Patna appeared later.',
      /^Judge \[\[PARTY_\d+\]\] signed\. \[\[PARTY_\d+\]\] appeared later\.$/u],
  ];
  for (const field of FIELDS) {
    for (const [text, expected] of cases) {
      it(`hides Kelvar Patna and the later bare Patna in "${text}" in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).toMatch(expected);
        expect(out.sent).not.toContain('Kelvar');
        expect(out.sent).not.toContain('Patna');
        if (text.includes('Family Court')) expect(out.sent).toContain('Family Court');
        expect(out.restored).toBe(text);
      });
    }
  }
});

describe('case 4: Hindi place before a Hindi forum stays readable; न्यायमूर्ति is a title', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const forums = ['न्यायालय', 'अदालत', 'उच्च न्यायालय', 'जिला न्यायालय', 'पारिवारिक न्यायालय'] as const;
  for (const field of FIELDS) {
    for (const forum of forums) {
      const text = `श्री रोज़ क़िल्वर आगरा ${forum} में उपस्थित थे। आगरा में आदेश जारी हुआ।`;
      it(`hides रोज़ क़िल्वर and keeps आगरा before ${forum} in the ${field.label}`, () => {
        const out = field.sent(setup, text);
        expect(out.sent).not.toContain('रोज़');
        expect(out.sent).not.toContain('क़िल्वर');
        expect(out.sent.match(/आगरा/gu)?.length ?? 0).toBe(2);
        expect(out.sent).toContain(forum);
        expect(out.sent).toMatch(maskToken);
        expect(out.restored).toBe(text);
      });
    }
    it(`reads a name after न्यायमूर्ति in the ${field.label}`, () => {
      const text = 'न्यायमूर्ति रोज़ क़िल्वर ने आदेश दिया।';
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain('रोज़');
      expect(out.sent).not.toContain('क़िल्वर');
      expect(out.sent).toContain('न्यायमूर्ति');
      expect(out.sent).toMatch(/^न्यायमूर्ति \[\[PARTY_\d+\]\] ने आदेश दिया।$/u);
      expect(out.restored).toBe(text);
    });
    it(`keeps आगरा readable after a न्यायमूर्ति name in the ${field.label}`, () => {
      const text = 'न्यायमूर्ति रोज़ क़िल्वर आगरा जिला न्यायालय में उपस्थित थे।';
      const out = field.sent(setup, text);
      expect(out.sent).not.toContain('रोज़');
      expect(out.sent).not.toContain('क़िल्वर');
      expect(out.sent).toContain('आगरा जिला न्यायालय');
      expect(out.sent).toMatch(maskToken);
      expect(out.restored).toBe(text);
    });
  }
});

describe('case 5: Hindi stop words after a titled name stay readable', () => {
  const setup = setupFor(NO_INPUT_NAME_REGISTERED);
  const stops = ['सचिव', 'मंत्री', 'सरकार', 'पुलिस', 'राज्य', 'नगर', 'अध्यक्ष', 'निदेशक', 'प्रबंधक', 'शिक्षक', 'बिना'] as const;
  for (const field of FIELDS) {
    for (const stop of stops) {
      it(`keeps ${stop} readable after श्री रोज़ क़िल्वर in the ${field.label}`, () => {
        const text = `श्री रोज़ क़िल्वर ${stop} ने कहा।`;
        const out = field.sent(setup, text);
        expect(out.sent).not.toContain('रोज़');
        expect(out.sent).not.toContain('क़िल्वर');
        expect(out.sent).toContain('श्री');
        expect(out.sent).toContain(stop);
        expect(out.sent).toMatch(new RegExp(`^श्री \\[\\[PARTY_\\d+\\]\\] ${stop} ने कहा।$`, 'u'));
        expect(out.restored).toBe(text);
      });
    }
  }
});
