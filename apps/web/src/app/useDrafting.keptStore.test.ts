// Review 6b (instruction kept only in page memory): "Save changes" on a typed revision instruction stores it with the
// draft, in this browser's local-only store, and answers saved only once it is stored. A reload (the page's memory
// gone, the draft opened again from the store) brings the words back, and no body made for any other call carries
// them: only the revision the advocate asks for does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { buildSectionRequest } from '@arzi/core/sections';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { DraftingCore, DraftingResult } from '../contract';
import { buildOutgoing } from '../drafting/outgoing';
import { createKeptInstructionStore, keptInstructionsKey } from '../storage/keptInstructions';
import type { KeptInstructionStore } from '../storage/keptInstructions';
import { resetKeptInstructions, useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';
import type { UnsavedEdits, UnsavedEntry } from './unsavedEdits';

const AT = '2026-12-13T10:00:00.000Z';
const WORDS = 'Quote the Velloran tribunal order in full';

const body: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The order came by post.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [],
  // A drafted Grounds, so asking for its revision makes a revise body that carries the instruction.
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'The order is bad in law.', factIds: ['f1'], basis: null }] }] } },
  earlierProceedingRefs: [], authorities: [], confirmations: [],
} as MatterBodyV1;

// The real request builder and the real masking guard, so the bytes checked are the bytes that would leave.
const core = { buildMaskMapFromParties, buildSectionRequest } as unknown as DraftingCore;

const makeUnsaved = () => {
  const entries = new Map<string, UnsavedEntry>();
  const store: UnsavedEdits = {
    report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
    pending: () => [...entries.keys()],
  };
  return { store, entries };
};

const runSectionFn = vi.fn(async (): Promise<DraftingResult> => ({ ok: true, matter: body,
  usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, addedQuestions: 0 }));
const runExtractFn = vi.fn();
const editLine = vi.fn(async () => 'here' as const);

const setup = (unsaved: UnsavedEdits, keptStore: KeptInstructionStore, matterId = 'd1') => {
  let n = 0;
  const options: DraftingOptions = {
    matterId, matter: body, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn, core,
    client: { call: vi.fn() }, deps: { build: buildOutgoing, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1', editLine, unsaved, keptStore,
  };
  return renderHook(() => useDrafting(options));
};

beforeEach(() => {
  window.localStorage.clear();
  editLine.mockClear();
});

afterEach(() => {
  resetKeptInstructions();
  window.localStorage.clear();
});

describe('a revision instruction kept with the draft', () => {
  it('survives a reload and is in no body made for another call', () => {
    const kept = createKeptInstructionStore('acct-1', window.localStorage);
    const { store, entries } = makeUnsaved();
    const view = setup(store, kept);
    act(() => view.result.current.setInstruction('grounds', WORDS));
    let saved: boolean | void = undefined;
    act(() => { saved = entries.get('instruction:grounds')?.save(); });
    expect(saved).toBe(true);
    // Stored with this draft in this account's part of the browser, and not written into the draft itself.
    expect(kept.load('d1')).toEqual({ grounds: WORDS });
    expect(editLine).not.toHaveBeenCalled();
    view.unmount();

    // A reload: the page's memory is gone; the draft opens again from the store.
    resetKeptInstructions();
    const again = makeUnsaved();
    const reopened = setup(again.store, createKeptInstructionStore('acct-1', window.localStorage));
    expect(reopened.result.current.instructions.grounds).toBe(WORDS);
    expect(again.store.pending()).toEqual([]);

    // Unrelated calls: a fresh draft of another section and of this one. Neither body carries the kept words.
    act(() => reopened.result.current.generate('facts'));
    const factsBody = reopened.result.current.preview?.json ?? '';
    expect(factsBody).not.toBe('');
    expect(factsBody).not.toContain(WORDS);
    expect(factsBody).not.toContain('Velloran');
    act(() => reopened.result.current.cancelPreview());
    act(() => reopened.result.current.generate('grounds'));
    const groundsBody = reopened.result.current.preview?.json ?? '';
    expect(groundsBody).not.toBe('');
    expect(groundsBody).not.toContain('Velloran');
    act(() => reopened.result.current.cancelPreview());

    // Only the revision the advocate asks for carries them.
    act(() => reopened.result.current.revise('grounds', WORDS));
    expect(reopened.result.current.preview?.instruction).toBe(WORDS);
    expect(reopened.result.current.preview?.json ?? '').toContain('Velloran');
  });

  it('is not seen by another account or another draft', () => {
    const { store, entries } = makeUnsaved();
    const view = setup(store, createKeptInstructionStore('acct-1', window.localStorage));
    act(() => view.result.current.setInstruction('grounds', WORDS));
    act(() => { entries.get('instruction:grounds')?.save(); });
    view.unmount();
    resetKeptInstructions();
    expect(setup(makeUnsaved().store, createKeptInstructionStore('acct-2', window.localStorage))
      .result.current.instructions.grounds).toBeUndefined();
    expect(setup(makeUnsaved().store, createKeptInstructionStore('acct-1', window.localStorage), 'd2')
      .result.current.instructions.grounds).toBeUndefined();
  });

  it('answers not saved, and keeps the edit pending, when the store refuses', () => {
    const refusing: KeptInstructionStore = { load: () => ({}), save: () => false };
    const { store, entries } = makeUnsaved();
    const view = setup(store, refusing);
    act(() => view.result.current.setInstruction('grounds', WORDS));
    let saved: boolean | void = undefined;
    act(() => { saved = entries.get('instruction:grounds')?.save(); });
    expect(saved).toBe(false);
    expect(store.pending()).toEqual(['instruction:grounds']);
  });

  it('forgets the stored words once the box is emptied', () => {
    const kept = createKeptInstructionStore('acct-1', window.localStorage);
    const { store, entries } = makeUnsaved();
    const view = setup(store, kept);
    act(() => view.result.current.setInstruction('grounds', WORDS));
    act(() => { entries.get('instruction:grounds')?.save(); });
    expect(window.localStorage.getItem(keptInstructionsKey('acct-1', 'd1'))).not.toBeNull();
    act(() => view.result.current.setInstruction('grounds', ''));
    expect(window.localStorage.getItem(keptInstructionsKey('acct-1', 'd1'))).toBeNull();
  });
});
