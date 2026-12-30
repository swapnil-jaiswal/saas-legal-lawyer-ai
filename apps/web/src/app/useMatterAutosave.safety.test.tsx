// What was typed or saved is always in some live record. Each wait is held by a gate, so "meanwhile" is exact.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { BODY_CHANGE, useMatterAutosave } from './useMatterAutosave';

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

// Point 1: the answer was made from the words of the copy as this tab wrote them. Once another editor has changed
// that copy, those words may be gone (an amount corrected in the copy, and the answer still speaks of the old one),
// so the copy is left exactly as it is and the answer is written nowhere.
describe('a late answer into a copy another editor changed', () => {
  const add = (m: ReturnType<typeof matterOf>) => ({ ...m, bareFacts: `${m.bareFacts} + answer` });
  const second = (m: ReturnType<typeof matterOf>) => ({ ...m, bareFacts: `${m.bareFacts} + again` });

  it('writes nothing into a copy that was changed after this tab made it', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    expect(await conflict(fake, h, 'the fee is 700', 'their permit text')).toBe(true);
    expect(h.result.current.currentLine()).not.toBe(line);
    // The copy is opened in another editor and its amount is corrected.
    elsewhere(fake, 'copy-1', 'the fee is 70');
    const before = structuredClone(fake.rows.get('copy-1'));

    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });

    expect(went).toBe('gone');
    // The copy is byte for byte what the other editor left, so the answer never rests on words that are gone.
    expect(fake.rows.get('copy-1')).toEqual(before);
    expect(live(fake)).not.toContain('the fee is 700 + answer');
    expect(live(fake)).toContain('the fee is 70');
  });

  it('merges nothing when the copy moves between the look and the write, and reads it again first', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    let moved = false;
    // The store accepts the write only if the copy is still this tab's: another editor's save lands first here.
    // The liveness write of a copy carries the words already stored; only a write that carries new words is moved on.
    const store: DraftStore = { ...fake.store, replaceIf: async (id, expected, next) => {
      const cur = fake.rows.get(id) as DraftRecord | undefined;
      const carriesNewWords = id !== 'd1' && cur !== undefined
        && String(next.body.bareFacts) !== String(cur.body.bareFacts);
      if (carriesNewWords && !moved) {
        moved = true;
        elsewhere(fake, id, 'the fee is 70');
        return false;
      }
      return fake.store.replaceIf(id, expected, next);
    } };
    const h = mount(store, opening);
    const line = h.result.current.currentLine();
    expect(await conflict(fake, h, 'the fee is 700', 'their permit text')).toBe(true);

    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });

    expect(went).toBe('gone');
    expect(live(fake)).toContain('the fee is 70');
    expect(live(fake).some((text) => text.includes('answer'))).toBe(false);
    // Never merged: the other editor's corrected copy keeps its own words and nothing else.
    expect(String((fake.rows.get('copy-1') as DraftRecord).body.bareFacts)).toBe('the fee is 70');
  });

  it('still lands in the copy this tab wrote itself, also on a second answer', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    expect(await conflict(fake, h, 'the fee is 700', 'their permit text')).toBe(true);

    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });
    expect(went).toBe('copy');
    await act(async () => { went = await h.result.current.editLine(line, second); });
    expect(went).toBe('copy');

    expect(live(fake)).toContain('the fee is 700 + answer + again');
    expect(String((fake.rows.get('d1') as DraftRecord).body.bareFacts)).toBe('their permit text');
  });

  it('refuses a copy whose words are the same but whose record moved, because its inputs are not known here',
    async () => {
      const opening = record({}, body('start'));
      const fake = fakeStore([opening]);
      const h = mount(fake.store, opening);
      const line = h.result.current.currentLine();
      expect(await conflict(fake, h, 'the fee is 700', 'their permit text')).toBe(true);
      // Another editor saves the same words again, after reading them without this tab's look: the record is no
      // longer the one this tab wrote, so nothing here can say the words are still the ones the answer was made from.
      elsewhere(fake, 'copy-1', 'the fee is 700');

      let went = '';
      await act(async () => { went = await h.result.current.editLine(line, add); });

      expect(went).toBe('gone');
      expect(live(fake).some((text) => text.includes('answer'))).toBe(false);
      expect(live(fake)).toEqual(expect.arrayContaining(['the fee is 700', 'their permit text']));
    });
});

