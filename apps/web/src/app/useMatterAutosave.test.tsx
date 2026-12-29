// Autosave hook: a keystroke typed while a save waits is never replaced by the older snapshot, flush() answers
// whether the newest text is stored, and an unreadable stored body is never opened, changed or written over.
// Waits inside a save are held with controlled promises, never with timers, so "while the call runs" is exact.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftMeta, DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptyMatter(), ...over });
const matterOf = (over: Record<string, unknown> = {}) => ({ ...emptyMatter(), ...over });
const initial = (over: Record<string, unknown> = {}): DraftRecord => record({}, body(over));

type Store = ReturnType<typeof fakeStore>['store'];

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

type Op = 'get' | 'put' | 'replaceIf';

/** A store whose next `op` calls wait on a gate the test opens. The call itself runs when the gate opens. */
const gated = (inner: Store) => {
  const gates: Record<Op, Promise<void>[]> = { get: [], put: [], replaceIf: [] };
  const hold = (op: Op) => {
    const gate = deferred();
    gates[op].push(gate.promise);
    return gate;
  };
  const store: Store = {
    ...inner,
    get: vi.fn(async (id: string) => {
      const gate = gates.get.shift();
      if (gate !== undefined) await gate;
      return inner.get(id);
    }),
    put: vi.fn(async (r: DraftRecord) => {
      const gate = gates.put.shift();
      if (gate !== undefined) await gate;
      return inner.put(r);
    }),
    replaceIf: vi.fn(async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
      const gate = gates.replaceIf.shift();
      if (gate !== undefined) await gate;
      return inner.replaceIf(id, expected, next);
    }),
  };
  return { store, hold };
};

const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';

const mount = (store: DraftStore, opening: DraftRecord,
  extra: { retryMs?: number; onSaved?: (r: DraftRecord) => void; newId?: () => string } = {}) =>
  renderHook(() =>
    useMatterAutosave({
      store,
      deviceId: DEVICE,
      draftId: 'd1',
      initial: opening,
      now: NOW_FN,
      newId: NEW_ID,
      ...extra,
    }),
  );

/** Lets a save reach its held wait. */
const tick = () => act(async () => {
  await Promise.resolve();
  await Promise.resolve();
});

/** Another tab writes: the versions move, the body may change. */
const elsewhere = (rows: Map<string, DraftRecord>, next: { body?: Record<string, unknown>; title?: string }) => {
  const cur = rows.get('d1') as DraftRecord;
  const meta: DraftMeta = { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': 1 } };
  rows.set('d1', { ...cur, meta: next.title === undefined ? meta : { ...meta, title: next.title },
    body: next.body ?? cur.body });
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a keystroke typed while a save waits', () => {
  it('is written after a successful write instead of the older snapshot', async () => {
    const fake = fakeStore([initial({ bareFacts: '' })]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'older' })));
    const gate = hold('replaceIf');
    const flushed = h.result.current.flush();
    await tick();
    act(() => h.result.current.edit(matterOf({ bareFacts: 'older, then newer' })));
    gate.resolve();
    const stored = await act(async () => flushed);

    expect(stored).toBe(true);
    expect(h.result.current.matter.bareFacts).toBe('older, then newer');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('older, then newer');
  });

  it('is kept when the conflict copy is being written', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const gate = hold('put');
    const flushed = h.result.current.flush();
    await tick();
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine, and more' })));
    gate.resolve();
    const stored = await act(async () => flushed);

    expect(stored).toBe(true);
    // The keystrokes belong to the editor's own version, so they are in the copy; the saved record keeps its own
    // text and the editor goes on with it.
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('mine, and more');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
    expect(h.result.current.matter.bareFacts).toBe('written elsewhere');
  });

  it('is kept when it comes while the saved record is read again after the copy', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const put = hold('put');
    const flushed = h.result.current.flush();
    await tick();
    const again = hold('get');
    put.resolve();
    await tick();
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine, and the last words' })));
    again.resolve();
    await act(async () => { await flushed; });

    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies.map((copy) => copy.body.bareFacts)).toEqual(['mine, and the last words']);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
  });

  it('is never replaced by the older snapshot a refused save carries', async () => {
    const fake = fakeStore([initial({ bareFacts: '' })]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'start A' })));
    const gate = hold('replaceIf');
    const flushed = h.result.current.flush();
    await tick();

    // The versions move elsewhere while the write waits, and the advocate keeps typing.
    elsewhere(fake.rows, { title: 'Renamed in another tab' });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'start A B' })));

    gate.resolve();
    await act(async () => {
      await flushed;
    });

    expect(h.result.current.matter.bareFacts).toBe('start A B');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('start A B');
  });

  it('is kept when the re-read before a decision is slow', async () => {
    const fake = fakeStore([initial({ bareFacts: '' })]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'first' })));
    const write = hold('replaceIf');
    const flushed = h.result.current.flush();
    await tick();
    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    write.resolve();
    const read = hold('get');
    await tick();

    // Typed while the re-read waits: the newer body is on screen, the older one is being decided about.
    act(() => h.result.current.edit(matterOf({ bareFacts: 'first, then second' })));
    read.resolve();
    await act(async () => {
      await flushed;
    });

    // The record written elsewhere keeps its text; the text typed here, including the later keystroke, is the copy.
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('first, then second');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
    expect(h.result.current.matter.bareFacts).toBe('written elsewhere');
  });
});

