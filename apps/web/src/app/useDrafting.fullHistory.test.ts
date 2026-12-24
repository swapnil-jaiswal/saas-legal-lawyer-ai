// A section keeps its last twenty revisions. The status after a redraft reads the revision in force, so a full history
// never hides that the words changed. Invented text only.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { buildSectionRequest } from '@arzi/core/sections';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { DraftingCore, DraftingResult } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const revision = (rev: number, text: string) => ({ rev, createdAt: AT, instruction: null, model: null,
  promptVersion: null, paragraphs: [{ id: `g${rev}`, text, factIds: [], basis: null }] });

const bodyWith = (count: number): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The order came by post.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [],
  sections: { grounds: { sectionId: 'grounds', status: 'approved', currentRev: count, staleBecause: null,
    revisions: Array.from({ length: count }, (_, i) => revision(i + 1, `The order is bad in law, version ${i + 1}.`)) } },
  earlierProceedingRefs: [], authorities: [], confirmations: [],
} as MatterBodyV1);

describe('the status after a redraft', () => {
  it.each([19, 20])('says that the section was drafted when %i revisions were stored', async (count) => {
    const body = bodyWith(count);
    const grounds = body.sections.grounds!;
    const answer = { ...body, sections: { grounds: { ...grounds, status: 'drafted', currentRev: count + 1,
      revisions: [...grounds.revisions, revision(count + 1, 'Brand new wording.')].slice(-20) } } } as MatterBodyV1;
    let stored = body;
    const options: DraftingOptions = {
      matterId: `full-${count}`, matter: body, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(async (): Promise<DraftingResult> => ({ ok: true, matter: answer,
        usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, addedQuestions: 0 })),
      runExtractFn: vi.fn(), core: { buildMaskMapFromParties, buildSectionRequest } as unknown as DraftingCore,
      client: { call: vi.fn() }, deps: { build: buildOutgoing, now: () => AT, newId: () => 'id-1' },
      passageText: () => null, currentLine: () => 'line-1',
      editLine: vi.fn(async (_line: string, change: (b: MatterBodyV1) => MatterBodyV1) => {
        stored = change(stored);
        return 'here' as const;
      }),
    } as unknown as DraftingOptions;
    const view = renderHook(() => useDrafting(options));
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    act(() => view.result.current.revise('grounds', 'Make it shorter'));
    await act(async () => { await view.result.current.confirmSend(); });
    await waitFor(() => expect(view.result.current.status ?? view.result.current.error).not.toBeNull());
    expect(view.result.current.error).toBeNull();
    expect(stored.sections.grounds?.revisions.at(-1)?.paragraphs[0]?.text).toBe('Brand new wording.');
    expect(view.result.current.status).toContain('was drafted');
  });
});