// Point 3: flush answers true only when a live record holds the words. The last look cannot be one step with the
// words going on screen without a lock, so the words are written once more under the versions just read, and that
// conditional write is the proof. A copy deleted under it is replaced, never reported as stored.
describe('a copy deleted between the last look and the words on screen', () => {
  it('does not report the words as stored while no live record holds them', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    // The last look captures the copy live, and the copy is tombstoned in another tab before that snapshot returns.
    const store: DraftStore = { ...fake.store, get: async (id) => {
      const row = await fake.store.get(id);
      if (id === 'copy-1' && row !== null) remove(fake, id);
      return row;
    } };
    const h = mount(store, opening);

    expect(await conflict(fake, h, 'mine', 'theirs')).toBe(true);

    expect(live(fake)).toContain('mine');
    const row = fake.rows.get(h.result.current.conflictCopyId ?? '') as DraftRecord;
    expect(row.meta.deleted).toBe(false);
    expect(String(row.body.bareFacts)).toBe('mine');
  });

  it('writes the words again at the next save when the copy the editor sits on is deleted elsewhere', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    remove(fake, 'd1');
    act(() => h.result.current.edit(matterOf('mine')));
    await act(async () => { await h.result.current.flush(); });
    expect(h.result.current.recordId()).toBe('copy-1');
    // The copy the editor went on with is deleted in another tab.
    remove(fake, 'copy-1');
    act(() => h.result.current.edit(matterOf('mine, and more')));
    expect(await act(async () => h.result.current.flush())).toBe(true);

    expect(live(fake)).toContain('mine, and more');
    const row = fake.rows.get(h.result.current.recordId()) as DraftRecord;
    expect(row.meta.deleted).toBe(false);
  });
});

describe('the proof write, in both directions', () => {
  const add = (m: ReturnType<typeof matterOf>) => ({ ...m, bareFacts: `${m.bareFacts} + answer` });

  it('keeps words typed while the proof write waits on screen, and stores them', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    let open: (() => void) | null = null;
    let gated = false;
    // The proof write of the copy waits here, so the advocate's next keystroke lands in the middle of it.
    const store: DraftStore = { ...fake.store, replaceIf: async (id, expected, next) => {
      if (id === 'copy-1' && !gated) {
        gated = true;
        await new Promise<void>((go) => { open = go; });
      }
      return fake.store.replaceIf(id, expected, next);
    } };
    const h = mount(store, opening);
    elsewhere(fake, 'd1', 'theirs');
    act(() => h.result.current.edit(matterOf('mine')));
    let saving: Promise<boolean> | null = null;
    await act(async () => { saving = h.result.current.flush(); });
    for (let turn = 0; turn < 20 && open === null; turn += 1) {
      await act(async () => { await Promise.resolve(); });
    }
    expect(open).not.toBeNull();
    expect(h.result.current.matter.bareFacts).toBe('mine');
    act(() => h.result.current.edit(matterOf('mine, typed during the proof write')));
    await act(async () => {
      (open as unknown as () => void)();
      await saving;
    });

    // The words typed during the proof write are stored in the copy, which is this editor's version; the record
    // that was already saved keeps its own words, and the editor goes on with those.
    expect(live(fake)).toContain('mine, typed during the proof write');
    expect(live(fake)).toContain('theirs');
    expect(h.result.current.matter.bareFacts).toBe('theirs');
  });

  it('makes one copy, not a row of them, when the store refuses every write to a copy', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const store: DraftStore = { ...fake.store, replaceIf: async (id, expected, next) =>
      (id === 'd1' ? fake.store.replaceIf(id, expected, next) : false) };
    const h = mount(store, opening);

    expect(await conflict(fake, h, 'mine', 'theirs')).toBe(false);

    // One copy holds the words, and the store's refusal did not leave a row of them behind.
    expect([...fake.rows.keys()].sort()).toEqual(['copy-1', 'd1']);
    expect(String((fake.rows.get('copy-1') as DraftRecord).body.bareFacts)).toBe('mine');
    expect(h.result.current.matter.bareFacts).toBe('mine');
    expect(h.result.current.notice).not.toBeNull();
  });

  it('does not write the answer anywhere when the copy it was asked for holds another editor\'s words', async () => {
    // The same rule read from the other side: an answer asked for a line whose copy is gone stays unwritten, and a
    // copy made later for the same words is a new record that no older answer may be written into.
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    expect(await conflict(fake, h, 'mine', 'theirs')).toBe(true);
    remove(fake, 'copy-1');
    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });
    expect(went).toBe('gone');
    expect(live(fake)).toEqual(['theirs']);
  });
});