describe('the record that was already saved', () => {
  it('is left as it is when both editors changed the same field, and the editor’s version becomes the one copy', async () => {
    // The reviewer's case: one editor saved the Tuesday wording, the other saved the "by hand" wording from an
    // older base. The saved record must keep its text and the editor's text must be the conflict copy.
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'The notice was delivered on Tuesday' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'The notice was delivered by hand' })));
    const stored = await act(async () => h.result.current.flush());
    expect(stored).toBe(true);

    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('The notice was delivered on Tuesday');
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('The notice was delivered by hand');
    // The advocate is on the saved record and is told which text is which.
    expect(h.result.current.matter.bareFacts).toBe('The notice was delivered on Tuesday');
    expect(h.result.current.conflictCopyId).toBe('copy-1');
  });

  it('writes nothing over the saved record when the copy cannot be written, and keeps the text pending', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'The notice was delivered on Tuesday' }) });
    fake.store.put.mockRejectedValueOnce(new Error('the store is full'));
    act(() => h.result.current.edit(matterOf({ bareFacts: 'The notice was delivered by hand' })));
    const stored = await act(async () => h.result.current.flush());

    expect(stored).toBe(false);
    // Nothing was overwritten, the editor stays open with its own text and says what went wrong.
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('The notice was delivered on Tuesday');
    expect(fake.rows.size).toBe(1);
    expect(h.result.current.matter.bareFacts).toBe('The notice was delivered by hand');
    expect(h.result.current.notice).not.toBeNull();

    // The next try writes the copy and still leaves the saved record exactly as it was.
    expect(await act(async () => h.result.current.flush())).toBe(true);
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('The notice was delivered by hand');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('The notice was delivered on Tuesday');
    expect(h.result.current.matter.bareFacts).toBe('The notice was delivered on Tuesday');
  });

  it('follows a third save that lands while the copy is written', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, opening);

    const first = body({ bareFacts: 'written elsewhere' });
    fake.rows.set('d1', { ...opening, meta: { ...opening.meta, versions: { ...opening.meta.versions, other: 1 } }, body: first });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const gate = hold('put');
    const flushed = h.result.current.flush();
    await tick();

    // A third save lands on the draft while the copy is being written.
    fake.rows.set('d1', { ...opening, meta: { ...opening.meta, versions: { ...opening.meta.versions, other: 2 } },
      body: body({ bareFacts: 'a third save' }) });
    gate.resolve();
    expect(await act(async () => flushed)).toBe(true);

    // The third save is in the record, the editor's version is the one copy, and the editor shows the newest text.
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('a third save');
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('mine');
    expect(h.result.current.matter.bareFacts).toBe('a third save');
  });

  it('keeps the meta-only case as it is today: the edit is written, with no copy', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { title: 'Renamed in another tab' });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed while the other tab renamed' })));
    expect(await act(async () => h.result.current.flush())).toBe(true);

    expect(fake.rows.size).toBe(1);
    const main = fake.rows.get('d1') as DraftRecord;
    expect(main.body.bareFacts).toBe('typed while the other tab renamed');
    expect(main.meta.title).toBe('Renamed in another tab');
    expect(h.result.current.conflictCopyId).toBeNull();
  });

  it('makes one copy for one conflict, however often the same text is saved again', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect(fake.rows.size).toBe(2);

    // Nothing pending: a second flush writes nothing at all.
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect(fake.rows.size).toBe(2);

    // The same text typed again meets the same divergence: the copy that already holds it is used, never a second.
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect(fake.rows.size).toBe(2);
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect(fake.rows.size).toBe(2);
  });

  it('keeps the editor’s text as a new draft when the draft was deleted elsewhere', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    const tomb = { ...opening, meta: { ...opening.meta, deleted: true,
      versions: { ...opening.meta.versions, other: 1 } } };
    fake.rows.set('d1', tomb);
    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed before the deletion arrived' })));
    expect(await act(async () => h.result.current.flush())).toBe(true);

    // The tombstone is untouched and the editor's text is a new draft, which the editor now sits on.
    expect(fake.rows.get('d1')).toEqual(tomb);
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies).toHaveLength(1);
    expect(copies[0]?.body.bareFacts).toBe('typed before the deletion arrived');
    expect(copies[0]?.meta.deleted).toBe(false);
    expect(h.result.current.matter.bareFacts).toBe('typed before the deletion arrived');
    expect(h.result.current.notice).toMatch(/no longer|deleted/);

    // Typing goes on into that copy: one draft, never a second, and the tombstone is never written to.
    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed before the deletion arrived, and after' })));
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect(fake.rows.size).toBe(2);
    expect(fake.rows.get('d1')).toEqual(tomb);
    const copy = [...fake.rows.values()].find((r) => r.meta.id !== 'd1') as DraftRecord;
    expect(copy.body.bareFacts).toBe('typed before the deletion arrived, and after');
  });
});

