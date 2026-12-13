// What was typed or saved is always in some live record. Each wait is held by a gate, so "meanwhile" is exact.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const body = (bareFacts: string): Record<string, unknown> => ({ ...emptyMatter(), bareFacts });
const matterOf = (bareFacts: string) => ({ ...emptyMatter(), bareFacts });
type Fake = ReturnType<typeof fakeStore>;

const mount = (store: DraftStore, opening: DraftRecord) => {
  let n = 0;
  return renderHook(() => useMatterAutosave({ store, deviceId: DEVICE, draftId: 'd1', initial: opening,
    now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 }));
};
/** Another tab writes one record: its versions move and its words change. */
const elsewhere = (fake: Fake, id: string, text: string): void => {
  const cur = fake.rows.get(id) as DraftRecord;
  const seen = cur.meta.versions['device-other'] ?? 0;
  fake.rows.set(id, { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': seen + 1 } }, body: body(text) });
};
const remove = (fake: Fake, id: string): void => {
  const cur = fake.rows.get(id) as DraftRecord;
  fake.rows.set(id, { ...cur, meta: { ...cur.meta, deleted: true, versions: { ...cur.meta.versions, 'device-other': 99 } } });
};
const live = (fake: Fake): string[] => ([...fake.rows.values()] as DraftRecord[])
  .filter((row) => !row.meta.deleted).map((row) => String(row.body.bareFacts));
const conflict = async (fake: Fake, h: ReturnType<typeof mount>, mine: string, theirs: string): Promise<boolean> => {
  elsewhere(fake, 'd1', theirs);
  act(() => h.result.current.edit(matterOf(mine)));
  let stored = false;
  await act(async () => { stored = await h.result.current.flush(); });
  return stored;
};

afterEach(cleanup);

describe('a conflict copy is looked at again before the words leave the screen', () => {
  it('keeps words typed again when the first copy was changed in another tab', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    expect(await conflict(fake, h, 'arrived at noon', 'their first')).toBe(true);
    elsewhere(fake, 'copy-1', 'arrived at three');
    expect(await conflict(fake, h, 'arrived at noon', 'their second')).toBe(true);
    expect(live(fake)).toEqual(expect.arrayContaining(['arrived at noon', 'arrived at three', 'their second']));
  });

  it('makes a new copy when the copy is deleted while the draft is read again', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    let reads = 0;
    const store: DraftStore = { ...fake.store, get: async (id) => {
      const row = await fake.store.get(id);
      reads += 1;
      if (reads === 2) remove(fake, 'copy-1');
      return row;
    } };
    const h = mount(store, opening);
    expect(await conflict(fake, h, 'arrived at noon', 'theirs')).toBe(true);
    expect(live(fake)).toContain('arrived at noon');
    const row = fake.rows.get(h.result.current.conflictCopyId ?? '') as DraftRecord;
    expect(row.meta.deleted).toBe(false);
    expect(row.body.bareFacts).toBe('arrived at noon');
  });
});

describe('a newer form of the draft saved elsewhere', () => {
  const newer = (fake: Fake): void => {
    const cur = fake.rows.get('d1') as DraftRecord;
    fake.rows.set('d1', { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': 1 } },
      body: { kind: 'matter', version: 2, words: 'from a later build' } });
  };

  it('is left alone, and the unsaved words are kept in a copy', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    newer(fake);
    const before = structuredClone(fake.rows.get('d1'));
    act(() => h.result.current.edit(matterOf('typed and not saved')));
    await act(async () => { await h.result.current.flush(); });
    expect(h.result.current.unreadable).toBe(true);
    expect(fake.rows.get('d1')).toEqual(before);
    expect((fake.rows.get(h.result.current.conflictCopyId ?? '') as DraftRecord).body.bareFacts).toBe('typed and not saved');
  });

  it('does not close the editor while the copy cannot be written', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    let broken = true;
    const h = mount({ ...fake.store, put: async (row) => { if (broken) throw new Error('made-up'); return fake.store.put(row); } }, opening);
    newer(fake);
    act(() => h.result.current.edit(matterOf('typed and not saved')));
    let stored = true;
    await act(async () => { stored = await h.result.current.flush(); });
    expect(stored).toBe(false);
    expect(h.result.current.unreadable).toBe(false);
    expect(h.result.current.matter.bareFacts).toBe('typed and not saved');
    broken = false;
    await act(async () => { await h.result.current.flush(); });
    expect(live(fake)).toContain('typed and not saved');
  });
});

