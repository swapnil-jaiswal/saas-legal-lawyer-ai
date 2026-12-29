import { describe, expect, it, vi } from 'vitest';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { extractQuotations } from '@arzi/core/quotation';
import { citeOccurrences, contextText, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation } from '@arzi/core/citations';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ExtractRequest, ModelRequest, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading';
import type { ReadDocument } from '@arzi/core/reading/contract';
import type { ReadingTransport } from '../contractReading';
import type { BuildOutgoing, CallResult, ChecksCore, DraftingCore, DraftingDeps, IkClient, JudgmentCache, ModelClient, OutgoingBody } from '../contract';
import { buildOutgoing } from './outgoing';
import { runSection } from './runSection';
import { runExtract } from './runExtract';
import { runChecks } from '../authorities/runChecks';
import { runReading } from '../reading/readingClient';

const AT = '2026-12-21T10:00:00.000Z';
const NAME = 'Zorvan Quillfeather';
const usage = { model: 'm', promptVersion: 'p', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
const party = { id: 'd1', role: 'deponent' as const, order: 1, name: 'Ram Prasad', aliases: [], description: '',
  signingAs: 'guardian' as const, signingFor: NAME };
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [party],
  facts: [{ id: 'f1', text: `The minor ${NAME} lives with the deponent.`, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...over,
});
const realCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep, findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput, parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction, validateCiteMarkers: C.validateCiteMarkers,
  stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision, catalogue: S.SECTION_CATALOGUE,
};

