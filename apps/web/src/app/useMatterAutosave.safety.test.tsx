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
    return { went, matter: h.result.current.matter };
  };

  it.each([
    ['a case detail', { caseDetails: { ...emptyMatter().caseDetails, advocateName: 'Invented Counsel' } }],
    ['the hearing diary', { diary: [{ id: 'e1', hearingDate: '2026-04-02', orderNote: 'Invented order.', nextDate: null,
      courtOrJudge: '', toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: null }] }],
    ['the page settings', { pageSettings: { kind: 'arzi-draft-page', version: 1, setId: 'set-1',
      setName: 'Invented Forum Pages' } }],
    ['the paper choices', { paperChoices: { dateStyle: 'dmy_words' } }],
    ['the filing checks', { filingChecks: ['signed_by_advocate'] }],
    ['the stay title override', { stayTitle: { kind: 'arzi-stay-title', version: 1, lines: ['Invented Court', 'In re:'] } }],
  ])('is still added when only %s was changed there', async (_name, change) => {
    const { went, matter } = await takeUp(change);
    expect(went).toBe('here');
    expect(matter.bareFacts).toBe('start + answer');
    expect(matter).toMatchObject(change);
  });

  it.each(['bareFacts', 'orderText', 'facts', 'chronology', 'parties', 'sections', 'questions', 'authorities', 'annexures',
    'draftLanguage'])('is not added when %s was changed there, with a case detail beside it', async (key) => {
    const value = key === 'sections' ? { facts: { status: 'stale', revisions: [], currentRev: 0 } }
      : key === 'bareFacts' || key === 'orderText' ? 'their words' : key === 'draftLanguage' ? 'hi' : [{ id: 'x1', text: 'their words' }];
    const { went } = await takeUp({ [key]: value,
      caseDetails: { ...emptyMatter().caseDetails, advocateName: 'Invented Counsel' } });
    expect(went).toBe('gone');
  });
});
