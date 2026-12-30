// F16: every advocate-typed free text the outgoing prompt body carries is scanned and hidden — every interview
// answer whatever its key, the answers typed in the Questions tab, the relief and interim relief sought, the
// chronology and annexure descriptions and the impugned order text — through the same toPromptMatter view the
// request body is built from. Invented names and phones only, assembled from parts so no literal is a real
// identifier; legal phrases, amounts and case numbers stay in clear.
import { describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { definitionFor } from '@arzi/core/buildDocument';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';
import { outgoingNamesNotInRegister, withOutgoingHidden } from './docAnswerNames';
import type { DocTypeId, SectionKey } from '@arzi/core/doctype';

const AT = '2026-12-21T10:00:00.000Z';
const REGISTERED = 'Zorvan Quillfeather';
const INVENTED_NAME = 'Ramesh Kumar Verma';
const PHONE = ['98765', '43210'].join('');
const ANSWER = `My client ${INVENTED_NAME} may be called on ${PHONE} before the hearing.`;
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: REGISTERED, aliases: [], description: '' }];
const INTERVIEW_KEYS = ['territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay',
  'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority', 'filed_under', 'appeal_late'] as const;

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput, parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision, catalogue: S.SECTION_CATALOGUE,
};

const question = (answer: string): Question => ({
  id: 'q1', origin: 'model', sectionId: null, text: 'Who was present at the meeting?', factKey: null,
  status: 'answered', answer, createdAt: AT, answeredAt: AT,
});

const matterOf = (over: Partial<MatterBodyV1>, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES,
  facts: [{ id: 'f1', text: 'The defendant threatens to alienate the disputed plot.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId, ...over,
});

const buildBodyFor = (m: MatterBodyV1, docTypeId: string) => {
  const definition = definitionFor(docTypeId as DocTypeId);
  if (definition === null) throw new Error(docTypeId);
  const isV1 = docTypeId === 'petition' || docTypeId === 'stay';
  const section = definition.sections.find((entry) => entry.source === 'model' && !entry.sworn)
    ?? definition.sections.find((entry) => entry.source === 'model');
  if (section === undefined) throw new Error(`${docTypeId} has no model section`);
  const request = isV1
    ? S.buildSectionRequest({ m, matterId: 'm1', sectionId: section.key as ModelSectionId, instruction: null,
      requestId: 'r1', passageText: () => null })
    : buildDocRequest({ matter: m, matterId: 'm1', docType: docTypeId as DocTypeId,
      sectionId: section.key as SectionKey, instruction: null, requestId: 'r1', passageText: () => null });
  const map = withOutgoingHidden(K.buildMaskMapFromParties(m.parties), definition, m);
  const body = buildOutgoing('model', request as never, map);
  return { body, map, definition };
};

describe('F16 DeepSeek repros: every interview answer and typed answer is masked in the body', () => {
  it('first_appeal: an interview urgency answer leaks no name or phone, and restores in the saved paragraph', async () => {
    const m = matterOf({
      interview: [{ key: 'urgency', answer: ANSWER, notApplicable: false, answeredAt: AT }],
    }, 'first_appeal');
    const sent: string[] = [];
    let echoed = '';
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as Extract<ModelRequest, { matter: unknown }> & {
        matter: { interview: { key: string; answer: string }[] } };
      echoed = req.matter.interview.find((entry) => entry.key === 'urgency')?.answer ?? '';
      return ({ ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: echoed, factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 } } }
      ) as unknown as CallResult<ModelResponse>;
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    const definition = definitionFor('first_appeal');
    if (definition === null) throw new Error('first_appeal');
    const section = definition.sections.find((entry) => entry.source === 'model' && !entry.sworn)!;
    const request = buildDocRequest({ matter: m, matterId: 'm1', docType: 'first_appeal',
      sectionId: section.key as SectionKey, instruction: null, requestId: 'r1', passageText: () => null });
    const map = withOutgoingHidden(K.buildMaskMapFromParties(m.parties), definition, m);
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const result = await runSection({ matterId: 'm1', matter: m, docType: 'first_appeal',
      sectionId: section.key as never, instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null,
      body: built.body, request: request as unknown as ModelRequest }, deps);
    expect(result.ok).toBe(true);
    const json = sent[0] ?? '';
    expect(json).not.toBe('');
    expect(json).not.toContain(INVENTED_NAME);
    expect(json).not.toContain(PHONE);
    expect(echoed).toMatch(/\[\[PARTY_\d+\]\]/);
    if (!result.ok) return;
    const paragraph = result.matter.sections[section.key as never]?.revisions.at(-1)?.paragraphs[0]?.text ?? '';
    expect(paragraph).toBe(ANSWER);
  });

  it('notice_tpa_106: an answered question holding a name and phone leaks neither', async () => {
    const m = matterOf({ questions: [question(`The client ${INVENTED_NAME} on ${PHONE}`)] }, 'notice_tpa_106');
    const { body } = buildBodyFor(m, 'notice_tpa_106');
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    expect(body.body.json).not.toContain(INVENTED_NAME);
    expect(body.body.json).not.toContain(PHONE);
    expect(body.body.json).toMatch(/\[\[PARTY_\d+\]\]/);
  });
});