describe('flush', () => {
  it('answers false for a rejected write and keeps it pending', async () => {
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'not stored yet' })));
    expect(await h.result.current.flush()).toBe(false);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('');

    // The next flush tries the same text again and stores it.
    expect(await h.result.current.flush()).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('not stored yet');
  });

  it('answers false for a refused write that could not be rebound', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, opening);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const gate = hold('replaceIf');
    const flushed = h.result.current.flush();
    await tick();
    // The other tab writes a body this build cannot read: nothing may be written over it.
    fake.rows.set('d1', { ...opening, meta: { ...opening.meta, versions: { ...opening.meta.versions, 'device-other': 1 } },
      body: { kind: 'matter', version: 2 } });
    gate.resolve();
    await act(async () => {
      await flushed;
    });

    expect(h.result.current.unreadable).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body).toEqual({ kind: 'matter', version: 2 });
  });

  it('tries a rejected write again after a short wait', async () => {
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, { retryMs: 5 });

    act(() => h.result.current.edit(matterOf({ bareFacts: 'retried by itself' })));
    expect(await h.result.current.flush()).toBe(false);
    // No keystroke and no second flush: the hook tries again by itself after the short wait.
    await waitFor(() => expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('retried by itself'), { timeout: 1000 });
    expect(await h.result.current.flush()).toBe(true);
  });

  it('tries a rejected write again at the next edit', async () => {
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'lost?' })));
    expect(await h.result.current.flush()).toBe(false);
    act(() => h.result.current.edit(matterOf({ bareFacts: 'lost? no' })));
    expect(await h.result.current.flush()).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('lost? no');
  });
});

