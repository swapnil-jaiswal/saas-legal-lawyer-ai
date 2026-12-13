// Break pass: what the drafting hook does while a call runs and the workspace stops underneath it.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { matterId: string; requestId: string; sectionId: string; instruction: string | null }) =>
    ({ matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId, instruction: i.instruction }),
} as unknown as DraftingCore;

const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

const setup = (signal?: AbortSignal) => {
  const sectionCall = deferred<DraftingResult>();
  const extractCall = deferred<DraftingResult>();
  const runSectionFn = vi.fn(() => sectionCall.promise);
  const runExtractFn = vi.fn(() => extractCall.promise);
  let current = body();
  let n = 0;
  const options: DraftingOptions = {
    matterId: 'd1', matter: current, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, signal,
    currentLine: () => 'line-1',
    editLine: async (_line, change) => { current = change(current); return 'here'; },
  };
  const view = renderHook(() => useDrafting(options));
  return { ...view, sectionCall, extractCall, get: () => current };
};

describe('useDrafting: the workspace stops while the facts are being read', () => {
  // Input: an extraction is running and the workspace stops under it (sign-in ended, the account changed); the relay
  // then answers with a refusal. Result: no error and no fact, so a closed workspace never speaks for the account
  // that has gone (useDrafting.ts:560). No present test covers the extract path here; the section path is covered.
  it('says nothing when the extraction it was waiting for fails after the stop', async () => {
    const stop = new AbortController();
    const t = setup(stop.signal);
    let run: Promise<void> = Promise.resolve();
    act(() => { run = t.result.current.extract(); });
    stop.abort();
    await act(async () => {
      t.extractCall.resolve({ ok: false, code: 'network', message: 'The relay refused the request', retryable: false });
      await run;
    });
    expect(t.result.current.error).toBeNull();
  });
});
