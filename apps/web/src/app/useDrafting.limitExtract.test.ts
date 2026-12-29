// A facts reading refused by a drafting limit, and the wait line of a call that has ended: real client and runners.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import type { LimitStop } from '@arzi/core/limits';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftingCore, DraftingDeps } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { createModelClient } from '../drafting/modelClient';
import { runSection } from '../drafting/runSection';
import { runExtract } from '../drafting/runExtract';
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

const setup = (fetchImpl: typeof fetch) => {
  const client = createModelClient({ baseUrl: 'https://relay.example', getIdToken: () => 'id-token-1', fetchImpl });
  let n = 0;
  const deps: DraftingDeps = { client, build: buildOutgoing, core: realCore, now: () => AT, newId: () => `id-${++n}` };
  const options: DraftingOptions = {
    matterId: 'd1', matter: matter(), template: DEFAULT_TEMPLATE, runSectionFn: runSection, runExtractFn: runExtract,
    core: realCore, client, deps, passageText: () => null, currentLine: () => 'line-1',
    editLine: async (_line, change) => { change(options.matter); return 'here' as const; },
  };
  return renderHook(() => useDrafting(options));
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('useDrafting: reading the facts past a drafting limit', () => {
  it('reports the limit for the allowance banner, as a refused section does', async () => {
    const view = setup(vi.fn(async () => json(429, { error: { code: 'limit_reached', message: 'limit reached' },
      limit: 'day_drafts', untilMs: UNTIL })));
    const seen: LimitStop[] = [];
    const stop = subscribeLimitStops((s) => seen.push(s));
    await act(async () => { await view.result.current.extract(); });
    stop();
    expect(seen).toEqual([{ limit: 'day_drafts', untilMs: UNTIL }]);
    expect(view.result.current.fault).toBeNull();
    expect(view.result.current.error).toBeNull();
  });
});

describe('useDrafting: the "wait" line once the other call has ended', () => {
  for (const status of [200, 503]) {
    it(`goes when the section that was in the way ends (${status})`, async () => {
      let answer: (r: Response) => void = () => undefined;
      const view = setup(vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
      act(() => view.result.current.generate('facts'));
      await act(async () => { void view.result.current.confirmSend(); });
      await act(async () => { await view.result.current.extract(); });
      expect(view.result.current.error).toMatch(/A section is being drafted/);
      await act(async () => {
        answer(status === 200 ? json(200, {}) : json(503, { error: { code: 'upstream_unavailable', message: 'busy' } }));
      });
      expect(view.result.current.busy).toBeNull();
      expect(view.result.current.error).toBeNull();
    });
  }
});
