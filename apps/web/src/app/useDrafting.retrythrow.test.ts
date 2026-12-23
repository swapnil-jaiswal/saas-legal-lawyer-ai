// A call that reached the client and then failed on the app side says the app cannot tell whether it counted, and
// offers Try again. That press must rebuild the very action that failed: an extraction fault opens the Preview tab,
// and a section fault opens that section's preview again. Nothing is sent by the press itself.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, OutgoingBody } from '../contract';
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

const setup = () => {
  const runSectionFn = vi.fn(async (input: unknown, deps: { client: { call: (b: unknown) => Promise<never> } }) => {
    // The request reaches the client and the call itself throws where the app cannot catch it.
    await deps.client.call({});
    throw new Error('app side failed after send');
  });
  const runExtractFn = vi.fn(async (_input: unknown, deps: { client: { call: (b: unknown) => Promise<never> } }) => {
    await deps.client.call({});
    throw new Error('app side failed after send');
  });
  let current = sent();
  let n = 0;
  const editLine = async (_line: string, change: (m: MatterBodyV1) => MatterBodyV1) => {
    current = change(current);
    return 'here' as const;
  };
  const options = (matter: MatterBodyV1): DraftingOptions => ({
    matterId: 'd1', matter, docType: undefined, template: DEFAULT_TEMPLATE,
    runSectionFn: runSectionFn as unknown as DraftingOptions['runSectionFn'],
    runExtractFn: runExtractFn as unknown as DraftingOptions['runExtractFn'],
    core, client: { call: vi.fn() } as unknown as DraftingOptions['client'],
    deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, passageState: undefined, signal: undefined,
    currentLine: () => 'line-1', editLine,
  });
  return { ...renderHook(({ matter }: { matter: MatterBodyV1 }) => useDrafting(options(matter)),
    { initialProps: { matter: sent() } }), runSectionFn, runExtractFn };
};

describe('useDrafting: Try again after a call that failed on the app side after sending', () => {
  it('opens the failed section\'s preview again', async () => {
    const t = setup();
    act(() => t.result.current.generate('facts'));
    expect(t.result.current.preview?.sectionId).toBe('facts');
    await act(async () => { await t.result.current.confirmSend(); });
    expect(t.result.current.fault?.code).toBe('internal');
    expect(t.result.current.fault?.counted).toBe('unknown');
    act(() => { t.result.current.retryFault(); });
    expect(t.result.current.preview?.sectionId).toBe('facts');
    expect(t.runSectionFn).toHaveBeenCalledTimes(1);
  });

  it('asks for the Preview tab after an extraction that failed on the app side', async () => {
    const t = setup();
    await act(async () => { await t.result.current.extract(); });
    expect(t.result.current.fault?.code).toBe('internal');
    let asked: 'preview' | null = null;
    act(() => { asked = t.result.current.retryFault(); });
    expect(asked).toBe('preview');
    expect(t.runExtractFn).toHaveBeenCalledTimes(1);
  });
});
