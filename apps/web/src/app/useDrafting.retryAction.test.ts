// Try again repeats the action that failed, not the last press. A fault remembers the action that caused it: a Draft
// pressed while a section or an extraction is still running must not take its place. Controlled promises stand in for
// the calls, so no timer is involved: the test presses while the promise is still open.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody } from '../contract';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';

const sent = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'base', text: 'A confirmed fact for this draft.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { m: MatterBodyV1; matterId: string; requestId: string; sectionId: string;
    instruction: string | null; passageText: (authorityId: string, passageId: string) => string | null }) => ({
    matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId, instruction: i.instruction,
    parties: i.m.parties.map((party) => party.name),
    passages: i.m.authorities.flatMap((entry) => entry.passages.map((passage) => i.passageText(entry.authority.id, passage.id))),
  }),
} as unknown as DraftingCore;

const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const setup = () => {
  const sectionCall = deferred<DraftingResult>();
  const extractCall = deferred<DraftingResult>();
  const runSectionFn = vi.fn(() => sectionCall.promise);
  const runExtractFn = vi.fn(() => extractCall.promise);
  let current = sent();
  let n = 0;
  const line = { current: 'line-1' };
  const editLine = async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
    current = change(current);
    return 'here' as const;
  };
  const options = (matter: MatterBodyV1): DraftingOptions => ({
    matterId: 'd1', matter, docType: undefined, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, passageState: undefined, signal: undefined,
    currentLine: () => line.current, editLine,
  });
  const view = renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting(options(matter)),
    { initialProps: { matter: sent() } });
  return { ...view, runSectionFn, runExtractFn, sectionCall, extractCall };
};

describe('useDrafting: Try again repeats the action that failed (point 33)', () => {
  it('after a section fails, Try again opens that section\'s preview with its instruction, not a Draft pressed while it ran',
    async () => {
      const t = setup();
      act(() => t.result.current.setInstruction('grounds', 'Shorter'));
      act(() => t.result.current.revise('grounds', 'Shorter'));
      await act(async () => { void t.result.current.confirmSend(); });
      expect(t.runSectionFn).toHaveBeenCalledTimes(1);
      // A second Draft, for another section, pressed while the first call is still running.
      act(() => t.result.current.generate('facts'));
      await act(async () => {
        t.sectionCall.resolve({ ok: false, code: 'network', message: 'The service is unavailable. Try again.', retryable: true });
      });
      expect(t.result.current.fault?.code).toBe('network');
      act(() => t.result.current.retryFault());
      expect(t.result.current.preview?.sectionId).toBe('grounds');
      expect(t.result.current.preview?.instruction).toBe('Shorter');
      expect(t.runSectionFn).toHaveBeenCalledTimes(1);
    });

  it('after an extraction fails, Try again still asks for the Preview, even when a Draft was pressed while it ran',
    async () => {
      const t = setup();
      await act(async () => { void t.result.current.extract(); });
      expect(t.runExtractFn).toHaveBeenCalledTimes(1);
      // A Draft pressed while the extraction is still running.
      act(() => t.result.current.generate('facts'));
      await act(async () => {
        t.extractCall.resolve({ ok: false, code: 'upstream_timeout', message: 'The service was too slow.', retryable: true });
      });
      expect(t.result.current.fault?.code).toBe('upstream_timeout');
      let asked: 'preview' | null = null;
      act(() => { asked = t.result.current.retryFault(); });
      expect(asked).toBe('preview');
      expect(t.runExtractFn).toHaveBeenCalledTimes(1);
    });

  it('with no second press, Try again after a failed section opens its own preview and sends nothing by itself', async () => {
    const t = setup();
    act(() => t.result.current.setInstruction('grounds', 'Shorter'));
    act(() => t.result.current.revise('grounds', 'Shorter'));
    await act(async () => { void t.result.current.confirmSend(); });
    await act(async () => {
      t.sectionCall.resolve({ ok: false, code: 'upstream_timeout', message: 'The service was too slow.', retryable: true });
    });
    act(() => t.result.current.retryFault());
    expect(t.result.current.preview?.sectionId).toBe('grounds');
    expect(t.result.current.preview?.instruction).toBe('Shorter');
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
  });
});
