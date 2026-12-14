// Fakes for App.test.tsx. Each one stands in for one injected App dependency.
import { vi } from 'vitest';
import type { DeviceId, DraftMeta, DraftRecord } from '@arzi/core/types';
import type { MeResponse } from '@arzi/core/api';
import type { DraftStore, GoogleAuth, GoogleSession, RelayClient, RelayResult, StartSync, SyncSession, SyncSnapshot } from '../contract';

export const DEVICE: DeviceId = 'device-test-1';
export const NOW = '2026-12-12T10:00:00.000Z';
export const sessionA: GoogleSession = { idToken: 'fake-id-token', email: 'advocate@example.com', sub: 'sub-0001', expiresAtMs: 2_000_000_000_000 };
// A second Google account on the same browser. Only the sub differs: the repository allows one invented address.
export const sessionB: GoogleSession = { ...sessionA, idToken: 'fake-id-token-b', sub: 'sub-0002' };

export const meOk: MeResponse = {
  email: 'advocate@example.com',
  month: '2026-12',
  usage: { month: '2026-12', drafts: { used: 2, limit: 10, remaining: 8 }, summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
};

export const meta = (over: Partial<DraftMeta>): DraftMeta => ({
  id: 'd1', title: 'Invented bail plea', status: 'in_progress', dueDate: '2026-12-10', urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { [DEVICE]: 1 }, revision: 1, deleted: false, ...over,
});
export const record = (over: Partial<DraftMeta>, body: Record<string, unknown> = {}): DraftRecord => ({ schemaVersion: 1, meta: meta(over), body });

/** openStore result: an in-memory DraftStore with the contract's put, replaceIf and remove rules. `rows` is the stored state. */
export const fakeStore = (initial: DraftRecord[] = []) => {
  const rows = new Map(initial.map((r) => [r.meta.id, r]));
  const same = (a: Record<string, number>, b: Record<string, number>) =>
    Object.keys({ ...a, ...b }).every((k) => a[k] !== undefined && a[k] === b[k]);
  const store = {
    list: vi.fn(async () => [...rows.values()].map((r) => r.meta)),
    get: vi.fn(async (id: string) => rows.get(id) ?? null),
    // put creates only, like the real store: an existing id (tombstones included) rejects and writes nothing.
    put: vi.fn(async (r: DraftRecord) => {
      if (rows.has(r.meta.id)) throw new Error(`draft ${r.meta.id} already exists`);
      rows.set(r.meta.id, r);
    }),
    replaceIf: vi.fn(async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
      const cur = rows.get(id) ?? null;
      const ok = expected === null ? cur === null : cur !== null && same(cur.meta.versions, expected);
      if (ok) rows.set(id, next);
      return ok;
    }),
    // remove writes the tombstone only when the stored versions equal `expected` (the versions the advocate saw);
    // otherwise false and no write. A missing id or a tombstone: true, no write.
    remove: vi.fn(async (id: string, expected: Record<string, number>, device: DeviceId, now: string) => {
      const r = rows.get(id);
      if (!r || r.meta.deleted) return true;
      if (!same(r.meta.versions, expected)) return false;
      const versions = { ...r.meta.versions, [device]: (r.meta.versions[device] ?? 0) + 1 };
      rows.set(id, { ...r, meta: { ...r.meta, deleted: true, versions, revision: r.meta.revision + 1, updatedAt: now } });
      return true;
    }),
    all: vi.fn(async () => [...rows.values()]),
  } satisfies DraftStore;
  return { store, rows };
};

/** auth: a GoogleAuth whose session the test changes with emit(); signOut notifies listeners like the real one. */
export const fakeAuth = (current: GoogleSession | null) => {
  let s = current;
  const listeners = new Set<(s: GoogleSession | null) => void>();
  const emit = (next: GoogleSession | null) => {
    s = next;
    for (const l of listeners) l(next);
  };
  const auth = {
    init: vi.fn(async () => undefined),
    renderButton: vi.fn(),
    current: vi.fn(() => s),
    onChange: vi.fn((cb: (s: GoogleSession | null) => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    }),
    signOut: vi.fn(() => emit(null)),
  } satisfies GoogleAuth;
  return { auth, emit };
};

/** relay: answers /v1/me with a fixed result. */
export const fakeRelay = (me: RelayResult<MeResponse>): RelayClient => ({
  health: vi.fn(async () => ({ ok: true as const, data: { ok: true as const, version: 'test' } })),
  me: vi.fn(async () => me),
});

/** Collects promise rejections nobody handled while a test runs. Read `seen` after a short pause, then stop(). */
export const trackUnhandled = () => {
  type Proc = { on(e: 'unhandledRejection', f: (reason: unknown) => void): void; off(e: 'unhandledRejection', f: (reason: unknown) => void): void };
  const proc = (globalThis as unknown as { process: Proc }).process;
  const seen: unknown[] = [];
  const on = (reason: unknown) => {
    seen.push(reason);
  };
  proc.on('unhandledRejection', on);
  return { seen, stop: () => proc.off('unhandledRejection', on) };
};

/** Lets pending promises and React updates settle. */
export const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/** startSync: records every session App starts; the test drives onChange/onSynced through `last()`. */
export const fakeStartSync = () => {
  const started: { opts: Parameters<StartSync>[0]; session: SyncSession & { [K in keyof SyncSession]: ReturnType<typeof vi.fn> } & { noteLocalChange: ReturnType<typeof vi.fn> } }[] = [];
  const startSync = vi.fn<StartSync>((opts) => {
    let snap: SyncSnapshot = { state: 'not_connected', lastSyncedAt: null, message: null };
    const session = {
      connect: vi.fn(async () => undefined),
      syncNow: vi.fn(async () => undefined),
      stop: vi.fn(),
      snapshot: vi.fn(() => snap),
      noteLocalChange: vi.fn(),
    };
    opts.onChange = ((orig) => (s: SyncSnapshot) => {
      snap = s;
      orig(s);
    })(opts.onChange);
    started.push({ opts, session });
    return session;
  });
  const last = () => {
    const s = started.at(-1);
    if (!s) throw new Error('App started no sync session');
    return s;
  };
  return { startSync, started, last };
};
