// The case register's names guard before the send preview of a section: the preview is the exact body that is sent,
// so a hidden person of the case whose name stands in a text the request carries must be hidden there too, even when
// the paper's own party list does not hold that person. The it.fails case waits for the guard to be wired into the
// request the preview builds (the people list of the case as `people` on the hook's options); the plain case holds
// today (a hidden word already on the paper is masked by the ordinary map).
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Fact, MatterBodyV1 } from '@arzi/core/matter';
import * as C from '@arzi/core/citations';
import * as G from '@arzi/core/grounding';
import * as K from '@arzi/core/masking';
import * as S from '@arzi/core/sections';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { personOf } from '@arzi/core/caseFixtures';
import type { BuildOutgoing, DraftingCore, DraftingResult, OutgoingBody, RunExtract, RunSection } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';

const AT = '2026-12-21T10:00:00.000Z';
const HIDDEN = /tandakar/i;

const core: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
};

// One visible party and one confirmed fact: the fact names Tandakar, whom only the case register holds. The paper is
// joined to a case (caseRegister present), so the guard runs on its requests. withHiddenParty puts the hidden word on
// the paper's own list, as taking a register entry into the paper does.
const onPaper = (withHiddenParty: boolean): MatterBodyV1 => {
  const fact: Fact = { id: 'f1', text: 'Tandakar was heard on the application.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT };
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      ...(withHiddenParty ? [{ id: 'ph', role: 'other_person' as const, order: 2, name: 'Mira Tandakar',
        aliases: ['Tandakar'], description: 'Hidden word', hidden: true as const }] : []),
    ],
    facts: [fact], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
    authorities: [], confirmations: [],
  } as unknown as MatterBodyV1;
};
// The paper is joined to a case, so the case register's state is on it and the guard runs on its requests.
const joined = (m: MatterBodyV1): MatterBodyV1 => ({ ...(m as unknown as Record<string, unknown>),
  caseRegister: { version: 1, state: 'in', links: [] } } as unknown as MatterBodyV1);

const people = [personOf('p1', 'Mira Tandakar')];
const build: BuildOutgoing = (op, req, map) => {
  const built = buildOutgoing(op, req, map);
  return built.ok ? { ok: true, body: { op, json: built.body.json } as unknown as OutgoingBody<typeof op> } : built;
};

const preview = (matter: MatterBodyV1, registerPeople: readonly ReturnType<typeof personOf>[] | null) => {
  const runSectionFn = vi.fn(async (): Promise<DraftingResult> =>
    ({ ok: false, code: 'network', message: 'not sent', retryable: false }));
  const runExtractFn = vi.fn() as unknown as RunExtract;
  const options = { matterId: 'd1', matter, template: DEFAULT_TEMPLATE, runSectionFn: runSectionFn as unknown as RunSection,
    runExtractFn, core, client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => 'id-1' },
    passageText: () => null, currentLine: () => 'line-1',
    editLine: async (_line: string, change: (current: MatterBodyV1) => MatterBodyV1) => { void change; return 'here' as const; },
    people: registerPeople };
  return renderHook(() => useDrafting(options as unknown as DraftingOptions));
};

describe('the case register names guard on the send preview of a section', () => {
  it('hides a hidden person of the case who is already a hidden word of the paper', () => {
    const view = preview(joined(onPaper(true)), people);
    act(() => view.result.current.generate('facts'));
    expect(view.result.current.error).toBeNull();
    expect(view.result.current.preview).not.toBeNull();
    expect(view.result.current.preview?.json).not.toMatch(HIDDEN);
    expect(view.result.current.preview?.json).toContain('[[PARTY_');
  });

  it.fails('hides a hidden person of the case who is on no party of the paper', () => {
    const view = preview(joined(onPaper(false)), people);
    act(() => view.result.current.generate('facts'));
    expect(view.result.current.error).toBeNull();
    expect(view.result.current.preview).not.toBeNull();
    expect(view.result.current.preview?.json).not.toMatch(HIDDEN);
    expect(view.result.current.preview?.json).toContain('[[PARTY_');
  });
});
