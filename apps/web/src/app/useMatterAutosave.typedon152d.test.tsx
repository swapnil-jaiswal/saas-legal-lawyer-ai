// F152D, point 5: the copy a refused save leaves the words in is named even when the advocate typed on.
//
// The sequence: the advocate types; the write of this editor is held open; the other device's record lands in the
// store; the write is refused; the words on screen become one copy, and the store then refuses the conditional write
// that proves the copy holds them. A keystroke lands between the last look at the copy and that refusal, so the copy
// holds the words the save was carrying while the screen holds newer ones. The copy is still the advocate's own text,
// so the line for a copy still names it: what is compared is the copy and the words being saved, never the screen.
// The real hook and the real store rules run here; only the store is held, refused and typed on, so "meanwhile" and
// "refused" are exact.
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
  const options = { store, deviceId: DEVICE, draftId: 'd1', initial: from, now: NOW_FN, newId: copies.next,
    retryMs: 100_000 };
  return renderHook(() => useMatterAutosave(options));
};

/** Every live record in the store. */
const live = (fake: Fake): DraftRecord[] => [...fake.rows.values()].filter((row) => !row.meta.deleted);
const copies = (fake: Fake): DraftRecord[] => live(fake).filter((row) => row.meta.id !== 'd1');

const turns = async (count = 12): Promise<void> => {
  for (let i = 0; i < count; i += 1) await act(async () => { await Promise.resolve(); });
};
const settle = (): Promise<void> => act(async () => { await new Promise((done) => setTimeout(done, 60)); });

afterEach(cleanup);

/**
 * One run. The draft's own write is held open, the other device's record lands, and the copy's proof write is refused
 * while the advocate keeps typing: `typedLater` is what lands on the screen between the last look and the refusal.
 */
const run = async (typedLater: string | null) => {
  const fake = fakeStore([opening()]);
  let gate: (() => void) | null = null;
  let held = false;
  let typed = false;
  const h = mount({
    ...fake.store,
    replaceIf: async (id, expected, next) => {
      if (id === 'd1' && !held) {
        held = true;
        await new Promise<void>((go) => { gate = go; });
        return fake.store.replaceIf(id, expected, next);
      }
      if (id !== 'd1') {
        // The copy's proof write: the advocate types while the store is deciding, and the store refuses the write.
        if (typedLater !== null && !typed) {
          typed = true;
          act(() => h.result.current.edit(body(typedLater)));
        }
        return false;
      }
      return fake.store.replaceIf(id, expected, next);
    },
  } as DraftStore, opening());
  act(() => h.result.current.edit(body('typed words here')));
  let saving: Promise<boolean> | null = null;
  await act(async () => { saving = h.result.current.flush(); });
  await turns();
  // The other device's record lands while this write is open.
  fake.rows.set('d1', elsewhere('their words'));
  await act(async () => { (gate as unknown as () => void)(); await saving; });
  await settle();
  return { fake, h };
};

describe('a keystroke after the last look at a copy', () => {
  it('leaves the copy named, and the newer words on the screen', async () => {
    const { fake, h } = await run('typed words here and more');

    // The copy holds the words the save was carrying, and the record that was already saved is untouched.
    const holders = copies(fake).filter((row) => String(row.body.bareFacts).includes('typed words here'));
    expect(holders, JSON.stringify([...fake.rows.keys()])).toHaveLength(1);
    expect(String(fake.rows.get('d1')?.body.bareFacts)).toBe('their words');
    // The line the app already has for a copy is the one that names it, even though the screen moved on.
    expect(h.result.current.conflictCopyId).toBe(holders[0]?.meta.id);
    expect(translate('en', 'workspace.changed_elsewhere')).toMatch(/conflict copy/i);
    // The notice says the change was not saved, and does not deny the copy that holds the earlier words.
    expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
    expect(h.result.current.notice).not.toBe(AUTOSAVE_COPY_FAILED);
    // Nothing typed is lost: the newer words are on the screen, where the advocate left them.
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here and more');
  });

  it('names the same copy when no keystroke lands in between', async () => {
    // The plain case holds too, so the fix adds the later keystroke and changes nothing else.
    const { fake, h } = await run(null);
    const holders = copies(fake).filter((row) => String(row.body.bareFacts).includes('typed words here'));
    expect(holders).toHaveLength(1);
    expect(h.result.current.conflictCopyId).toBe(holders[0]?.meta.id);
    expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
    expect(String(h.result.current.matter.bareFacts)).toBe('typed words here');
  });

  it('claims nothing about a copy the store does not hold', async () => {
    // With no copy named by `held`, the notice is the one for a copy that could not be written.
    const fake = fakeStore([opening()]);
    let held = false;
    const h = mount({
      ...fake.store,
      replaceIf: async (id, expected, next) => {
        if (id === 'd1' && !held) {
          held = true;
          return false;
        }
        return id !== 'd1' ? false : fake.store.replaceIf(id, expected, next);
      },
      put: async () => { throw new Error('made-up store') },
      get: async (id: string) => (id === 'd1' ? fake.rows.get('d1') ?? null : null),
    } as DraftStore, opening());
    act(() => h.result.current.edit(body('typed words here')));
    await act(async () => { await h.result.current.flush(); });
    await settle();
    expect(h.result.current.conflictCopyId).toBeNull();
  });
});