describe('an unreadable stored body', () => {
  it('is never opened as a blank form and never written over', async () => {
    const stored = record({}, { kind: 'matter', version: 2, surveyNote: 'written by a newer build' });
    const fake = fakeStore([stored]);
    const h = mount(fake.store, stored);

    expect(h.result.current.unreadable).toBe(true);
    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed anyway' })));
    expect(await h.result.current.flush()).toBe(true);

    expect(fake.store.replaceIf).not.toHaveBeenCalled();
    expect(fake.store.put).not.toHaveBeenCalled();
    expect(fake.rows.get('d1')).toEqual(stored);
    expect(h.result.current.matter.bareFacts).toBe('');
  });

  it('never opens a body that is not an object', async () => {
    const stored = record({}, { kind: 'matter', version: 1, bareFacts: 42 });
    const h = mount(fakeStore([stored]).store, stored);
    expect(h.result.current.unreadable).toBe(true);
  });

  it('keeps an unknown extension field of a readable body through a save', async () => {
    const stored = record({}, { ...emptyMatter(), bareFacts: '', surveyNote: 'kept as it was' });
    const fake = fakeStore([stored]);
    const h = mount(fake.store, stored);

    expect(h.result.current.unreadable).toBe(false);
    act(() => h.result.current.edit(matterOf({ bareFacts: 'a new fact', surveyNote: 'kept as it was' })));
    expect(await h.result.current.flush()).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.surveyNote).toBe('kept as it was');
  });
});

describe('a conflict copy', () => {
  it('holds the editor’s text, while the main record keeps the text that was already saved', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const stored = await act(async () => h.result.current.flush());
    expect(stored).toBe(true);

    // One copy holds the typed text, and the main record still holds what the other tab saved, unchanged.
    expect(fake.rows.size).toBe(2);
    const copy = [...fake.rows.values()].find((r) => r.meta.id !== 'd1') as DraftRecord;
    expect(copy.body.bareFacts).toBe('mine');
    expect(copy.meta.title).toContain('conflict copy');
    expect(copy.meta.conflictOf).toBe('d1');
    // The copy carries a next-step summary of its own (gf77 point 2), read from the words it holds.
    expect(copy.meta.nextSummary?.key.startsWith('next_step.')).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
    expect(h.result.current.conflictCopyId).toBe('copy-1');
    expect(h.result.current.matter.bareFacts).toBe('written elsewhere');
  });
});

describe('the five-second limit', () => {
  it('writes while typing never stops', async () => {
    vi.useFakeTimers();
    const fake = fakeStore([initial({ bareFacts: '' })]);
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);

    // A keystroke every 900 ms: the one-second idle timer never runs, so only the limit can write.
    const typed: string[] = [];
    const type = async (text: string) => {
      typed.push(text);
      act(() => h.result.current.edit(matterOf({ bareFacts: text })));
      await act(async () => {
        vi.advanceTimersByTime(900);
      });
    };
    for (let i = 0; i < 13; i += 1) await type(`keystroke ${i}`);

    const writes = fake.store.replaceIf.mock.calls;
    expect(writes).toHaveLength(2);
    // Each write carries the newest text at its moment, five seconds after the one before.
    expect((writes[0]?.[2] as DraftRecord).body.bareFacts).toBe(typed[5]);
    expect((writes[1]?.[2] as DraftRecord).body.bareFacts).toBe(typed[11]);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe(typed[11]);
  });
});