describe('a late answer goes to the version it was asked for', () => {
  const add = (m: ReturnType<typeof matterOf>) => ({ ...m, bareFacts: `${m.bareFacts} + answer` });

  it('to the screen while those words are there, to the copy after a conflict, nowhere when the copy is gone', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });
    expect(went).toBe('here');
    await act(async () => { await h.result.current.flush(); });
    await conflict(fake, h, 'my licence text', 'their permit text');
    expect(h.result.current.currentLine()).not.toBe(line);
    await act(async () => { went = await h.result.current.editLine(line, add); });
    expect(went).toBe('copy');
    expect(live(fake).sort()).toEqual(['my licence text + answer', 'their permit text']);
    expect(h.result.current.matter.bareFacts).toBe('their permit text');
    remove(fake, 'copy-1');
    await act(async () => { went = await h.result.current.editLine(line, add); });
    expect(went).toBe('gone');
    expect(live(fake)).toEqual(['their permit text']);
  });

  it('follows the words into the new draft after a deletion elsewhere', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    remove(fake, 'd1');
    act(() => h.result.current.edit(matterOf('mine')));
    await act(async () => { await h.result.current.flush(); });
    expect(h.result.current).toMatchObject({ movedToCopy: true });
    expect(h.result.current.recordId()).toBe('copy-1');
    await act(async () => { await h.result.current.editLine(line, add); await h.result.current.flush(); });
    expect(live(fake)).toEqual(['mine + answer']);
    expect(h.result.current.movedToCopy).toBe(true);
  });
});

describe('a reload never drops words that could not be stored', () => {
  it('keeps the screen when the write fails', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount({ ...fake.store, replaceIf: async () => { throw new Error('made-up'); } }, opening);
    act(() => h.result.current.edit(matterOf('not stored yet')));
    await act(async () => { await h.result.current.reload(); });
    expect(h.result.current.matter.bareFacts).toBe('not stored yet');
  });
});