describe('Signing name follows the party name', () => {
  it('draft and revise', async () => {
    for (const instruction of [null, 'Make it shorter.']) {
      const sent: string[] = [];
      const call = vi.fn(async (body: OutgoingBody<'model'>) => {
        sent.push(body.json);
        const req = JSON.parse(body.json) as ModelRequest;
        return { ok: true as const, data: { task: req.task, requestId: req.requestId, truncated: false,
          output: { paragraphs: [{ id: 'p1', text: 'The minor [[PARTY_2]] lives with the deponent.', factIds: ['f1'] }], questions: [] },
          usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>;
      });
      const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore as unknown as DraftingCore,
        now: () => AT, newId: () => 'id-1' };
      const m = matter();
      const r = await runSection({ matterId: 'd1', matter: m, sectionId: 'grounds', instruction, passageText: () => null,
        template: (await import('@arzi/core/template')).DEFAULT_TEMPLATE }, deps);
      if (!r.ok) throw new Error(r.message);
      expect(sent.join('')).not.toContain(NAME);
      expect(sent.join('')).toContain('[[PARTY_2]]');
      expect(JSON.stringify(r.matter.sections.grounds?.revisions.at(-1)?.paragraphs)).toContain(NAME);
    }
  });

  it('facts', async () => {
    const sent: string[] = [];
    const makeCore = () => ({ ...realCore,
      parseExtractOutput: (raw: unknown) => raw as never,
      groundExtraction: (out: { facts: { text: string; quote: string }[]; chronology: never[]; questions: never[] }) => ({
        facts: out.facts.map((f, i) => ({ id: `f-${i}`, text: f.text, source: 'impugned_order' as const, status: 'proposed' as const,
          quote: f.quote, createdAt: AT })), chronology: [], questions: [],
      }),
    });
    const build: BuildOutgoing = (op, req, map) => {
      const json = JSON.stringify(K.maskDeep(req, map));
      if (K.findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
      return { ok: true, body: { op, json } as never };
    };
    const call = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as ExtractRequest;
      return { ok: true as const, data: { task: req.task, requestId: req.requestId, truncated: false,
        output: { facts: [{ text: 'The minor [[PARTY_2]] lives there.', quote: 'The minor [[PARTY_2]] lives there' }], chronology: [], questions: [] },
        usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const m = matter({ impugnedOrder: { text: `ORDER: the minor ${NAME} lives there.`, date: '2026-01-05', authority: 'Tehsildar', reference: 'R-1' } });
    const deps: DraftingDeps = { client: { call }, build, core: makeCore() as unknown as DraftingCore, now: () => AT, newId: () => 'id-1' };
    const r = await runExtract({ matterId: 'd1', matter: m }, deps);
    if (!r.ok) throw new Error(r.message);
    expect(sent.join('')).not.toContain(NAME);
    expect(sent.join('')).toContain('[[PARTY_2]]');
    expect(JSON.stringify(r.matter.facts)).toContain(NAME);
  });

  it('reading', async () => {
    const map = K.buildMaskMapFromParties([party]);
    const doc: ReadDocument = { name: 'j.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: `The minor ${NAME} lives at the address in the year 2020.` },
    ] };
    const sent: ReadingRequest[] = [];
    const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b);
      return { ok: true as const, body: { task: b.task, requestId: b.requestId, truncated: false,
        output: { points: [{ heading: 'facts', text: 'The minor [[PARTY_2]] lives there.', page: 1, quote: `${NAME} lives at the address` }] },
        summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } } as ReadingResponse };
    }) };
    const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: [], newRequestId: () => 'r1', task: 'summary' },
      { transport: t, approve: async () => true });
    expect(JSON.stringify(sent)).not.toContain(NAME);
    expect(JSON.stringify(sent)).toContain('[[PARTY_2]]');
    expect(JSON.stringify(out)).toContain(NAME);
  });

  it('checks', async () => {
    const claim = `The minor ${NAME} lives {{cite:a1#p1}}.`;
    const passage = `The minor ${NAME} lives at the address.`;
    const docText = `Intro.\n\nThe minor ${NAME} lives at the address.\n\nEnd.`;
    const start = docText.indexOf(passage);
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contextText(passage))))]
      .map((b) => b.toString(16).padStart(2, '0')).join('');
    const m = matter({ sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: claim, factIds: [], basis: null }] }] } },
    authorities: [{ authority: { id: 'a1', ikDocId: '123', title: 'T', citation: '(2020) 1 ABC 1', court: 'HC', date: '2020-02-02', fetchedAt: AT },
      source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'p1', start, end: start + passage.length, sha256: sha }] }] });
    const sent: string[] = [];
    const core: ChecksCore = { citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations, parseSupportOutput,
      maskDeep: K.maskDeep, buildMaskMapFromParties: K.buildMaskMapFromParties, findUnmasked: K.findUnmasked };
    const build: BuildOutgoing = (op, req, map) => {
      const json = JSON.stringify(K.maskDeep(req, map));
      if (K.findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
      return { ok: true, body: { op, json } as never };
    };
    const modelCall = vi.fn(async (body: OutgoingBody<'model'>) => {
      sent.push(body.json);
      const req = JSON.parse(body.json) as SupportCheckRequest;
      return { ok: true as const, data: { task: 'support_check', requestId: req.requestId, truncated: false,
        output: { verdict: 'supports', reason: '[[PARTY_2]] supports it.' }, usage, drafts: { used: 1, limit: 10, remaining: 9 } } };
    });
    const base = { attribution: { text: 'Source: test', url: 'https://example.test' }, costMicroUsd: 0,
      permissions: { allowModelTransfer: true, allowSessionCache: true } };
    const meta = { docId: '123', title: 'T', court: 'HC', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
    const ik = { search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true, meta } })),
      doc: vi.fn(async () => ({ ok: true as const, data: { ...base, found: true, meta, text: docText } })) } as unknown as IkClient;
    const store = new Map<string, { meta: unknown; text: string }>();
    const cache: JudgmentCache = { get: (k) => store.get(k), set: (k, v) => void store.set(k, v), clear: () => store.clear() };
    const deps = { ik, cache, model: { call: modelCall } as unknown as ModelClient, build, core, now: () => AT };
    const rows = await runChecks({ matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', matter: m, support: true, tickets: {} } as never, deps as never);
    expect(sent.join('')).not.toContain(NAME);
    expect(sent.join('')).toContain('[[PARTY_2]]');
    expect(JSON.stringify(rows)).toContain(NAME);
  });
});