// A model of two tabs on one draft, with random orders of edits, saves, remote saves and failures. Seeded and with
// no dependency, so a failure repeats word for word. Each tab only ever appends to the text it shows, so no word is
// deleted on purpose: every word that was ever typed, and every text a save reported as stored, must still be in some
// record at the end. That is the whole rule of this piece, checked over many orders instead of one.
describe('a model of two tabs, random orders', () => {
  /** A seeded generator: the same seed replays the same play. */
  const seeded = (seed: number) => {
    let state = seed;
    return (): number => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
  };
  const words = (text: unknown): string[] => String(text ?? '').split(' ').filter((w) => w !== '');

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('keeps every word it ever reported as saved, seed %i', async (seed) => {
    const random = seeded(seed);
    const pick = (n: number): number => Math.floor(random() * n);
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    // Faults are counted, not queued by the mock, so a fault a save never needed cannot leak into a later save.
    let fault: 'put' | 'replaceIf' | null = null;
    const store: DraftStore = {
      ...fake.store,
      put: async (record) => {
        if (fault === 'put') {
          fault = null;
          throw new Error('the storage is full');
        }
        return fake.store.put(record);
      },
      replaceIf: async (id, expected, next) => {
        if (fault === 'replaceIf') {
          fault = null;
          throw new Error('the storage is busy');
        }
        return fake.store.replaceIf(id, expected, next);
      },
    };
    const reported: string[] = [];
    const typed: string[] = [];
    let idSeq = 0;
    const tabs = ['a', 'b'].map((name) => {
      const h = mount(store, opening, {
        newId: () => `${name}-copy-${(idSeq += 1)}`,
        onSaved: (r) => {
          reported.push(String(r.body.bareFacts ?? ''));
        },
      });
      return { name, h, text: '' };
    });

    for (let round = 0; round < 24; round += 1) {
      const tab = tabs[pick(2)] as (typeof tabs)[number];
      const choice = pick(6);
      if (choice <= 1) {
        // A keystroke: the tab appends a word to the text it shows.
        const word = `${tab.name}${typed.length + 1}`;
        typed.push(word);
        tab.text = tab.text === '' ? word : `${tab.text} ${word}`;
        act(() => tab.h.result.current.edit(matterOf({ bareFacts: tab.text })));
      } else if (choice <= 3) {
        // A save, sometimes refused by the store itself: a full storage on the copy, a busy one on the write.
        const mode = pick(3);
        if (mode === 1) fault = 'put';
        if (mode === 2) fault = 'replaceIf';
        await act(async () => {
          await tab.h.result.current.flush();
        });
        fault = null;
        // The tab shows whatever the rule left it on (its own text, or the record it adopted).
        tab.text = String(tab.h.result.current.matter.bareFacts);
      } else if (choice === 4) {
        // The other tab saves: a remote save for this one, which the next flush has to meet.
        const other = tabs.find((t) => t !== tab) as (typeof tabs)[number];
        await act(async () => {
          await other.h.result.current.flush();
        });
        other.text = String(other.h.result.current.matter.bareFacts);
      } else {
        // Everything pending is written now, in whatever order the two tabs reach the store.
        await act(async () => {
          await tab.h.result.current.flush();
        });
        tab.text = String(tab.h.result.current.matter.bareFacts);
      }
    }

    // Both tabs save what they still hold, so nothing typed can be left out of the store by the model itself.
    for (const tab of tabs) {
      expect(await act(async () => tab.h.result.current.flush())).toBe(true);
      tab.text = String(tab.h.result.current.matter.bareFacts);
    }

    const stored = new Set((await fake.store.all()).flatMap((r) => words(r.body.bareFacts)));
    const missingTyped = typed.filter((word) => !stored.has(word));
    expect(missingTyped).toEqual([]);
    const missingReported = [...new Set(reported.flatMap((text) => words(text)))].filter((word) => !stored.has(word));
    expect(missingReported).toEqual([]);
    // Every record is whole: nothing here is a blank or a body that lost its shape.
    expect((await fake.store.all()).every((r) => r.meta.title.length > 0 && typeof r.body.bareFacts === 'string')).toBe(true);
  });
});

