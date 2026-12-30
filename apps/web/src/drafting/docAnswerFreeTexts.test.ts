// Every free-text answer of every document type is scanned and hidden before it can reach the relay: the typed
// answers and the interview answer standing in for a question that reuses a version 1 interview topic (interviewKey,
// such as the injunction's Urgency). Invented names and phones only; legal phrases, dates and amounts stay clear.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { definitionFor } from '@arzi/core/buildDocument';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';
import { useDrafting } from '../app/useDrafting';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { outgoingNamesNotInRegister, withOutgoingHidden } from './docAnswerNames';
import { docAnswerFreeTexts } from '@arzi/core/docAnswers';

const REGISTERED = 'Zorvan Quillfeather';
const PARTIES = [{ id: 'pa', role: 'petitioner' as const, order: 1, name: REGISTERED, aliases: [],
  description: '' }];
const INVENTED_NAME = 'Ramesh Kumar Verma';
const PHONE = ['98765', '43210'].join('');
const ANSWER = `Contact ${INVENTED_NAME} on ${PHONE} about the application.`;
const AT = '2026-12-21T10:00:00.000Z';
const matterOf = (answers: Record<string, string | boolean>, interview: { key: string; answer: string }[] = []): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: PARTIES, facts: [], chronology: [], annexures: [],
  interview: interview.map((entry) => ({ ...entry, notApplicable: false, answeredAt: AT })) as MatterBodyV1['interview'], sections: {},
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docAnswers: answers,
});

const mapOf = (definition: DocTypeDefinition, answers: Record<string, string | boolean>,
  interview: { key: string; answer: string }[]): ReturnType<typeof withOutgoingHidden> =>
  withOutgoingHidden(buildMaskMapFromParties(PARTIES), definition, matterOf(answers, interview));

const INJUNCTION = 'injunction_application';

const maskedBy = (definition: DocTypeDefinition, answers: Record<string, string | boolean>,
  interview: { key: string; answer: string }[]): { masked: string; map: ReturnType<typeof withOutgoingHidden> } => {
  const map = mapOf(definition, answers, interview);
  return { masked: (maskDeep({ text: ANSWER }, map) as { text: string }).text, map };
};

describe('the court answer of an injunction application', () => {
  it('stays among the free texts scanned, names in it included', () => {
    const definition = definitionFor(INJUNCTION);
    expect(definition).not.toBeNull();
    if (definition === null) return;
    const answers = { court: 'In the Court of Shri Ram Kumar, District Judge', subject_matter: 'Plot 5',
      ex_parte_ad_interim: true };
    expect(docAnswerFreeTexts(definition, answers))
      .toEqual(['In the Court of Shri Ram Kumar, District Judge', 'Plot 5']);
  });
});

describe('the notice address and provision answers', () => {
  it('are not scanned for party names, not offered for the register and not masked', () => {
    const definition = definitionFor('notice_tpa_106');
    if (definition === null) throw new Error('missing notice definition');
    const address = '12 Invented Lane, Example Town';
    const provision = 'Section 106 of the Invented Property Act, 1882';
    const answers = { filed_under: provision, notice_address: address };
    expect(docAnswerFreeTexts(definition, answers)).toEqual([]);
    expect(outgoingNamesNotInRegister(definition, matterOf(answers), [])).toEqual([]);
    const map = mapOf(definition, answers, []);
    expect((maskDeep({ text: provision }, map) as { text: string }).text).toBe(provision);
    expect((maskDeep({ text: address }, map) as { text: string }).text).toBe(address);
  });
});

describe('every free-text answer field of every document type is masked', () => {
  for (const definition of ALL_DEFINITIONS) {
    it(`${definition.id}: hides the invented name and phone, and restores them`, () => {
      const answers: Record<string, string | boolean> = {};
      const interview: { key: string; answer: string }[] = [];
      for (const question of definition.questions) {
        if ((question.kind ?? 'text') !== 'text') continue;
        if (question.notAName === true) continue;
        if (question.interviewKey !== null) interview.push({ key: question.interviewKey, answer: ANSWER });
        else answers[question.key] = ANSWER;
      }
      if (Object.keys(answers).length === 0 && interview.length === 0) return;
      const { masked, map } = maskedBy(definition, answers, interview);
      expect(masked, definition.id).not.toContain(INVENTED_NAME);
      expect(masked, definition.id).not.toContain(PHONE);
      expect(masked, definition.id).toMatch(/\[\[PARTY_\d+\]\]/);
      expect((unmaskDeep({ text: masked }, map) as { text: string }).text, definition.id).toBe(ANSWER);
    });
  }
});

