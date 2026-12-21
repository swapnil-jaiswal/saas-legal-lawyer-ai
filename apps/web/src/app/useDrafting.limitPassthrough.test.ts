// A 429 limit_reached answer keeps its limit and untilMs through the real modelClient, runSection and useDrafting,
// for every LimitKind, with untilMs null or set. Missing or damaged stop fields leave the refusal as it was before.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { LIMIT_KINDS, type LimitKind, type LimitStop } from '@arzi/core/limits';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftingCore, DraftingDeps, OutgoingBody } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { createModelClient } from '../drafting/modelClient';
import { runSection } from '../drafting/runSection';
import { subscribeLimitStops, useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const UNTIL = Date.parse('2026-12-22T18:30:00.000Z');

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

const matter = (): MatterBodyV1 => ({
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  impugnedOrder: null,
  bareFacts: 'before the call',
  reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'base', text: 'A confirmed fact for this draft.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [],
  annexures: [],
  interview: [],
  sections: {
    facts: {
      sectionId: 'facts',
      status: 'drafted',
      currentRev: 1,
      staleBecause: null,
      revisions: [
        { rev: 1, createdAt: AT, paragraphs: [{ id: 'p1', text: 'A finished section already stored.', factIds: [], basis: null }],
          instruction: null, model: null, promptVersion: null },
      ],
    },
  },
  questions: [],
  earlierProceedingRefs: [],
  authorities: [],
  confirmations: [],
});

const refusedBody = (code: string, extra: Record<string, unknown> = {}) =>
  ({ error: { code, message: 'limit reached', retryable: false }, ...extra });

const runCase = async (responseBody: Record<string, unknown>) => {
  const fakeFetch = vi.fn(async () =>
    new Response(JSON.stringify(responseBody), { status: 429, headers: { 'Content-Type': 'application/json' } }));
  const client = createModelClient({ baseUrl: 'https://relay.example', getIdToken: () => 'id-token-1', fetchImpl: fakeFetch });
  const seen: LimitStop[] = [];
  const stopListener = subscribeLimitStops((stop) => seen.push(stop));
  const editLine = vi.fn(async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
    change(matter());
    return 'here' as const;
  });
  let n = 0;
  const deps: DraftingDeps = { client, build: buildOutgoing, core: realCore, now: () => AT, newId: () => `id-${++n}` };
  const m = matter();
  const options: DraftingOptions = {
    matterId: 'd1',
    matter: m,
    template: DEFAULT_TEMPLATE,
    runSectionFn: runSection,
    runExtractFn: vi.fn() as unknown as DraftingOptions['runExtractFn'],
    core: realCore,
    client,
    deps,
    passageText: () => null,
    currentLine: () => 'line-1',
    editLine,
  };
  const view = renderHook(() => useDrafting(options));
  act(() => view.result.current.generate('facts'));
  await act(async () => {
    await view.result.current.confirmSend();
  });
  const modelResult = await client.call({ op: 'model', json: '{}' } as unknown as OutgoingBody<'model'>);
  const sectionResult = await runSection({
    matterId: 'd1', matter: m, sectionId: 'facts', instruction: null, template: DEFAULT_TEMPLATE, passageText: () => null,
  }, { ...deps, newId: () => 'section-id' });
  stopListener();
  cleanup();
  return {
    seen,
    fault: view.result.current.fault,
    error: view.result.current.error,
    editLine,
    modelResult,
    sectionResult,
  };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('limit_reached stop passthrough through modelClient, runSection and useDrafting', () => {
  it('carries every LimitKind with untilMs null and set through all three layers', async () => {
    for (const limit of LIMIT_KINDS as readonly LimitKind[]) {
      for (const untilMs of [null, UNTIL]) {
        const body = refusedBody('limit_reached', { limit, untilMs });
        const r = await runCase(body);
        const stop = { limit, untilMs };
        // The hook reports the stop to the allowance banner, keeps finished sections and shows no generic fault.
        expect(r.seen).toEqual([stop]);
        expect(r.fault).toBeNull();
        expect(r.error).toBeNull();
        expect(r.editLine).not.toHaveBeenCalled();
        // modelClient parses only the stop fields of the answer; nothing else is passed on.
        expect(r.modelResult).toEqual({ ok: false, status: 429, code: 'limit_reached', message: 'limit reached',
          retryable: false, stop });
        expect(Object.keys(r.modelResult).sort()).toEqual(['code', 'message', 'ok', 'retryable', 'status', 'stop']);
        // runSection passes the parsed stop on unchanged and adds nothing else.
        expect(r.sectionResult).toEqual({ ok: false, code: 'limit_reached', message: 'limit reached',
          retryable: false, stop });
        expect(Object.keys(r.sectionResult).sort()).toEqual(['code', 'message', 'ok', 'retryable', 'stop']);
      }
    }
  });

  it('leaves a damaged or missing stop out entirely and falls back to the generic fault', async () => {
    const damaged: Record<string, unknown>[] = [
      refusedBody('limit_reached'),
      refusedBody('limit_reached', { limit: 'day_drafts' }),
      refusedBody('limit_reached', { untilMs: UNTIL }),
      refusedBody('limit_reached', { limit: 'not_a_limit', untilMs: UNTIL }),
      refusedBody('limit_reached', { limit: 'day_drafts', untilMs: 'soon' }),
      refusedBody('limit_reached', { limit: 'day_drafts', untilMs: -1 }),
      refusedBody('limit_reached', { limit: 'day_drafts', untilMs: 1.5 }),
      // A valid pair on another error code is never carried as a stop.
      refusedBody('spend_ceiling_reached', { limit: 'day_drafts', untilMs: UNTIL }),
    ];
    for (const body of damaged) {
      const r = await runCase(body);
      expect(r.seen).toEqual([]);
      expect(r.fault).not.toBeNull();
      expect(r.editLine).not.toHaveBeenCalled();
      expect('stop' in r.modelResult).toBe(false);
      expect('stop' in r.sectionResult).toBe(false);
    }
  });

  it('drops extra fields of the limit_reached answer and keeps only limit and untilMs', async () => {
    const body = refusedBody('limit_reached', { limit: 'paper_dollars', untilMs: null,
      matterId: 'm-1', amountMicroUsd: 99, name: 'Mirel Tandakar' });
    const r = await runCase(body);
    expect(r.seen).toEqual([{ limit: 'paper_dollars', untilMs: null }]);
    expect(r.modelResult).toEqual({ ok: false, status: 429, code: 'limit_reached', message: 'limit reached',
      retryable: false, stop: { limit: 'paper_dollars', untilMs: null } });
    expect(JSON.stringify(r.modelResult)).not.toContain('matterId');
    expect(JSON.stringify(r.modelResult)).not.toContain('Mirel');
  });
});