describe('trying to break the rule', () => {
  it('keeps the words typed while the copy was written even when carrying them into the copy fails', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    let idSeq = 0;
    const h = mount(store, opening, { newId: () => `copy-${(idSeq += 1)}` });

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const gate = hold('put');
    const flushed = h.result.current.flush();
    await tick();
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine, and more' })));

    // The copy is written, then the store refuses to carry the later keystroke into it.
    const inner = fake.store.replaceIf.getMockImplementation() as Store['replaceIf'];
    fake.store.replaceIf.mockImplementation(async (id, expected, next) =>
      (id === 'copy-1' ? Promise.reject(new Error('the storage is busy')) : inner(id, expected, next)));
    gate.resolve();
    expect(await act(async () => flushed)).toBe(false);

    // Nothing was written over the saved record and the newer text is still on screen and pending.
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
    expect(h.result.current.matter.bareFacts).toBe('mine, and more');
    expect(h.result.current.notice).not.toBeNull();

    // The next try stores the newer text in a new copy: two copies, but not one word lost.
    fake.store.replaceIf.mockImplementation(inner);
    expect(await act(async () => h.result.current.flush())).toBe(true);
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies.length).toBeGreaterThanOrEqual(1);
    expect(copies.map((r) => r.body.bareFacts)).toContain('mine, and more');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('written elsewhere');
    expect(h.result.current.matter.bareFacts).toBe('written elsewhere');
  });

  it('does not write a keystroke typed during a reload over the record it just read', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, opening);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed once' })));
    // The reload writes the pending text, then waits on the re-read.
    const read = hold('get');
    const reloading = h.result.current.reload();
    await tick();
    // The other tab saves while the re-read waits, and the advocate types on.
    elsewhere(fake.rows, { body: body({ bareFacts: 'saved by the other tab' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed once, and again' })));
    read.resolve();
    await act(async () => {
      await reloading;
    });

    // The record just read keeps its text; the newer keystroke is still on screen and is decided by the rule.
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('saved by the other tab');
    expect(h.result.current.matter.bareFacts).toBe('typed once, and again');
    expect(await act(async () => h.result.current.flush())).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('saved by the other tab');
    const copies = [...fake.rows.values()].filter((r) => r.meta.id !== 'd1') as DraftRecord[];
    expect(copies.map((r) => r.body.bareFacts)).toContain('typed once, and again');
  });
});

describe('pending: the signal the badge reads while an edit is not stored yet', () => {
  it('is false at open, true from edit() until the write that carries it resolves', async () => {
    const fake = fakeStore([initial({ bareFacts: '' })]);
    const { store, hold } = gated(fake.store);
    const h = mount(store, fake.rows.get('d1') as DraftRecord);
    expect(h.result.current.pending).toBe(false);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'waiting for the idle write' })));
    expect(h.result.current.pending).toBe(true);
    expect(h.result.current.saving).toBe(false);

    const gate = hold('replaceIf');
    const flushed = h.result.current.flush();
    await tick();
    // The write that carries the edit has started and is held: still pending and saving.
    expect(store.replaceIf).toHaveBeenCalledTimes(1);
    expect(h.result.current.saving).toBe(true);
    expect(h.result.current.pending).toBe(true);
    gate.resolve();
    expect(await act(async () => flushed)).toBe(true);
    expect(h.result.current.saving).toBe(false);
    expect(h.result.current.pending).toBe(false);
  });

  it('stays pending after dismissNotice while the refused change is still not stored', async () => {
    const fake = fakeStore([initial({ bareFacts: '' })]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);
    act(() => h.result.current.edit(matterOf({ bareFacts: 'not stored yet' })));
    expect(await act(async () => h.result.current.flush())).toBe(false);
    expect(h.result.current.notice).not.toBeNull();
    expect(h.result.current.pending).toBe(true);

    act(() => h.result.current.dismissNotice());
    expect(h.result.current.notice).toBeNull();
    // The notice is gone, the change is not stored: the badge still must not say Saved.
    expect(h.result.current.pending).toBe(true);
    expect(h.result.current.saving).toBe(false);
  });
});