describe('in any order of typing, saving, other tabs and failures', () => {
  it('every word reported as saved, and every word on screen when a save ends, is in a live record', async () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      let x = seed * 7919;
      const roll = (n: number): number => { x = (x * 48271) % 2147483647; return x % n; };
      const opening = record({}, body('start'));
      const fake = fakeStore([opening]);
      const promised = new Set<string>();
      let typed = 0;
      let others = 0;
      const gone = new Set<string>();
      // Typing over words that stand on screen replaces them on purpose, like every ordinary edit.
      const type = (): void => {
        const onScreen = h.result.current.matter.bareFacts;
        typed += 1;
        gone.add(onScreen);
        h.result.current.edit(matterOf(`typed ${typed}`));
      };
      // Another tab, or the advocate's own typing, comes between any two steps of a save.
      const meanwhile = (): void => {
        const ids = ([...fake.rows.values()] as DraftRecord[]).filter((row) => !row.meta.deleted).map((row) => row.meta.id);
        const id = ids[roll(Math.max(1, ids.length))];
        switch (roll(7)) {
          case 0: if (id !== undefined) {
            gone.add(String((fake.rows.get(id) as DraftRecord).body.bareFacts));   // replaced by its own reader
            others += 1; promised.add(`other ${others}`); elsewhere(fake, id, `other ${others}`);
          } break;
          case 1: if (id !== undefined && id !== 'd1') {
            gone.add(String((fake.rows.get(id) as DraftRecord).body.bareFacts)); remove(fake, id);
          } break;
          case 2: type(); break;
          default: break;
        }
      };
      const step = async <R,>(run: () => Promise<R>): Promise<R> => {
        await Promise.resolve(); meanwhile();
        if (roll(12) === 0) throw new Error('made-up');
        const out = await run(); meanwhile();
        return out;
      };
      const store: DraftStore = { ...fake.store, get: (id) => step(() => fake.store.get(id)),
        put: (row) => step(() => fake.store.put(row)), replaceIf: (id, seen, next) => step(() => fake.store.replaceIf(id, seen, next)) };
      const h = mount(store, opening);
      for (let round = 0; round < 6; round += 1) {
        act(type);
        let stored = false;
        await act(async () => { stored = await h.result.current.flush(); });
        const screen = h.result.current.matter.bareFacts;
        // What another tab replaced or deleted on purpose is that tab's decision; everything else must be there.
        const now = live(fake);
        if (stored && !gone.has(screen)) expect({ seed, round, screen, now }).toMatchObject({ now: expect.arrayContaining([screen]) });
        const latest = `typed ${typed}`;
        if (!gone.has(latest)) expect(now.includes(latest) || screen === latest, `seed ${seed} round ${round}: ${latest} in ${now.join(' | ')} on screen ${screen}`).toBe(true);
        for (const text of promised) if (!gone.has(text)) expect(now, `seed ${seed} round ${round}`).toContain(text);
        expect(now.length, `seed ${seed} round ${round}: no row of copies`).toBeLessThan(40);
      }
      h.unmount();
    }
  }, 30_000);
});

describe('nothing fits between the last look at a copy and the new words on screen', () => {
  it.each(Array.from({ length: 16 }, (_, turns) => turns))('words that arrive %i turns after the last look are stored', async (turns) => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    let h: ReturnType<typeof mount> | null = null;
    let done = false;
    const store: DraftStore = { ...fake.store, get: (id) => {
      const answer = fake.store.get(id);
      if (id === 'copy-1' && !done) {
        done = true;
        void (async () => {
          await answer;
          for (let i = 0; i < turns; i += 1) await Promise.resolve();
          h?.result.current.editWith((now) => ({ ...now, bareFacts: `${now.bareFacts} WORDX` }));
        })();
      }
      return answer;
    } };
    h = mount(store, opening);
    expect(await conflict(fake, h, 'mine', 'theirs')).toBe(true);
    await act(async () => { await h?.result.current.flush(); });
    expect(live(fake).some((text) => text.includes('WORDX'))).toBe(true);
    expect(live(fake).some((text) => text.startsWith('mine'))).toBe(true);
  });
});

describe('a late answer after the typing was taken back', () => {
  it('is not put under words another tab wrote', async () => {
    const opening = record({}, body('refuse the licence'));
    const fake = fakeStore([opening]);
    let held: (() => void) | null = null;
    const store: DraftStore = { ...fake.store, replaceIf: async (id, versions, next) => {
      await new Promise<void>((go) => { held = go; });
      return fake.store.replaceIf(id, versions, next);
    } };
    const h = mount(store, opening);
    const line = h.result.current.currentLine();
    act(() => h.result.current.edit(matterOf('refuse the licence, typed')));
    let saving: Promise<boolean> | null = null;
    await act(async () => { saving = h.result.current.flush(); await Promise.resolve(); await Promise.resolve(); });
    elsewhere(fake, 'd1', 'reduce the fee');
    act(() => h.result.current.edit(matterOf('refuse the licence')));
    await act(async () => { held?.(); await saving; });
    expect(h.result.current.matter.bareFacts).toBe('reduce the fee');
    let where = '';
    await act(async () => { where = await h.result.current.editLine(line, (m) => ({ ...m, bareFacts: `${m.bareFacts} + answer` })); });
    expect(where).toBe('gone');
    expect(live(fake).some((text) => text.includes('answer'))).toBe(false);
  });
});
