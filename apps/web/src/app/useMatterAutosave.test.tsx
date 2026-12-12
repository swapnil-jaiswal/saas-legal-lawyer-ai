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

const mount = (store: DraftStore, opening: DraftRecord, extra: { retryMs?: number; onSaved?: (r: DraftRecord) => void } = {}) =>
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
    expect(h.result.current.matter.bareFacts).toBe('mine, and more');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('mine, and more');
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

    expect(h.result.current.matter.bareFacts).toBe('first, then second');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('first, then second');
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
  it('saves the rebased text on screen to the main record without another keystroke', async () => {
    const opening = initial({ bareFacts: '' });
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);

    elsewhere(fake.rows, { body: body({ bareFacts: 'written elsewhere' }) });
    act(() => h.result.current.edit(matterOf({ bareFacts: 'mine' })));
    const stored = await act(async () => h.result.current.flush());
    expect(stored).toBe(true);

    // One copy holds the typed text, and the main record holds it rebased on what the other tab wrote.
    expect(fake.rows.size).toBe(2);
    const copy = [...fake.rows.values()].find((r) => r.meta.id !== 'd1') as DraftRecord;
    expect(copy.body.bareFacts).toBe('mine');
    expect(copy.meta.title).toContain('conflict copy');
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('mine');
    expect(h.result.current.conflictCopyId).toBe('copy-1');
    expect(h.result.current.matter.bareFacts).toBe('mine');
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