describe('an interview answer no question of the type asks for', () => {
  it('is hidden all the same, since the request carries the whole interview', () => {
    // An older draft kept its Filed under answer in the interview; the question now has no interview topic.
    for (const id of ['stay', 'petition', INJUNCTION, 'misc_application']) {
      const definition = definitionFor(id);
      if (definition === null) throw new Error(id);
      const { masked, map } = maskedBy(definition, {}, [{ key: 'filed_under', answer: ANSWER }]);
      expect(masked, id).not.toContain(INVENTED_NAME);
      expect(masked, id).not.toContain(PHONE);
      expect((unmaskDeep({ text: masked }, map) as { text: string }).text, id).toBe(ANSWER);
    }
  });
});

describe("the injunction application's Urgency answer", () => {
  it('is hidden through the interview answer that stands in for the urgency question', () => {
    const definition = definitionFor(INJUNCTION);
    expect(definition).not.toBeNull();
    if (definition === null) return;
    const urgency = definition.questions.find((question) => question.key === 'urgency');
    expect(urgency?.interviewKey).toBe('urgency');
    expect(urgency?.kind ?? 'text').toBe('text');
    const answers = { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
      suit_number: 'Original Suit No. 17 of 2031', ex_parte_ad_interim: true };
    const { masked, map } = maskedBy(definition, answers, [{ key: 'urgency', answer: ANSWER }]);
    expect(masked).not.toContain(INVENTED_NAME);
    expect(masked).not.toContain(PHONE);
    expect(masked).not.toContain('Ramesh');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect((unmaskDeep({ text: masked }, map) as { text: string }).text).toBe(ANSWER);
    // The court name stays in clear, and a yes/no answer holds no free text to scan.
    const courtClear = (maskDeep({ text: answers.court }, map) as { text: string }).text;
    expect(courtClear).toBe(answers.court);
  });

  it('travels through the real drafting hook masked and comes back unmasked in the saved section', async () => {
    const AT = '2026-12-21T10:00:00.000Z';
    const realCore: DraftingCore = {
      buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
      findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest,
      parseSectionOutput: G.parseSectionOutput, parseExtractOutput: G.parseExtractOutput,
      enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
      validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted,
      appendRevision: S.appendRevision, catalogue: S.SECTION_CATALOGUE,
    };
    const m: MatterBodyV1 = {
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' },
      parties: [{ id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' }],
      facts: [{ id: 'f1', text: 'The defendant threatens to alienate the disputed plot.', source: 'advocate',
        status: 'confirmed', quote: null, createdAt: AT }],
      chronology: [], annexures: [], interview: [{ key: 'urgency', answer: ANSWER, notApplicable: false, answeredAt: AT }], sections: {},
      questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], docTypeId: INJUNCTION,
      docAnswers: { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
        suit_number: 'Original Suit No. 17 of 2031' },
    };
    const sent: string[] = [];
    let echoed = '';
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as Extract<ModelRequest, { matter: unknown }> | {
        task: ModelRequest['task']; requestId: string; matter: { interview?: { key: string; answer: string }[] } };
      const line = (req.matter.interview ?? []).find((entry) => entry.key === 'urgency')?.answer ?? '';
      echoed = line;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId,
        output: { paragraphs: [{ id: 'new-1', text: line, factIds: ['f1'] }], questions: [] },
        truncated: false, usage: { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
    });
    let n = 0;
    const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
      newId: () => `id-${++n}` };
    let saved: MatterBodyV1 | null = null;
    const view = renderHook(() => useDrafting({
      matterId: 'd1', matter: m, docType: INJUNCTION, template: DEFAULT_TEMPLATE, runSectionFn: runSection,
      runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
      currentLine: () => 'line-1', editLine: async (_line, change) => { saved = change(m); return 'here'; },
    }));
    act(() => view.result.current.generate('brief_facts' as ModelSectionId));
    expect(view.result.current.preview).not.toBeNull();
    await act(async () => { await view.result.current.confirmSend(); });
    cleanup();

    const raw = sent[0] ?? '';
    expect(raw).not.toBe('');
    expect(raw).not.toContain(INVENTED_NAME);
    expect(raw).not.toContain(PHONE);
    expect(echoed).toMatch(/\[\[PARTY_\d+\]\]/);
    const kept = saved as MatterBodyV1 | null;
    expect(kept).not.toBeNull();
    if (kept === null) return;
    const paragraph = kept.sections['brief_facts' as never]?.revisions.at(-1)?.paragraphs[0]?.text ?? '';
    expect(paragraph).toBe(ANSWER);
  });
});