describe('a late answer after another tab saved', () => {
  const add = (m: ReturnType<typeof matterOf>) => ({ ...m, bareFacts: `${m.bareFacts} + answer` });
  const takeUp = async (change: Record<string, unknown>) => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    const line = h.result.current.currentLine();
    const cur = fake.rows.get(opening.meta.id) as DraftRecord;
    fake.rows.set(cur.meta.id, { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': 1 } },
      body: { ...cur.body, ...change } });
    await act(async () => { await h.result.current.reload(); });
    let went = '';
    await act(async () => { went = await h.result.current.editLine(line, add); });
    return { went, matter: h.result.current.matter, unreadable: h.result.current.unreadable };
  };
  const hash = (letter: string) => letter.repeat(64);

  // One valid stored change for every field that cannot change the words a section answer was written from.
  const SETTINGS: [string, Record<string, unknown>][] = [
    ['entryMode', { entryMode: 'full_form' }],
    ['caseDetails', { caseDetails: { court: 'Invented District Court', advocateName: 'Invented Counsel' } }],
    ['diary', { diary: [{ id: 'e1', hearingDate: '2026-04-02', orderNote: 'Invented order.', nextDate: null,
      courtOrJudge: '', toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: null }] }],
    ['pageSettings', { pageSettings: { kind: 'arzi-draft-page', version: 1, setId: 'set-1',
      setName: 'Invented Forum Pages' } }],
    ['paperChoices', { paperChoices: { dateStyle: 'dmy_words' } }],
    ['filingChecks', { filingChecks: ['signed_by_advocate'] }],
    ['stayFilingChecks', { stayFilingChecks: ['signed_by_advocate'] }],
    ['stayTitle', { stayTitle: { kind: 'arzi-stay-title', version: 1, lines: ['Invented Court', 'In re:'] } }],
    ['fieldValues', { fieldValues: { courtFee: 'Invented amount' } }],
    ['confirmations', { confirmations: [{ id: 'c1', authorityId: 'au1', passageId: 'p1', paragraphId: 'para1',
      passageHash: hash('a') }] }],
    ['earlierProceedingRefs', { earlierProceedingRefs: ['Invented Earlier Case No. 12'] }],
    ['selfChecks', { selfChecks: [{ key: 'p1', paragraphId: 'p1', citationHash: hash('a'),
      paragraphHash: hash('b'), propositionHash: hash('c'), where: 'book', reference: 'Invented Law Book',
      checkedOn: '2026-01-02', affirmed: true, recordedAt: NOW }] }],
    ['leftOutDetails', { leftOutDetails: [{ key: 'd1', fingerprint: 'fp1' }] }],
    ['readings', { readings: [{ id: 'r1' }] }],
    ['referencePapers', { referencePapers: [{ name: 'invented.pdf' }] }],
    ['caseLink', { caseLink: { root: 'd1', sourceDraftId: 'd0' } }],
    ['groundsNumbering', { groundsNumbering: 'roman' }],
    ['annexureNumberUsed', { annexureNumberUsed: 3 }],
    ['annexureRecords', { annexureRecords: { kind: 'arzi-annexure-records', version: 1, byId: {} } }],
    ['annexureDismissed', { annexureDismissed: { kind: 'arzi-annexure-dismissed', version: 1, ids: ['a1'] } }],
    ['notesLeftBeforeDownload', { notesLeftBeforeDownload: [{ id: 'n1' }] }],
    ['citationQuotationFindings', { citationQuotationFindings: [{ id: 'q1' }] }],
    ['caseRegister', { caseRegister: { version: 1, state: 'in', links: [] } }],
    ['groundsNumbering', { groundsNumbering: 'roman' }],
    ['pdf-filing', { 'pdf-filing': { kind: 'arzi-pdf-filing', version: 1 } }],
    // Fields added to the body by this branch, each a setting in BODY_CHANGE (useMatterAutosave.ts).
    ['myDetailsFields', { myDetailsFields: ['advocateName'] }],
    ['sample', { sample: true }],
    ['paperLayout', { paperLayout: 2 }],
  ];

  // One valid stored change for every field that can change the words a section answer was written from.
  const ANSWER_INPUTS: [string, Record<string, unknown>][] = [
    ['applicationSides', { applicationSides: 'applicant' }],
    ['templateId', { templateId: 'invented-court' }],
    ['impugnedOrder', { impugnedOrder: { text: 'Invented order text', date: null, authority: 'Invented Authority',
      reference: 'Invented Reference' } }],
    ['bareFacts', { bareFacts: 'their facts' }],
    ['reliefSought', { reliefSought: 'Invented relief' }],
    ['stay', { stay: { sought: true, interimRelief: 'Invented interim relief' } }],
    ['parties', { parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Invented Party', aliases: [],
      description: '' }] }],
    ['facts', { facts: [{ id: 'f1', text: 'Invented fact', source: 'advocate', status: 'confirmed', quote: null,
      createdAt: NOW }] }],
    ['chronology', { chronology: [{ id: 'c1', date: null, dateText: '', event: 'Invented event', factIds: [],
      annexureId: null, quote: null, status: 'confirmed' }] }],
    ['annexures', { annexures: [{ id: 'a1', label: 'Annexure A-1', description: 'Invented description', date: null,
      attached: false, scanned: false }] }],
    ['interview', { interview: [{ key: 'urgency', answer: 'Invented answer', notApplicable: false,
      answeredAt: NOW }] }],
    ['authorities', { authorities: [{ authority: { id: 'au1', title: 'Invented', citation: 'Invented' },
      passages: [] }] }],
    ['docTypeId', { docTypeId: 'first_appeal' }],
    ['dateValues', { dateValues: { decree_date: '2026-01-05' } }],
    ['draftLanguage', { draftLanguage: 'hi' }],
    ['draftNumerals', { draftNumerals: 'devanagari' }],
    ['docAnswers', { docAnswers: { contains_doubt: true } }],
    ['oneBasis', { oneBasis: 'records' }],
  ];

  it.each(SETTINGS)('is still added when only the setting %s was changed there', async (name, change) => {
    expect(BODY_CHANGE[name as keyof typeof BODY_CHANGE]).toBe('setting');
    const { went, matter, unreadable } = await takeUp(change);
    expect(unreadable).toBe(false);
    expect(went).toBe('here');
    expect(matter.bareFacts).toBe('start + answer');
    expect(matter).toMatchObject(change);
  });

  it.each(ANSWER_INPUTS)('is not added when the answer input %s was changed there', async (name, change) => {
    expect(BODY_CHANGE[name as keyof typeof BODY_CHANGE]).toBe('answer');
    const { went, unreadable } = await takeUp(change);
    expect(unreadable).toBe(false);
    expect(went).toBe('gone');
  });

  it.each(['sections', 'questions'])('is not added when %s changed in a way onlyDrafted does not allow', async (name) => {
    expect(BODY_CHANGE[name as keyof typeof BODY_CHANGE]).toBe('drafted');
    const change = name === 'sections'
      ? { sections: { facts: { status: 'stale', revisions: [], currentRev: 0 } } }
      : { questions: [{ id: 'q1', origin: 'model', sectionId: null, text: 'Their question?', factKey: null,
        status: 'open', answer: null, createdAt: NOW, answeredAt: null }] };
    const { went, unreadable } = await takeUp(change);
    expect(unreadable).toBe(false);
    expect(went).toBe('gone');
  });

  it.each([['kind', { kind: 'other' }], ['version', { version: 2 }]])(
    'is not added when %s was changed there: the body is unreadable and never taken up', async (name, change) => {
    expect(BODY_CHANGE[name as keyof typeof BODY_CHANGE]).toBe('answer');
    const { went, unreadable } = await takeUp(change);
    expect(unreadable).toBe(true);
    expect(went).toBe('gone');
  });

  it('refuses an unknown extension field, and every field of the body has one decision and one checked change', async () => {
    const unknown = await takeUp({ anUnknownField: 'their words' });
    expect(unknown.went).toBe('gone');
    const tested = new Set([...SETTINGS, ...ANSWER_INPUTS].map(([name]) => name));
    const extra = ['kind', 'version', 'sections', 'questions'];
    expect([...Object.keys(BODY_CHANGE)].sort()).toEqual([...tested, ...extra].sort());
    expect(Object.keys(BODY_CHANGE).filter((key) => !tested.has(key) && !extra.includes(key))).toEqual([]);
  });
});

describe('a draft-wide basis through save, reload and save again', () => {
  it('is kept, with no conflict copy', async () => {
    const opening = record({}, { ...emptyMatter(), oneBasis: 'records' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    act(() => h.result.current.edit({ ...emptyMatter(), oneBasis: 'personal_knowledge' }));
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });
    await act(async () => { await h.result.current.reload(); });
    expect(h.result.current.matter.oneBasis).toBe('personal_knowledge');
    act(() => h.result.current.edit({ ...emptyMatter(), oneBasis: 'legal_advice' }));
    await act(async () => { expect(await h.result.current.flush()).toBe(true); });
    expect(h.result.current.conflictCopyId).toBeNull();
    expect((fake.rows.get('d1') as DraftRecord).body.oneBasis).toBe('legal_advice');
    expect([...fake.rows.keys()]).toEqual(['d1']);
  });
});
