// Review 6 (item 2): a typed revision instruction is reported to the workspace's unsaved-edits store, so a change of
// stage, Close, a switch of draft and closing the tab ask first. Save changes keeps the words for this draft in the
// browser (they come back when it is opened again); Discard changes puts back the words last kept, or empties the
// box; a blank box, kept words and a sent instruction are never reported.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { BuildOutgoing, DraftingCore, DraftingResult } from '../contract';
import { resetKeptInstructions, useDrafting } from './useDrafting';
import type { DraftingOptions } from './useDrafting';
import type { UnsavedEdits, UnsavedEntry } from './unsavedEdits';

const AT = '2026-12-13T10:00:00.000Z';

const body: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The order came by post.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [],
} as MatterBodyV1;

const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest: (i: { matterId: string; requestId: string; sectionId: string; instruction: string | null }) =>
    ({ matterId: i.matterId, requestId: i.requestId, sectionId: i.sectionId, instruction: i.instruction }),
} as unknown as DraftingCore;
const build: BuildOutgoing = (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } }) as never;

// The store the workspace hands over, as a plain map: what is reported, by id.
const makeStore = () => {
  const entries = new Map<string, UnsavedEntry>();
  const store: UnsavedEdits = {
    report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
    pending: () => [...entries.keys()],
  };
  return { store, entries };
};

const setup = (store: UnsavedEdits | null, matterId = 'd1') => {
  let n = 0;
  const runSectionFn = vi.fn(async (): Promise<DraftingResult> => ({ ok: true, matter: body,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, addedQuestions: 0 }));
  const options: DraftingOptions = {
    matterId, matter: body, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn: vi.fn(), core,
    client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here', unsaved: store,
  };
  return renderHook(() => useDrafting(options));
};

afterEach(() => {
  resetKeptInstructions();
});

describe('useDrafting and the unsaved-edits guard', () => {
  it('reports a typed instruction and stops reporting a blank one', () => {
    const { store } = makeStore();
    const view = setup(store);
    act(() => view.result.current.setInstruction('grounds', '   '));
    expect(store.pending()).toEqual([]);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    expect(store.pending()).toEqual(['instruction:grounds']);
    act(() => view.result.current.setInstruction('grounds', ''));
    expect(store.pending()).toEqual([]);
  });

  it('reports nothing when no store is handed over', () => {
    const view = setup(null);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    expect(view.result.current.instructions.grounds).toBe('Make it shorter');
  });

  it('Save changes keeps the words, reports them no longer and brings them back when the draft opens again', () => {
    const { store, entries } = makeStore();
    const view = setup(store);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    let saved: boolean | void = undefined;
    act(() => { saved = entries.get('instruction:grounds')?.save(); });
    expect(saved).toBe(true);
    expect(store.pending()).toEqual([]);
    view.unmount();
    const again = setup(store);
    expect(again.result.current.instructions.grounds).toBe('Make it shorter');
    expect(store.pending()).toEqual([]);
    // Another draft does not see them.
    const other = setup(makeStore().store, 'd2');
    expect(other.result.current.instructions.grounds).toBeUndefined();
  });

  it('keeps the words when the save is answered just before the workspace goes away', () => {
    const { store, entries } = makeStore();
    const view = setup(store);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    act(() => {
      entries.get('instruction:grounds')?.save();
      view.unmount();
    });
    expect(setup(store).result.current.instructions.grounds).toBe('Make it shorter');
  });

  it('Discard changes empties the box, or puts back the words last kept', () => {
    const { store, entries } = makeStore();
    const view = setup(store);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    act(() => { entries.get('instruction:grounds')?.discard(); });
    expect(view.result.current.instructions.grounds).toBe('');
    expect(store.pending()).toEqual([]);

    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    act(() => { entries.get('instruction:grounds')?.save(); });
    act(() => view.result.current.setInstruction('grounds', 'Make it much shorter'));
    expect(store.pending()).toEqual(['instruction:grounds']);
    act(() => { entries.get('instruction:grounds')?.discard(); });
    expect(view.result.current.instructions.grounds).toBe('Make it shorter');
    expect(store.pending()).toEqual([]);
  });

  it('reports each section on its own', () => {
    const { store } = makeStore();
    const view = setup(store);
    act(() => view.result.current.setInstruction('grounds', 'Make it shorter'));
    act(() => view.result.current.setInstruction('facts', 'Add the date of the order'));
    expect([...store.pending()].sort()).toEqual(['instruction:facts', 'instruction:grounds']);
    view.unmount();
    expect(store.pending()).toEqual([]);
  });
});
