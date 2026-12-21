// A section refused with limit_reached keeps the finished sections and reports its LimitStop for the banner, not the
// generic refusal fault. Damaged stop fields fall back to the generic fault as the app did before.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';
import { subscribeLimitStops, subscribeSectionSuccess } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const UNTIL = Date.parse('2026-12-22T18:30:00.000Z');

const matterWithSection = (): MatterBodyV1 => ({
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

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { matterId: string; requestId: string; sectionId: string; instruction: string | null }) => ({
    matterId: i.matterId,
    requestId: i.requestId,
    sectionId: i.sectionId,
    instruction: i.instruction,
    parties: ['Zorvan Quillfeather'],
    passages: [],
  }),
} as unknown as DraftingCore;

const build = (op: 'model') =>
  ({ ok: true, body: { op, json: '{}' } as unknown as OutgoingBody<typeof op> });

const setup = (result: DraftingResult) => {
  const current = { matter: matterWithSection() };
  const editLine = vi.fn(async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
    current.matter = change(current.matter);
    return 'here' as const;
  });
  const options: DraftingOptions = {
    matterId: 'd1',
    matter: current.matter,
    template: DEFAULT_TEMPLATE,
    runSectionFn: vi.fn(async () => result),
    runExtractFn: vi.fn(async () => result),
    core,
    client: { call: vi.fn() },
    deps: { build: build as DraftingOptions['deps']['build'], now: () => AT, newId: () => 'id-1' },
    passageText: () => null,
    currentLine: () => 'line-1',
    editLine,
  };
  const view = renderHook(() => useDrafting(options));
  act(() => view.result.current.generate('facts'));
  return { view, editLine, current };
};

let stopListener: ReturnType<typeof subscribeLimitStops> | null = null;
let successListener: ReturnType<typeof subscribeSectionSuccess> | null = null;
afterEach(() => {
  stopListener?.();
  stopListener = null;
  successListener?.();
  successListener = null;
});

describe('useDrafting: a section refused with limit_reached', () => {
  it('keeps the finished sections, reports the stop and shows no generic fault', async () => {
    const seen: unknown[] = [];
    stopListener = subscribeLimitStops((stop) => seen.push(stop));
    const refused = { ok: false, code: 'limit_reached', retryable: false, message: 'limit reached',
      limit: 'day_drafts', untilMs: UNTIL } as unknown as DraftingResult;
    const { view, editLine, current } = setup(refused);
    await act(async () => {
      void view.result.current.confirmSend();
    });
    expect(view.result.current.fault).toBeNull();
    expect(view.result.current.error).toBeNull();
    expect(editLine).not.toHaveBeenCalled();
    expect(current.matter.sections.facts?.revisions).toHaveLength(1);
    expect(seen).toEqual([{ limit: 'day_drafts', untilMs: UNTIL }]);
  });

  it('a limit_reached answer with damaged stop fields keeps the generic fault', async () => {
    const seen: unknown[] = [];
    stopListener = subscribeLimitStops((stop) => seen.push(stop));
    const refused = { ok: false, code: 'limit_reached', retryable: false, message: 'limit reached' } as DraftingResult;
    const { view } = setup(refused);
    await act(async () => {
      void view.result.current.confirmSend();
    });
    expect(view.result.current.fault).not.toBeNull();
    expect(seen).toEqual([]);
  });
});

describe('useDrafting: a section drafted successfully is reported for the page', () => {
  it('reports the draft id of the open draft and not on a refused call', async () => {
    const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 };
    const answer = matterWithSection();
    const first = answer.sections.facts?.revisions[0];
    if (first === undefined) throw new Error('invented facts section missing');
    first.paragraphs[0] = { ...first.paragraphs[0]!, text: 'A later finished paragraph for this draft.' };
    const seen: string[] = [];
    successListener = subscribeSectionSuccess((draftId) => seen.push(draftId));
    const { view } = setup({ ok: true, matter: answer, usage, addedQuestions: 1 });
    await act(async () => {
      void view.result.current.confirmSend();
    });
    expect(view.result.current.fault).toBeNull();
    expect(seen).toEqual(['d1']);

    const refusedSeen: string[] = [];
    successListener();
    successListener = subscribeSectionSuccess((draftId) => refusedSeen.push(draftId));
    const refused = { ok: false, code: 'limit_reached', retryable: false, message: 'limit reached',
      limit: 'day_drafts', untilMs: UNTIL } as unknown as DraftingResult;
    const second = setup(refused);
    await act(async () => {
      void second.view.result.current.confirmSend();
    });
    expect(refusedSeen).toEqual([]);
  });
});
