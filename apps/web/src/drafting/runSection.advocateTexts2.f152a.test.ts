// F152A: every own text a section request carries can carry a sum too — the relief the advocate typed, the stay they
// asked for, and the answer they gave to a question — and the check reads those texts through the request's own view,
// so a chronology entry the request leaves out (a proposed one) excuses nothing. Everything here is the app's own core
// and its own outgoing builder: the request bytes are the bytes the relay receives.
import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest, ModelResponse } from '@arzi/core/api';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { advocateTextsOf, runSection } from './runSection';
import { buildDocRequest } from '../app/useDrafting';
import { definitionFor } from '@arzi/core/buildDocument';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties,
  maskDeep: K.maskDeep,
  unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding,
  groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers,
  stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: 'resident of Lucknow' });

const matter = (over: Partial<M.MatterBodyV1> = {}): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview',
  impugnedOrder: null, bareFacts: 'Zorvan Quillfeather was asked to vacate.', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('pa', 1, 'Zorvan Quillfeather', 'petitioner'), party('pb', 2, 'Mirel Tandakar', 'respondent')],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  facts: [{ id: 'f1', text: 'The petitioner paid a fee of Rs 1,20,000.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: AT }],
  ...over,
});

const usage = { model: 'drafting-model', promptVersion: 'p7', inputTokens: 100, outputTokens: 50, costMicroUsd: 9 };

const run = async (o: { text: string; m?: M.MatterBodyV1; instruction?: string | null; docType?: string }) => {
  const sent: string[] = [];
  let n = 0;
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json);
    const req = JSON.parse(body.json) as ModelRequest;
    return { ok: true as const, data: { task: req.task, requestId: req.requestId,
      output: { paragraphs: [{ id: 'new-1', text: o.text, factIds: ['f1'] }], questions: [] }, truncated: false,
      usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
  });
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT,
    newId: () => `id-${++n}` };
  const base = { matterId: MATTER_ID, matter: o.m ?? matter(), sectionId: 'facts' as const,
    instruction: o.instruction ?? null, template: DEFAULT_TEMPLATE, passageText: () => null };
  // A document-type draft goes out through the request builder the drafting screen uses; pass its body in as the
  // preview does, so the wire bytes and the grounding check are the real ones.
  let body: OutgoingBody<'model'> | undefined;
  let request: ModelRequest | undefined;
  if (o.docType !== undefined) {
    const m = o.m ?? matter();
    request = buildDocRequest({ matter: m, matterId: MATTER_ID, docType: o.docType as never,
      sectionId: 'facts', instruction: null, requestId: `id-${++n}`, passageText: () => null }) as unknown as ModelRequest;
    const built = buildOutgoing('model', request,
      realCore.buildMaskMapFromParties(m.parties));
    if (!built.ok) throw new Error(built.code);
    body = built.body;
  }
  const input = { ...base, ...(o.docType === undefined ? {} : { docType: o.docType as never }),
    ...(body === undefined ? {} : { body }), ...(request === undefined ? {} : { request }) };
  const result = await runSection(input, deps);
  if (!result.ok) throw new Error(result.code);
  return { result, sent };
};

const kept = (m: M.MatterBodyV1): string[] => (m.sections.facts?.revisions.at(-1)?.paragraphs ?? []).map((p) => p.text);
const asked = (m: M.MatterBodyV1): number => m.questions.filter((q) => q.origin === 'grounding').length;

describe('runSection: the relief and the stay the advocate typed carry a sum', () => {
  it('keeps a sum stated only in the relief sought', async () => {
    const { result } = await run({ text: 'The petitioner seeks a refund of Rs 7,70,000.',
      m: matter({ reliefSought: 'Refund of Rs 7,70,000 with interest.' }) });
    expect(asked(result.matter)).toBe(0);
    expect(kept(result.matter)).toEqual(['The petitioner seeks a refund of Rs 7,70,000.']);
  });

  it('still asks about a sum the relief does not carry', async () => {
    const { result } = await run({ text: 'The petitioner seeks a refund of Rs 9,70,000.',
      m: matter({ reliefSought: 'Refund of Rs 7,70,000 with interest.' }) });
    expect(kept(result.matter)).toEqual([]);
    expect(asked(result.matter)).toBe(1);
  });

  it('keeps a sum stated only in the interim relief asked for', async () => {
    const { result } = await run({ text: 'The petitioner seeks a stay of the demand of Rs 8,80,000.',
      m: matter({ stay: { sought: true, interimRelief: 'Stay of the demand of Rs 8,80,000 until the decision.' } }) });
    expect(asked(result.matter)).toBe(0);
    expect(kept(result.matter)).toHaveLength(1);
  });

  it('keeps a sum stated only in an answer the advocate gave', async () => {
    const answered: M.Question = { id: 'q1', origin: 'model', sectionId: 'facts',
      text: 'What costs were paid?', factKey: null, status: 'answered', answer: 'The costs were Rs 3,30,000.',
      createdAt: AT, answeredAt: AT };
    const { result } = await run({ text: 'The costs were Rs 3,30,000.', m: matter({ questions: [answered] }) });
    expect(asked(result.matter)).toBe(0);
    expect(kept(result.matter)).toEqual(['The costs were Rs 3,30,000.']);
  });
});

