// p98-w4: place-word parts of a titled name, whole titled names with a place word, the shared masker/guard context
// decision, exact public phrases that stay readable while the name stays hidden elsewhere, and forum articles.
// Every example runs on both outgoing document-answer paths (withOutgoingHidden and withRequestHidden) and on the
// revise instruction and current paragraph, including the name in one revise field and the repeat in the other.
// Exact unmask and no refusal are checked on every path. Invented names only.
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

type TestParty = { id: string; role: 'petitioner'; order: number; name: string; aliases: string[]; description: string };
const party = (name: string): TestParty => ({ id: 'pa', role: 'petitioner', order: 1, name, aliases: [], description: '' });
const ZORVAN = party('Zorvan Quillfeather');

const paragraph = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null });
const draft = (sectionId: string, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: sectionId as never, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }] });

const matterOf = (parties: TestParty[], over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties,
  facts: [{ id: 'f1', text: 'The notice was served on 1 December 2026.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const docRequest = (parties: TestParty[], text: string) => {
  const answers: DocAnswers = { legal_representatives: text };
  const matter = matterOf(parties, { docAnswers: answers }, 'substitution_application');
  return {
    matter,
    // The request a document answer really sends: its built answer lines, nothing else.
    request: { task: 'draft_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts',
      docType: 'substitution_application', matter: { answers: docAnswerLines(def, answers) }, context: [], authorities: [] },
  };
};

const docBody = (parties: TestParty[], text: string, outgoing: boolean) => {
  const { matter, request } = docRequest(parties, text);
  const base = K.buildMaskMapFromParties(parties);
  const map = outgoing
    ? withOutgoingHidden(base, def, matter, null, request)
    : withRequestHidden(base, def, matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { matter: { answers: { answer: string }[] } };
  return { json: built.body.json, answer: parsed.matter.answers.map((entry) => entry.answer).join('\n'),
    map, request, parsed };
};

const reviseBody = (parties: TestParty[], instructionText: string, paragraphText: string) => {
  const matter = matterOf(parties, { sections: { facts: draft('facts', [paragraph('p1', paragraphText)]) } }, 'petition');
  const request = S.buildSectionRequest({ m: matter, matterId: 'm-1', sectionId: 'facts', instruction: instructionText,
    requestId: 'r-1', passageText: () => null });
  if (request.task !== 'revise_section') throw new Error('the revise request was not built');
  const map = withRequestHidden(K.buildMaskMapFromParties(parties), definitionFor('petition'), matter, request);
  const built = buildOutgoing('model', request as never, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
  return { json: built.body.json, instruction: parsed.instruction,
    paragraph: parsed.current.paragraphs.map((entry) => entry.text).join('\n'), map, request, parsed };
};

// All four paths in one list: the two document-answer maps and the revise instruction and paragraph. The revise
// fields may carry different text, so the name in one field and its repeat in the other are both exercised.
const allPaths = (parties: TestParty[], docText: string, instructionText: string = docText,
  paragraphText: string = docText) => {
  const outgoing = docBody(parties, docText, true);
  const request = docBody(parties, docText, false);
  const revise = reviseBody(parties, instructionText, paragraphText);
  return [
    { label: 'document answer with withOutgoingHidden', field: outgoing.answer, ...outgoing },
    { label: 'document answer with withRequestHidden', field: request.answer, ...request },
    { label: 'revise instruction', field: revise.instruction, ...revise },
    { label: 'revise paragraph', field: revise.paragraph, ...revise },
  ];
};

const restoreCheck = (path: ReturnType<typeof allPaths>[number], label: string): void => {
  expect(K.findUnmasked(path.json, path.map), `${label} guard`).toEqual([]);
  expect(K.unmaskDeep(path.parsed, path.map), `${label} restore`)
    .toEqual(JSON.parse(JSON.stringify(path.request)));
};

const boundedPattern = (pattern: RegExp): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${pattern.source})(?![\\p{L}\\p{M}])`, pattern.flags);

const expectHidden = (parties: TestParty[], docText: string, pattern: RegExp,
  instructionText: string = docText, paragraphText: string = docText): void => {
  const bounded = boundedPattern(pattern);
  for (const path of allPaths(parties, docText, instructionText, paragraphText)) {
    expect(path.field, `${path.label}: ${docText}`).not.toMatch(bounded);
    expect(path.field, `${path.label}: ${docText}`).toMatch(/\[\[PARTY_\d+\]\]/u);
    expect(path.json, `${path.label} JSON: ${docText}`).not.toMatch(bounded);
    restoreCheck(path, `${path.label}: ${docText}`);
  }
};

const expectClear = (parties: TestParty[], docText: string, instructionText: string = docText,
  paragraphText: string = docText): void => {
  for (const path of allPaths(parties, docText, instructionText, paragraphText)) {
    const expected = path.label === 'revise instruction' ? instructionText
      : path.label === 'revise paragraph' ? paragraphText : docText;
    expect(path.field, path.label).toBe(expected);
    restoreCheck(path, `${path.label}: ${docText}`);
  }
};

const expectPathsCheck = (parties: TestParty[], text: string, pattern: RegExp, kept: string): void => {
  for (const path of allPaths(parties, text)) {
    expect(path.field, path.label).toMatch(pattern);
    expect(path.field, path.label).toContain(kept);
    restoreCheck(path, path.label);
  }
};

describe('p98-w4 HIGH 1: a place-word part of a titled name stays a hidden name', () => {
  it.each([
    ['Judge Agra Quillon Family Court heard it.',
      'Agra signed. AGRA signed. AgRa appeared. Did Agra sign? Agra ने हस्ताक्षर किए।', /Agra/iu],
    ['Judge Delhi Quillon Family Court heard it.', 'Delhi signed. DELHI signed. Did Delhi sign?', /Delhi/iu],
    ['Judge Kolkata Quillon Family Court heard it.', 'Kolkata signed. KOLKATA signed.', /Kolkata/iu],
    ['Judge Kota Quillon Family Court heard it.', 'Kota signed. KOTA signed.', /Kota/iu],
    ['Judge Orvek Puri Family Court heard it.', 'Puri signed. PURI signed.', /Puri/iu],
  ])('hides the place-word name in "%s" and its repeats on every path', (instruction, repeat, pattern) => {
    expectHidden([ZORVAN], `${instruction} ${repeat}`, pattern, instruction, repeat);
  });

  it('keeps a place that belongs to the forum phrase readable', () => {
    for (const text of ['Judge Family Court Agra heard it.', 'Principal Judge Family Court Agra heard the matter.']) {
      expectClear([ZORVAN], text);
    }
  });

  it('hides the place-word name both times while keeping the forum phrase', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const agra = 'Judge Agra Quillon Family Court heard it. Judge Family Court Agra heard the appeal.';
    expectPathsCheck([ZORVAN], agra,
      /^Judge \[\[PARTY_\d+\]\] Family Court heard it\. Judge Family Court \[\[PARTY_\d+\]\] heard the appeal\.$/u,
      'Family Court');
    const delhi = 'Judge Delhi Quillon Family Court heard it. New Delhi is a place.';
    expectPathsCheck([ZORVAN], delhi,
      /^Judge \[\[PARTY_\d+\]\] Family Court heard it\. New \[\[PARTY_\d+\]\] is a place\.$/u,
      'Family Court');
  });
});

describe('p98-w4 HIGH 2: a whole titled name with a place word stays one hidden name', () => {
  const INSTRUCTION = 'Judge Agra West Family Court heard it.';
  const PARAGRAPH = 'West signed; Agra then filed.';
  const TEXT = `${INSTRUCTION} ${PARAGRAPH}`;

  it('hides the whole name Agra West and both repeats on every path', () => {
    expectHidden([ZORVAN], TEXT, /Agra|West/iu, INSTRUCTION, PARAGRAPH);
  });

  it('treats the whole name as one token in the document answer on both outgoing paths', () => {
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], TEXT, outgoing);
      expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\. \[\[PARTY_\d+\]\] signed; \[\[PARTY_\d+\]\] then filed\.$/u);
      expect(sent.json).not.toMatch(/Agra|West/u);
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
  });

  it('hides the name in the revise instruction and the repeats in the paragraph with exact unmask', () => {
    const sent = reviseBody([ZORVAN], INSTRUCTION, PARAGRAPH);
    expect(sent.instruction).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\.$/u);
    expect(sent.paragraph).toMatch(/^\[\[PARTY_\d+\]\] signed; \[\[PARTY_\d+\]\] then filed\.$/u);
    expect(sent.json).not.toMatch(/Agra|West/u);
    expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
    expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
  });
});

describe('p98-w4 MEDIUM 3: the masker and the guard share one context decision', () => {
  it('masks Sales and SALES signed? with no question exception for a forum word', () => {
    const instruction = 'Judge Kelvar Sales Family Court heard it.';
    const repeat = 'Sales signed? SALES signed?';
    expectHidden([ZORVAN], `${instruction} ${repeat}`, /Sales/iu, instruction, repeat);
  });

  it('masks WEST signed? with no question exception for an ALL CAPS token', () => {
    const instruction = 'Judge West Family Court heard it.';
    const repeat = 'WEST signed?';
    expectHidden([ZORVAN], `${instruction} ${repeat}`, /West/iu, instruction, repeat);
  });

  it('hides "Will the court agree?" as on main and masks "WILL THE COURT AGREE?"', () => {
    // round 4 ruling: back to main
    expectHidden([party('Will')], 'Will the court agree?', /Will/iu);
    const text = 'Judge Will West Family Court heard it. WILL THE COURT AGREE?';
    expectHidden([ZORVAN], text, /WILL/u);
  });
});

describe('p98-w4 MEDIUM 4: exact public phrases hide the registered name too', () => {
  it('hides Senior Orvek and Senior counsel, Senior Advocate and The Judge Senior Counsel', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const instruction = 'Judge Senior Orvek appeared.';
    const paragraph = 'Senior counsel appeared. Senior Advocate appeared. The Judge Senior Counsel appeared.';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], text, outgoing);
      expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] appeared\. \[\[PARTY_\d+\]\] appeared\. \[\[PARTY_\d+\]\] Advocate appeared\. The Judge \[\[PARTY_\d+\]\] appeared\.$/u);
      expect(sent.json).not.toMatch(/Orvek/u);
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
    const rev = reviseBody([ZORVAN], instruction, paragraph);
    expect(rev.instruction).toMatch(/^Judge \[\[PARTY_\d+\]\] appeared\.$/u);
    expect(rev.paragraph).toMatch(/^\[\[PARTY_\d+\]\] appeared\. \[\[PARTY_\d+\]\] Advocate appeared\. The Judge \[\[PARTY_\d+\]\] appeared\.$/u);
    expect(rev.json).not.toMatch(/Orvek/u);
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(K.unmaskDeep(rev.parsed, rev.map)).toEqual(JSON.parse(JSON.stringify(rev.request)));
  });

  it('hides Dr Daniel Board and Board resolution and Board of Directors', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const instruction = 'Dr Daniel Board signed.';
    const paragraph = 'Board resolution passed. Board of Directors met.';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], text, outgoing);
      expect(sent.answer).toMatch(/^Dr \[\[PARTY_\d+\]\] signed\. \[\[PARTY_\d+\]\] resolution passed\. \[\[PARTY_\d+\]\] of Directors met\.$/u);
      expect(sent.json).not.toMatch(/Daniel/u);
      expect(sent.json).not.toContain('Board');
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
    const rev = reviseBody([ZORVAN], instruction, paragraph);
    expect(rev.instruction).toMatch(/^Dr \[\[PARTY_\d+\]\] signed\.$/u);
    expect(rev.paragraph).toMatch(/^\[\[PARTY_\d+\]\] resolution passed\. \[\[PARTY_\d+\]\] of Directors met\.$/u);
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(K.unmaskDeep(rev.parsed, rev.map)).toEqual(JSON.parse(JSON.stringify(rev.request)));
  });

  it('hides Sales in Sales were and Sales tax as a name', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const instruction = 'Judge Kelvar Sales Tribunal heard it.';
    const paragraph = 'Sales were up. Sales tax paid. Sales signed? SALES signed?';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], text, outgoing);
      expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\. \[\[PARTY_\d+\]\] were up\. \[\[PARTY_\d+\]\] tax paid\. \[\[PARTY_\d+\]\] signed\? \[\[PARTY_\d+\]\] signed\?$/u);
      expect(sent.json).not.toMatch(/Kelvar/u);
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
    const rev = reviseBody([ZORVAN], instruction, paragraph);
    expect(rev.instruction).toMatch(/^Judge \[\[PARTY_\d+\]\] Tribunal heard it\.$/u);
    expect(rev.paragraph).toMatch(/^\[\[PARTY_\d+\]\] were up\. \[\[PARTY_\d+\]\] tax paid\. \[\[PARTY_\d+\]\] signed\? \[\[PARTY_\d+\]\] signed\?$/u);
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(K.unmaskDeep(rev.parsed, rev.map)).toEqual(JSON.parse(JSON.stringify(rev.request)));
  });

  it('hides NAGAR NIGAM and Nagar Nigam for a party named Nagar', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const parties = [party('Nagar')];
    const instruction = 'Nagar signed.';
    const paragraph = 'NAGAR NIGAM met. Nagar Nigam met.';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody(parties, text, outgoing);
      expect(sent.answer).toBe('[[PARTY_1]] signed. [[PARTY_2]] met. [[PARTY_3]] met.');
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(JSON.stringify(K.unmaskDeep(sent.parsed, sent.map)).toLowerCase())
        .toBe(JSON.stringify(sent.request).toLowerCase());
    }
    const rev = reviseBody(parties, instruction, paragraph);
    expect(rev.instruction).toBe('[[PARTY_1]] signed.');
    expect(rev.paragraph).toBe('[[PARTY_2]] met. [[PARTY_3]] met.');
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(JSON.stringify(K.unmaskDeep(rev.parsed, rev.map)).toLowerCase())
      .toBe(JSON.stringify(rev.request).toLowerCase());
  });

  it('hides Rural Development Department and Rural elsewhere', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const instruction = 'Judge Kelvar Rural Family Court heard it.';
    const paragraph = 'Rural Development Department met. Rural signed.';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], text, outgoing);
      expect(sent.answer).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\. \[\[PARTY_\d+\]\] Development Department met\. \[\[PARTY_\d+\]\] signed\.$/u);
      expect(sent.json).not.toMatch(/Kelvar/u);
      expect(sent.json).not.toContain('Rural');
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
    const rev = reviseBody([ZORVAN], instruction, paragraph);
    expect(rev.instruction).toMatch(/^Judge \[\[PARTY_\d+\]\] Family Court heard it\.$/u);
    expect(rev.paragraph).toMatch(/^\[\[PARTY_\d+\]\] Development Department met\. \[\[PARTY_\d+\]\] signed\.$/u);
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(K.unmaskDeep(rev.parsed, rev.map)).toEqual(JSON.parse(JSON.stringify(rev.request)));
  });

  // round 3 ruling: ALL CAPS WILL/MAY is the registered name and stays hidden, never a modal exemption.
  // round 4 ruling: back to main - the map restores the registered spelling ("Will"/"May"), as main does.
  it('round 3 ruling: hides ALL CAPS WILL before a base verb for a registered Will', () => {
    const text = 'THE PARTIES WILL APPEAR.';
    for (const path of allPaths([party('Will')], text)) {
      expect(path.field, path.label).not.toMatch(/WILL/u);
      expect(path.field, path.label).toMatch(/\[\[PARTY_\d+\]\]/u);
      expect(K.findUnmasked(path.json, path.map)).toEqual([]);
      expect(JSON.stringify(K.unmaskDeep(path.parsed, path.map)))
        .toBe(JSON.stringify(path.request).replace(/WILL APPEAR/gu, 'Will APPEAR'));
    }
  });

  // round 3 ruling: ALL CAPS MAY is the registered name and stays hidden, never a modal exemption.
  // round 4 ruling: back to main - the map restores the registered spelling ("May"), as main does.
  it('round 3 ruling: hides ALL CAPS MAY before a base verb for a registered May', () => {
    const text = 'THE PARTIES MAY COMPLY.';
    for (const path of allPaths([party('May')], text)) {
      expect(path.field, path.label).not.toMatch(/MAY/u);
      expect(path.field, path.label).toMatch(/\[\[PARTY_\d+\]\]/u);
      expect(K.findUnmasked(path.json, path.map)).toEqual([]);
      expect(JSON.stringify(K.unmaskDeep(path.parsed, path.map)))
        .toBe(JSON.stringify(path.request).replace(/MAY COMPLY/gu, 'May COMPLY'));
    }
  });
});

describe('p98-w4 MEDIUM 5: said and that hide Board', () => {
  it('hides Board after said and That for an unrelated register', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const instruction = 'Dr Daniel Board signed.';
    const paragraph = 'Daniel said Board was wrong. That Board signed again.';
    const text = `${instruction} ${paragraph}`;
    for (const outgoing of [false, true]) {
      const sent = docBody([ZORVAN], text, outgoing);
      expect(sent.answer).toBe('Dr [[PARTY_2]] signed. [[PARTY_3]] said [[PARTY_4]] was wrong. That [[PARTY_4]] signed again.');
      expect(sent.json).not.toMatch(/Daniel/u);
      expect(K.findUnmasked(sent.json, sent.map)).toEqual([]);
      expect(K.unmaskDeep(sent.parsed, sent.map)).toEqual(JSON.parse(JSON.stringify(sent.request)));
    }
    const rev = reviseBody([ZORVAN], instruction, paragraph);
    expect(rev.instruction).toBe('Dr [[PARTY_2]] signed.');
    expect(rev.paragraph).toBe('[[PARTY_3]] said [[PARTY_4]] was wrong. That [[PARTY_4]] signed again.');
    expect(rev.json).not.toMatch(/Daniel/u);
    expect(K.findUnmasked(rev.json, rev.map)).toEqual([]);
    expect(K.unmaskDeep(rev.parsed, rev.map)).toEqual(JSON.parse(JSON.stringify(rev.request)));
  });
});