describe('F16: every document type × every interview key × every typed question answer', () => {
  for (const definition of ALL_DEFINITIONS) {
    it(`${definition.id}: hides the name and phone in every sent free-text field`, () => {
      const docAnswers: Record<string, string | boolean> = {};
      for (const q of definition.questions) {
        if ((q.kind ?? 'text') === 'text' && q.interviewKey === null) docAnswers[q.key] = ANSWER;
      }
      const m = matterOf({
        interview: INTERVIEW_KEYS.map((key) => ({ key, answer: ANSWER, notApplicable: false, answeredAt: AT })),
        questions: [question(ANSWER)],
        docAnswers,
      }, definition.id);
      // Every field is sent by the builder; the map built from the same view hides each of them.
      const { body, map } = buildBodyFor(m, definition.id);
      expect(body.ok, definition.id).toBe(true);
      if (!body.ok) return;
      expect(body.body.json, definition.id).not.toContain(INVENTED_NAME);
      expect(body.body.json, definition.id).not.toContain(PHONE);
      // Round trip: unmasking the sent text with the same map restores the original exactly.
      const restored = K.unmaskDeep({ text: ANSWER, n: 1 }, map) as { text: string };
      expect(restored.text, definition.id).toBe(ANSWER);
    });
  }
});

describe('F16: other advocate-typed free text in the same body is masked, keep-clear rules hold', () => {
  it('hides names and phones in relief, stay, chronology, annexures and impugned order, and restores them', () => {
    const LEGAL = 'Section 138 of the Negotiable Instruments Act, 1881, Case No. 1234/2031, amount Rs. 5,00,000.';
    const m = matterOf({
      reliefSought: LEGAL,
      stay: { sought: true, interimRelief: `Stay the order against ${INVENTED_NAME} on ${PHONE}.` },
      chronology: [{ id: 'c1', dateText: '01/12/2031', event: `Notice served on ${INVENTED_NAME}.`,
        source: 'advocate', status: 'confirmed', quote: null, createdAt: AT, annexureId: null } as never],
      annexures: [{ id: 'a1', label: 'A-1', description: `Notice to ${INVENTED_NAME} at ${PHONE}.`, status: 'confirmed' } as never],
      impugnedOrder: { text: `Order passed against ${INVENTED_NAME}.`, date: '2031-12-01', authority: 'District Court',
        reference: 'O-1' },
    }, 'notice_tpa_106');
    const { body, map } = buildBodyFor(m, 'notice_tpa_106');
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    const json = body.body.json;
    expect(json).not.toContain(INVENTED_NAME);
    expect(json).not.toContain(PHONE);
    expect(json).toContain(LEGAL);
    expect(json).toContain('01/12/2031');
    const restored = K.unmaskDeep({
      relief: LEGAL, stay: m.stay.interimRelief, event: m.chronology[0]?.event ?? '',
      annexure: m.annexures[0]?.description ?? '', order: m.impugnedOrder?.text ?? '',
    }, map) as Record<string, string>;
    expect(restored.relief).toBe(LEGAL);
    expect(restored.stay).toBe(m.stay.interimRelief);
    expect(restored.event).toBe(m.chronology[0]?.event ?? '');
    expect(restored.annexure).toBe(m.annexures[0]?.description ?? '');
    expect(restored.order).toBe(m.impugnedOrder?.text ?? '');
  });
});