describe('runSection: only the chronology the request carries counts', () => {
  const entry = (status: M.ChronologyEntry['status']): M.ChronologyEntry => ({ id: 'c1', date: null,
    dateText: '4 April 2031', event: 'The petitioner deposited Rs 2,50,000 with the registry.', factIds: [],
    annexureId: null, quote: null, status });

  it('keeps a sum stated in a confirmed entry, which the request carries', async () => {
    const { result, sent } = await run({ text: 'The petitioner deposited Rs 2,50,000 with the registry.',
      m: matter({ chronology: [entry('confirmed')] }) });
    expect(sent[0] ?? '').toContain('Rs 2,50,000');
    expect(asked(result.matter)).toBe(0);
  });

  it('asks about the same sum when the entry is only proposed, which the request leaves out', async () => {
    const { result, sent } = await run({ text: 'The petitioner deposited Rs 2,50,000 with the registry.',
      m: matter({ chronology: [entry('proposed')] }) });
    // The request carries no proposed entry, so the check must not stand on one either.
    expect(sent[0] ?? '').not.toContain('Rs 2,50,000');
    expect(asked(result.matter)).toBe(1);
  });
});

describe('runSection: a figure typed in a document-type answer (Sol #7)', () => {
  it('keeps a paragraph using the amount the advocate supplied in a document answer', async () => {
    const { result, sent } = await run({
      text: 'The applicant seeks a stay of the demand of Rs 8,80,000.',
      m: matter({ docTypeId: 'second_appeal',
        docAnswers: { questions_of_law: 'Whether the demand of Rs 8,80,000 is payable.' } }),
      docType: 'second_appeal',
    });
    expect(sent[0] ?? '').toContain('Rs 8,80,000');
    expect(asked(result.matter)).toBe(0);
    expect(kept(result.matter)).toEqual(['The applicant seeks a stay of the demand of Rs 8,80,000.']);
  });

  it('still asks about an amount that neither the facts nor any answer carry', async () => {
    const { result } = await run({
      text: 'The applicant seeks a stay of the demand of Rs 9,90,000.',
      m: matter({ docTypeId: 'second_appeal',
        docAnswers: { questions_of_law: 'Whether the demand of Rs 8,80,000 is payable.' } }),
      docType: 'second_appeal',
    });
    expect(kept(result.matter)).toEqual([]);
    expect(asked(result.matter)).toBe(1);
  });
});

describe('runSection: the texts the check reads are the texts the request carries', () => {
  it('reads the request builder view of the matter and nothing it leaves out', () => {
    const m = matter({ reliefSought: 'Refund of Rs 7,70,000.', stay: { sought: true, interimRelief: 'Stay.' },
      chronology: [{ id: 'c1', date: null, dateText: '4 April 2031', event: 'An event.', factIds: [],
        annexureId: null, quote: null, status: 'proposed' }] });
    const texts = advocateTextsOf(m, 'Set out the fee.');
    expect(texts).toContain('Refund of Rs 7,70,000.');
    expect(texts).toContain('Stay.');
    expect(texts).toContain('Set out the fee.');
    expect(texts).not.toContain('An event.');
    // One list, the confirmed one, and the same fields the request carries.
    expect(texts).toEqual([...new Set(texts)]);
  });

  it('leaves out an impleadment provision that holds only the blank rule token', () => {
    const definition = definitionFor('other_party_application')!;
    const texts = advocateTextsOf(matter({ docTypeId: 'other_party_application' }), null, definition);
    expect(texts.join('\n')).not.toContain('Rule __');
    expect(texts.some((text) => text.includes('Filed under'))).toBe(false);
  });
});
