// F152C, point 3: a store that refuses a write while a reload waits must not leave the typed words in a copy that no
// line on the screen mentions.
//
// The sequence: the advocate types; the write of this editor is held open; the other device's record lands in the
// store; the drafts list asks for a reload, which waits for the write; the write is refused, the body on screen
// becomes one copy, and the store then refuses the conditional write that proves the copy holds the words. The copy
// stands in the store with every typed word in it, no save landed, and the line for a copy is what says where the
// words are. The real hook and the real store rules run here; only the store is held and made to refuse, so
// "meanwhile" and "refused" are exact.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { AUTOSAVE_COPY_FAILED, AUTOSAVE_FAILED, useMatterAutosave } from './useMatterAutosave';

const OTHER = 'device-other';
type Fake = ReturnType<typeof fakeStore>;

const body = (bareFacts: string): MatterBodyV1 => ({ ...emptyMatter(), bareFacts });
const stored = (bareFacts: string): Record<string, unknown> => body(bareFacts) as unknown as Record<string, unknown>;
const opening = (): DraftRecord => record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, stored('start'));
const elsewhere = (text: string): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2,
    updatedAt: '2026-12-12T11:00:00.000Z' }, stored(text));
const NOW_FN = (): string => NOW;

const mount = (store: DraftStore, from: DraftRecord) => {
  const copies = { count: 0, next: (): string => `copy-${(copies.count += 1)}` };
  // One options object, made once: a new `now` or store on every render would build a new write callback and flush
  // on every render, which is not what an app does.
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: from, now: NOW_FN, newId: copies.next,
    retryMs: 100_000 };
  return renderHook(() => useMatterAutosave(options));
};

/** Every live record in the store. */
const live = (fake: Fake): DraftRecord[] => [...fake.rows.values()].filter((row) => !row.meta.deleted);
const copies = (fake: Fake): DraftRecord[] => live(fake).filter((row) => row.meta.id !== 'd1');
const holdsWords = (fake: Fake, words: string): DraftRecord[] =>
  copies(fake).filter((row) => String(row.body.bareFacts).includes(words));

const turns = async (count = 12): Promise<void> => {
  for (let i = 0; i < count; i += 1) await act(async () => { await Promise.resolve(); });
};
const settle = (): Promise<void> => act(async () => { await new Promise((done) => setTimeout(done, 60)); });

afterEach(cleanup);

/**
 * One run: `reloadInside` asks for the reload while the write is held open; `refuseCopy` makes the store refuse the
 * copy's proof write (the state of a store that will take no conditional write at all).
 */
const run = async (i: { reloadInside: boolean; refuseCopy: boolean; copyReadFails?: boolean }) => {
  const fake = fakeStore([opening()]);
  let gate: (() => void) | null = null;
  let held = false;
  const store: DraftStore = {
    ...fake.store,
    get: async (id: string) => {
      if (i.copyReadFails === true && id !== 'd1') throw new Error('made-up read');
      return fake.store.get(id);
    },
    replaceIf: async (id, expected, next) => {
      if (id === 'd1' && !held) {
        held = true;
        await new Promise<void>((go) => { gate = go; });
      }
      // Only the draft itself takes a conditional write; the copy's proof write is refused.
      if (id !== 'd1' && i.refuseCopy) return false;
      return fake.store.replaceIf(id, expected, next);
    },
  };
  const h = mount(store, opening());
  act(() => h.result.current.edit(body('typed words here')));
  let saving: Promise<boolean> | null = null;
  await act(async () => { saving = h.result.current.flush(); });
  await turns();
  // The other device's record lands while this write is open.
  fake.rows.set('d1', elsewhere('their words'));
  if (i.reloadInside) await act(async () => { await h.result.current.reload(); });
  await act(async () => { (gate as unknown as () => void)(); await saving; });
  await settle();
  return { fake, h };
};

describe('the store refuses the write that proves a copy, while a reload waits', () => {
  it('names the copy that holds the typed words', async () => {
    const { fake, h } = await run({ reloadInside: true, refuseCopy: true });

    // The typed words are in a copy of their own in the store, and the record that was already saved is untouched.
    const holders = holdsWords(fake, 'typed words here');
    expect(holders, JSON.stringify([...fake.rows.keys()])).toHaveLength(1);
    expect(String(fake.rows.get('d1')?.body.bareFacts)).toBe('their words');
    // The line the app already has for a copy is the one that names it.
    expect(h.result.current.conflictCopyId).toBe(holders[0]?.meta.id);
    expect(translate('en', 'workspace.changed_elsewhere')).toMatch(/conflict copy/i);
    // The notice no longer claims that the conflict copy could not be written: it is there, holding the words.
    expect(h.result.current.notice).not.toBe(AUTOSAVE_COPY_FAILED);
    // Nothing of the advocate's is lost: the words are on the screen and in that copy.
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here');
  });

  it('names it when no reload was waiting either', async () => {
    const { fake, h } = await run({ reloadInside: false, refuseCopy: true });
    const holders = holdsWords(fake, 'typed words here');
    expect(holders).toHaveLength(1);
    expect(h.result.current.conflictCopyId).toBe(holders[0]?.meta.id);
    // The save did not land, and the line says so without denying the copy.
    expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
    expect(h.result.current.notice).not.toBe(AUTOSAVE_COPY_FAILED);
  });

  it('keeps the words on the screen and says the change was not saved', async () => {
    const { fake, h } = await run({ reloadInside: true, refuseCopy: true });
    // The editor stays on the old record with its own words; the newer record of the other device is not adopted.
    expect(h.result.current.movedToCopy).toBe(false);
    expect(h.result.current.unreadable).toBe(false);
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here');
    expect(copies(fake)).toHaveLength(1);
  });

  it('claims nothing about a copy it could not read back', async () => {
    // The copy cannot be read, so the hook does not say it holds the words: no copy is named on that guess.
    const { h } = await run({ reloadInside: true, refuseCopy: true, copyReadFails: true });
    expect(h.result.current.conflictCopyId).toBeNull();
    expect(h.result.current.notice).not.toContain('conflict copy');
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here');
  });

  it('keeps the answer to the words on the screen here, beside the copy that holds them', async () => {
    const { fake, h } = await run({ reloadInside: true, refuseCopy: true });
    const copyId = h.result.current.conflictCopyId;
    expect(copyId).not.toBeNull();
    // The words on the screen are still the ones the editor holds, so an answer for their version lands here.
    const answer = await act(async () => h.result.current.editLine(h.result.current.currentLine(),
      (current) => ({ ...current, bareFacts: `${String(current.bareFacts)} and answered` })));
    expect(answer).toBe('here');
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here and answered');
    // The copy is left exactly as it was: it holds the words the save could not store, not the answer.
    expect(String(fake.rows.get(copyId as string)?.body.bareFacts)).toBe('typed words here');
  });
});
