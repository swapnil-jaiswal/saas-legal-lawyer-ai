// p98-w1: a registered or detected common name word is hidden in every casing unless short grammar shows the
// ordinary word; question starts, place phrases and public-body phrases exempt only the occurrence and never a title,
// relation or role word. Every example runs on both outgoing paths: the document answer with withOutgoingHidden and
// withRequestHidden, and the revise instruction and current paragraph. Invented names only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const AT = '2026-12-22T10:00:00.000Z';
const def = definitionFor('substitution_application' as const);
if (def === null) throw new Error('substitution_application definition is missing');

const party = (id: string, name: string, order: number) =>
  ({ id, role: 'petitioner' as const, order, name, aliases: [] as string[], description: '' });
const one = (name: string) => [party('pa', name, 1)];
const two = (first: string, second: string) => [party('pa', first, 1), party('pb', second, 2)];

const paragraph = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null });
const draft = (sectionId: string, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: sectionId as never, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] });

type TestParty = ReturnType<typeof party>[];

const matterOf = (parties: TestParty, over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties,
  facts: [{ id: 'f1', text: 'The notice was served on 1 December 2026.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const docRequest = (parties: TestParty, text: string) => {
  const answers: DocAnswers = { legal_representatives: text };
  const matter = matterOf(parties, { docAnswers: answers }, 'substitution_application');
  return {
    matter,
    // The request a document answer really sends: its built answer lines, nothing else.
    request: { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
      docType: 'substitution_application', matter: { answers: docAnswerLines(def, answers) }, context: [], authorities: [] },
  };
};

const docBody = (parties: TestParty, text: string, outgoing: boolean) => {
  const { matter, request } = docRequest(parties, text);
  const base = K.buildMaskMapFromParties(parties);
  const map = outgoing
    ? withOutgoingHidden(base, def, matter, null, request)
    : withRequestHidden(base, def, matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, fields: [parsed.matter.answers.map((entry) => entry.answer).join('\n')],
    map, request, parsed };
};

const reviseBody = (parties: TestParty, text: string) => {
  const matter = matterOf(parties, { sections: { facts: draft('facts', [paragraph('p1', text)]) } }, 'petition');
  const request = S.buildSectionRequest({ m: matter, matterId: 'm-1', sectionId: 'facts', instruction: text,
    requestId: 'r-1', passageText: () => null });
  if (request.task !== 'revise_section') throw new Error('the revise request was not built');
  const map = withRequestHidden(K.buildMaskMapFromParties(parties), definitionFor('petition'), matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return { json: built.body.json,
    fields: [parsed.instruction, parsed.current.paragraphs.map((p) => p.text).join('\n')],
    map, request, parsed };
};

// All four paths in one list: the two document-answer maps and the revise instruction and paragraph.
const allPaths = (parties: TestParty, text: string) => {
  const outgoing = docBody(parties, text, true);
  const request = docBody(parties, text, false);
  const revise = reviseBody(parties, text);
  return [
    { label: 'document answer with withOutgoingHidden', single: [outgoing.fields[0] as string], ...outgoing },
    { label: 'document answer with withRequestHidden', single: [request.fields[0] as string], ...request },
    { label: 'revise instruction', single: [revise.fields[0] as string], ...revise },
    { label: 'revise paragraph', single: [revise.fields[1] as string], ...revise },
  ];
};

const expectHidden = (parties: TestParty, text: string, pattern: RegExp, caseOnly: boolean = false): void => {
  for (const path of allPaths(parties, text)) {
    for (const field of path.single) {
      expect(field, `${path.label}: ${text}`).not.toMatch(pattern);
      expect(field, `${path.label}: ${text}`).toMatch(/\[\[PARTY_\d+\]\]/u);
    }
    expect(path.json, `${path.label} JSON: ${text}`).not.toMatch(pattern);
    expect(K.findUnmasked(path.json, path.map), `${path.label} guard: ${text}`).toEqual([]);
    const restored = K.unmaskDeep(path.parsed, path.map);
    if (caseOnly) {
      // Case of a common word changes unavoidably: the map restores the registered spelling ("West") where the
      // advocate typed "west". Every other character is exact, so only case is compared here.
      expect(JSON.stringify(restored).toLowerCase(), `${path.label} restore: ${text}`)
        .toBe(JSON.stringify(path.request).toLowerCase());
    } else {
      expect(restored, `${path.label} restore: ${text}`).toEqual(JSON.parse(JSON.stringify(path.request)));
    }
  }
};

const expectKept = (parties: TestParty, text: string): void => {
  for (const path of allPaths(parties, text)) {
    for (const field of path.single) expect(field, `${path.label}: ${text}`).toBe(text);
    expect(K.findUnmasked(path.json, path.map), `${path.label} guard: ${text}`).toEqual([]);
    expect(K.unmaskDeep(path.parsed, path.map), `${path.label} restore: ${text}`)
      .toEqual(JSON.parse(JSON.stringify(path.request)));
  }
};

describe('p98-w1 lower-case common name words are hidden unless the short grammar exemptions apply', () => {
  it('hides "make sure west is shown as the karta"', () => {
    expectHidden(one('West'), 'make sure west is shown as the karta', /\bwest\b/iu, true);
  });
  it('hides "west signed"', () => {
    expectHidden(one('West'), 'west signed', /\bwest\b/iu, true);
  });
  it('hides "hope signed"', () => {
    expectHidden(one('Hope'), 'hope signed', /\bhope\b/iu, true);
  });
  it('hides "The west side is open."', () => {
    // ruling 22 Dec: a registered name is hidden in every casing unless grammar shows the ordinary word.
    expectHidden(one('West'), 'The west side is open.', /\bwest\b/iu, true);
  });
  it('hides "rose signed the deed."', () => {
    expectHidden(one('Rose'), 'rose signed the deed.', /\brose\b/iu, true);
  });

  it('keeps "will" as a modal followed by a base verb', () => {
    expectKept(one('Will'), 'The court will consider the law.');
  });
  it('keeps "will not" and "may be" as modals', () => {
    expectKept(one('Will'), 'The court will not hear the appeal.');
    expectKept(one('May'), 'The order may be challenged.');
    expectKept(one('May'), 'The parties may have notice.');
  });
  it('hides "will" right after a title, a relation or a role word', () => {
    expectHidden(one('Will'), 'Shri will signed the deed.', /\bwill\b/iu, true);
    expectHidden(one('Will'), 'The son of will signed the deed.', /\bwill\b/iu, true);
    expectHidden(one('Will'), 'The karta will sign the deed.', /\bwill\b/iu, true);
  });
  it('hides a detected common name word in lower case too', () => {
    expectHidden(one('Zorvan Quillfeather'), 'Dr Mira Hope signed the deed. later hope signed again.',
      /\bhope\b/iu, true);
  });
  it('hides a direction word in a place phrase as on main', () => {
    // round 4 ruling: back to main
    expectHidden(one('West'), 'The house is west of the road.', /\bwest\b/iu, true);
    expectHidden(one('West'), 'West Bengal and West Delhi are places.', /\bwest\b/iu, true);
    expectHidden(two('North', 'South'), 'North Goa and South Mumbai are places.', /\b(north|south)\b/iu, true);
  });
  it('hides "rose" after it, prices or water as on main', () => {
    // round 4 ruling: back to main
    expectHidden(one('Rose'), 'It rose sharply. Prices rose. Water rose.', /\brose\b/iu, true);
  });
});

describe('p98-w1 question starts exempt only Will or May before a subject word with no comma', () => {
  it('hides "Will the court agree?" and "May I ask?" as on main', () => {
    // round 4 ruling: back to main
    expectHidden(one('Will'), 'Will the court agree?', /\bwill\b/iu);
    expectHidden(one('May'), 'May I ask?', /\bmay\b/iu);
  });
  it('hides "West, did you sign the deed?"', () => {
    expectHidden(one('West'), 'West, did you sign the deed?', /\bwest\b/iu);
  });
  it('hides "West signed the deed?"', () => {
    expectHidden(one('West'), 'West signed the deed?', /\bwest\b/iu);
  });
  it('hides "Will, did you sign the deed?" because of the comma', () => {
    expectHidden(one('Will'), 'Will, did you sign the deed?', /\bwill\b/iu);
  });
});

describe('p98-w1 place and public-body phrases never exempt after a title, relation or role word', () => {
  it('hides West in "Justice West Family Court heard it."', () => {
    expectHidden(one('West'), 'Justice West Family Court heard it.', /\bwest\b/iu);
  });
  it('hides West in "Shri West Delhi resident deposed."', () => {
    expectHidden(one('West'), 'Shri West Delhi resident deposed.', /\bwest\b/iu);
  });
  it('hides West after a relation or role word too', () => {
    expectHidden(one('West'), 'S/o West Delhi resident deposed.', /\bwest\b/iu);
    expectHidden(one('West'), 'The karta West Delhi deposed.', /\bwest\b/iu);
  });
  it('hides a registered "West Bengal" after Mr and in the party field', () => {
    const parties = one('West Bengal');
    expectHidden(parties, 'Mr West Bengal signed the affidavit.', /\bWest Bengal\b/iu);
    const rev = reviseBody(parties, 'Mr West Bengal signed the affidavit.');
    expect(rev.json).not.toContain('West Bengal');
    expect(JSON.stringify(rev.parsed)).not.toContain('West Bengal');
  });
});

describe('p98-w1 the masker hides what the guard sees and the send is not refused', () => {
  const REFUSED = 'Judge Agra West Family Court heard it. West signed; Agra then filed.';
  it('hides both names in "Judge Agra West Family Court heard it. West signed; Agra then filed." on every path', () => {
    expectHidden(two('West', 'Agra'), REFUSED, /\b(?:West|Agra)\b/iu);
  });
  it('still hides West in the same text when Agra is not registered', () => {
    expectHidden(one('West'), REFUSED, /\bWest\b/iu);
  });
});