describe('the drafted text and the particulars a request carries', () => {
  const drafted = (key: string) => ({ [key]: { sectionId: key, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: ANSWER, factIds: ['f1'], basis: 'records' }] }] } });
  it.each([
    ['a drafted section sent as context', { sections: { ...drafted('facts'), ...drafted('grounds'), ...drafted('text') } }],
    ['the authority that made the order', { impugnedOrder: { date: null, text: 'The appeal is refused.',
      authority: `${INVENTED_NAME}, phone ${PHONE}` } }],
    ['a party description', { parties: [{ ...PARTIES[0], description: `son of ${INVENTED_NAME}, phone ${PHONE}` }] }],
  ])('%s leaves no unregistered name or phone in clear', (_name, over) => {
    let carried = 0;
    for (const definition of ALL_DEFINITIONS) {
      const m = matterOf(over as unknown as Partial<MatterBodyV1>, definition.id);
      for (const section of definition.sections.filter((one) => one.source === 'model')) {
        const request = definition.id === 'petition' || definition.id === 'stay'
          ? S.buildSectionRequest({ m, matterId: 'm1', sectionId: section.key as ModelSectionId, instruction: null,
            requestId: 'r1', passageText: () => null })
          : buildDocRequest({ matter: m, matterId: 'm1', docType: definition.id, sectionId: section.key as SectionKey,
            instruction: null, requestId: 'r1', passageText: () => null });
        if (JSON.stringify(request).includes(INVENTED_NAME)) carried += 1;
        const built = buildOutgoing('model', request as never,
          withOutgoingHidden(K.buildMaskMapFromParties(m.parties), definition, m, null, request));
        if (!built.ok) throw new Error(`${definition.id} ${section.key}: ${built.code}`);
        expect(built.body.json, `${definition.id} ${section.key}`).not.toContain(INVENTED_NAME);
        expect(built.body.json, `${definition.id} ${section.key}`).not.toContain(PHONE);
      }
    }
    expect(carried).toBeGreaterThan(0);
  });
});

describe('a cited judgment', () => {
  it('goes out with its title and passage unchanged, apart from a name of the register', () => {
    const passage = `In Bhola Nath Tiwari v. State the court relied on Kamla Devi Sharma. ${REGISTERED} appeared in person.`;
    const m = matterOf({ authorities: [{ authority: { id: 'a1', title: 'Bhola Nath Tiwari v. State',
      citation: '(2031) 4 INV 12' }, passages: [{ id: 'x1' }] }] } as unknown as Partial<MatterBodyV1>, 'petition');
    const request = S.buildSectionRequest({ m, matterId: 'm1', sectionId: 'grounds', instruction: null, requestId: 'r1',
      passageText: () => passage });
    const built = buildOutgoing('model', request as never,
      withOutgoingHidden(K.buildMaskMapFromParties(m.parties), definitionFor('petition'), m, null, request));
    if (!built.ok) throw new Error(built.code);
    const sent = JSON.parse(built.body.json) as { authorities: { title: string; passages: { text: string }[] }[] };
    expect(sent.authorities[0]?.title).toBe('Bhola Nath Tiwari v. State');
    expect(sent.authorities[0]?.passages[0]?.text).toMatch(
      /^In Bhola Nath Tiwari v\. State the court relied on Kamla Devi Sharma\. \[\[PARTY_\d+\]\] appeared in person\.$/);
  });
});

describe('the names the send preview asks about', () => {
  const definition = definitionFor('petition');
  it('leaves out a name of the facts, which is hidden without a question', () => {
    const m = matterOf({ facts: [{ id: 'f1', text: ANSWER, source: 'advocate', status: 'confirmed', quote: null,
      createdAt: AT }] }, 'petition');
    expect(outgoingNamesNotInRegister(definition, m, [REGISTERED])).toEqual([]);
    const { body } = buildBodyFor(m, 'petition');
    if (!body.ok) throw new Error(body.code);
    expect(body.body.json).not.toContain(INVENTED_NAME);
  });
  it('holds a name of a document-type answer', () => {
    const m = matterOf({ docAnswers: { interim_relief: ANSWER } }, 'interim_relief_application');
    expect(outgoingNamesNotInRegister(definitionFor('interim_relief_application'), m, [REGISTERED])).toContain(INVENTED_NAME);
  });
  it('holds a name typed in the words of a revision', () => {
    const m = matterOf({}, 'petition');
    expect(outgoingNamesNotInRegister(definition, m, [REGISTERED], ANSWER)).toContain(INVENTED_NAME);
    expect(outgoingNamesNotInRegister(null, m, [REGISTERED], ANSWER)).toContain(INVENTED_NAME);
    expect(outgoingNamesNotInRegister(definition, m, [REGISTERED], 'Make this shorter.')).toEqual([]);
  });
});
