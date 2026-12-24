// Wiring: the store, the sync and the writes of the case register. Contract: ../contractCaseRegister.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rootOfPaper, withOriginals } from '@arzi/core/caseMembership';
import { translate } from '@arzi/core/i18n';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { CaseRegisterDeps, CaseRegisterState, CaseStore } from '../contractCaseRegister';
import { useUiLang } from '../i18n/language';
import { syncCases } from '../sync/caseSync';

const ERROR_KEYS = {
  save: 'case_register.error.not_saved',
  read: 'case_register.error.not_read',
  sync: 'case_register.error.not_synced',
} as const;
type ErrorSlot = keyof typeof ERROR_KEYS;

interface Session {
  id: number;
  key: string;
  store: CaseStore | null;
  alive: boolean;
  open: Promise<CaseStore | null>;
}

interface CaseErrors {
  save: string | null;
  read: string | null;
}

interface ViewState {
  accountKey: string;
  caseId: string | null;
  record: CaseRecord | 'missing' | null;
  lastSyncedAt: IsoDateTime | null;
  caseErrors: Record<string, CaseErrors>;
  openError: string | null;
  syncError: string | null;
}

interface SyncManager {
  session: Session | null;
  token: number;
  running: boolean;
  queued: boolean;
  controller: AbortController | null;
  release: (() => void) | null;
  end: (() => void) | null;
}

const viewFor = (accountKey: string, caseId: string | null): ViewState => ({
  accountKey,
  caseId,
  record: null,
  lastSyncedAt: null,
  caseErrors: {},
  openError: null,
  syncError: null,
});

const withCaseError = (
  view: ViewState,
  id: string,
  slot: keyof CaseErrors,
  value: string | null,
): Record<string, CaseErrors> => {
  const current = view.caseErrors[id] ?? { save: null, read: null };
  return { ...view.caseErrors, [id]: { ...current, [slot]: value } };
};

// One version for each account's case: a save bumps it and a read ignores an answer older than the version it began at.
const caseVersionKey = (accountKey: string, id: string): string => JSON.stringify([accountKey, id]);
const caseVersionOf = (versions: Map<string, number>, accountKey: string, id: string): number =>
  versions.get(caseVersionKey(accountKey, id)) ?? 0;
const bumpCaseVersion = (versions: Map<string, number>, accountKey: string, id: string): void => {
  const key = caseVersionKey(accountKey, id);
  versions.set(key, (versions.get(key) ?? 0) + 1);
};

interface SeenStamp {
  value: string;
  at: string;
}

interface SeenPaper {
  title: SeenStamp | null;
  purpose: SeenStamp | null;
}

interface Seen {
  name: SeenStamp | null;
  papers: Map<string, SeenPaper>;
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const seenStamp = (value: unknown): SeenStamp | null => {
  const row = asRecord(value);
  if (row === null || typeof row.value !== 'string' || typeof row.at !== 'string') return null;
  return { value: row.value, at: row.at };
};

const seenOf = (stored: unknown): Seen => {
  const seen: Seen = { name: null, papers: new Map() };
  const record = asRecord(stored);
  if (record === null) return seen;
  seen.name = seenStamp(record.name);
  if (Array.isArray(record.papers)) {
    for (const paper of record.papers) {
      const row = asRecord(paper);
      if (row === null || typeof row.draftId !== 'string') continue;
      seen.papers.set(row.draftId, { title: seenStamp(row.title), purpose: seenStamp(row.purpose) });
    }
  }
  return seen;
};

// The replacement stamp is later than the stamp of the value it replaces: max(now, old stamp + 1 ms).
const laterAt = (nowIso: string, oldAt: string): string => {
  const oldMs = Date.parse(oldAt);
  if (!Number.isFinite(oldMs)) return nowIso;
  const nowMs = Date.parse(nowIso);
  if (Number.isFinite(nowMs) && nowMs > oldMs) return nowIso;
  return new Date(oldMs + 1).toISOString();
};

const restamp = (value: Record<string, unknown>, old: SeenStamp, nowIso: string): Record<string, unknown> =>
  ({ ...value, at: laterAt(nowIso, old.at) });

const adjustStamps = (
  seen: Seen,
  proposed: Record<string, unknown>,
  nowIso: string,
): Record<string, unknown> => {
  let out = proposed;
  const name = asRecord(proposed.name);
  if (seen.name !== null && name !== null && typeof name.value === 'string' && name.value !== seen.name.value) {
    out = { ...out, name: restamp(name, seen.name, nowIso) };
  }
  if (Array.isArray(proposed.papers) && seen.papers.size > 0) {
    let changed = false;
    const papers = proposed.papers.map((paper) => {
      const row = asRecord(paper);
      if (row === null || typeof row.draftId !== 'string') return paper;
      const old = seen.papers.get(row.draftId);
      if (old === undefined) return paper;
      let updated = row;
      const title = asRecord(row.title);
      if (old.title !== null && title !== null && typeof title.value === 'string' && title.value !== old.title.value) {
        updated = { ...updated, title: restamp(title, old.title, nowIso) };
        changed = true;
      }
      const purpose = asRecord(row.purpose);
      if (old.purpose !== null && purpose !== null && typeof purpose.value === 'string'
        && purpose.value !== old.purpose.value) {
        updated = { ...updated, purpose: restamp(purpose, old.purpose, nowIso) };
        changed = true;
      }
      return updated;
    });
    if (changed) out = { ...out, papers };
  }
  return out;
};

// No undefined is ever stored: an undefined property or array item is written as null, as JSON would have it.
const cleanValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : cleanValue(item)));
  if (value instanceof Date) return value.toISOString();
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = item === undefined ? null : cleanValue(item);
    }
    return out;
  }
  if (typeof value === 'function' || typeof value === 'symbol') return null;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  return value;
};

/** deps undefined (the switch is off): opens nothing and answers record null. `deps` and `now` must be stable. */
export const useCaseRegister = (input: {
  deps: CaseRegisterDeps | undefined;
  accountKey: string | null;
  email: string | null;
  caseId: string | null;
  drafts: readonly DraftRecord[];
  now(): IsoDateTime;
}): CaseRegisterState & {
  /** Reads the record of the case again, after a write that did not go through change. */
  reload(): void;
  /** Counts the sync runs that have finished, so other stores of the case can retry a write then. */
  syncRuns: number;
  /** The Drive sync failure alone, or null: a free paper may still start a case on the device while it stands. */
  syncError: string | null;
} => {
  const { deps, accountKey, email, caseId, drafts, now } = input;
  const lang = useUiLang();
  const langRef = useRef(lang);
  langRef.current = lang;
  const nowRef = useRef(now);
  nowRef.current = now;
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const emailRef = useRef(email);
  emailRef.current = email;
  const accountKeyRef = useRef(accountKey);
  accountKeyRef.current = accountKey;
  const caseIdRef = useRef(caseId);
  caseIdRef.current = caseId;

  const sessionRef = useRef<Session | null>(null);
  const sessionSeq = useRef(0);
  const sessionWaiters = useRef<Array<{ key: string; expectedId: number; resolve: (session: Session | null) => void }>>([]);
  const mountedRef = useRef(true);
  const caseVersions = useRef(new Map<string, number>());
  const [view, setView] = useState<ViewState | null>(null);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [openSeq, setOpenSeq] = useState(0);
  const [refreshSeq, setRefreshSeq] = useState(0);
  const [syncRuns, setSyncRuns] = useState(0);
  // The session whose store could not be opened, and a count that opens it again when the advocate presses Try again.
  const openFailed = useRef<Session | null>(null);
  const [reopenSeq, setReopenSeq] = useState(0);

  const errorText = useCallback((slot: ErrorSlot): string => translate(langRef.current, ERROR_KEYS[slot]), []);

  // One token for each operation, tied to its session, so abandoned work always gives its token back.
  const track = useCallback((session: Session): (() => void) => {
    setCounts((prev) => ({ ...prev, [session.id]: (prev[session.id] ?? 0) + 1 }));
    let done = false;
    return () => {
      if (done) return;
      done = true;
      setCounts((prev) => {
        const current = prev[session.id];
        if (current === undefined) return prev;
        const next = { ...prev };
        const left = current - 1;
        if (left > 0) next[session.id] = left;
        else delete next[session.id];
        return next;
      });
    };
  }, []);

  // Wakes a callback that asked for the session of an account before its effect created one. Only the session
  // the callback's own visit is about to create answers it; any other answer is null.
  const settleWaiters = useCallback((created: Session | null): void => {
    const waiters = sessionWaiters.current;
    if (waiters.length === 0) return;
    sessionWaiters.current = [];
    for (const waiter of waiters) {
      waiter.resolve(
        created !== null && created.key === waiter.key && created.id === waiter.expectedId ? created : null,
      );
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      settleWaiters(null);
    };
  }, [settleWaiters]);

  // Opens the store once for the account, and closes it on unmount or an account change. The session flag makes
  // every pending step of an old account unable to touch the state or the store of the new one.
  useEffect(() => {
    if (deps === undefined || accountKey === null) {
      sessionRef.current = null;
      settleWaiters(null);
      setView(null);
      return;
    }
    let alive = true;
    let settle: (store: CaseStore | null) => void = () => undefined;
    const open = new Promise<CaseStore | null>((resolve) => { settle = resolve; });
    sessionSeq.current += 1;
    const session: Session = { id: sessionSeq.current, key: accountKey, store: null, alive: true, open };
    sessionRef.current = session;
    settleWaiters(session);
    setView(viewFor(accountKey, caseIdRef.current));
    const endOpen = track(session);
    void (async () => {
      try {
        const store = await deps.openStore(accountKey);
        if (!alive) {
          store.close();
          settle(null);
          return;
        }
        session.store = store;
        settle(store);
        setOpenSeq((value) => value + 1);
      } catch {
        settle(null);
        if (alive) {
          openFailed.current = session;
          setView((prev) => prev !== null && prev.accountKey === session.key
            ? { ...prev, openError: errorText('read') }
            : prev);
        }
      } finally {
        endOpen();
      }
    })();
    return () => {
      alive = false;
      session.alive = false;
      settle(null);
      // A waiter for the session the next effect of this commit is about to create is kept for it; every other
      // waiter, including one from an earlier visit, is answered null.
      const nextId = session.id + 1;
      const kept: typeof sessionWaiters.current = [];
      for (const waiter of sessionWaiters.current) {
        if (waiter.expectedId === nextId) kept.push(waiter);
        else waiter.resolve(null);
      }
      sessionWaiters.current = kept;
      if (session.store !== null) {
        session.store.close();
        session.store = null;
      }
      if (sessionRef.current === session) sessionRef.current = null;
      setCounts((prev) => {
        if (prev[session.id] === undefined) return prev;
        const next = { ...prev };
        delete next[session.id];
        return next;
      });
    };
  }, [deps, accountKey, reopenSeq, errorText, settleWaiters, track]);

  // Reads the open case's record from the ready store, again when the case changes or a sync has merged data.
  useEffect(() => {
    if (deps === undefined || accountKey === null) return;
    const session = sessionRef.current;
    if (session === null || !session.alive || session.store === null) return;
    if (caseId === null) {
      setView((prev) => prev !== null && prev.accountKey === session.key
        ? { ...prev, caseId: null, record: null }
        : prev);
      return;
    }
    let alive = true;
    const store = session.store;
    const end = track(session);
    const version = caseVersionOf(caseVersions.current, session.key, caseId);
    void (async () => {
      try {
        const stored = await store.get(caseId);
        if (!alive || sessionRef.current !== session || !session.alive) return;
        if (caseIdRef.current !== caseId) return;
        if (caseVersionOf(caseVersions.current, session.key, caseId) !== version) return;
        setView((prev) => {
          const base = prev !== null && prev.accountKey === session.key ? prev : viewFor(session.key, caseId);
          return {
            ...base,
            caseId,
            record: stored ?? 'missing',
            caseErrors: withCaseError(base, caseId, 'read', null),
          };
        });
      } catch {
        if (!alive || sessionRef.current !== session || !session.alive) return;
        if (caseIdRef.current !== caseId) return;
        if (caseVersionOf(caseVersions.current, session.key, caseId) !== version) return;
        setView((prev) => {
          const base = prev !== null && prev.accountKey === session.key ? prev : viewFor(session.key, caseId);
          return {
            ...base,
            caseId,
            record: null,
            caseErrors: withCaseError(base, caseId, 'read', errorText('read')),
          };
        });
      } finally {
        end();
      }
    })();
    return () => {
      alive = false;
      end();
    };
  }, [deps, accountKey, caseId, openSeq, refreshSeq, errorText, track]);

  const syncRef = useRef<SyncManager>({
    session: null,
    token: 0,
    running: false,
    queued: false,
    controller: null,
    release: null,
    end: null,
  });
  const startRunRef = useRef<(session: Session) => void>(() => undefined);

  const cancelSync = useCallback((session: Session): void => {
    const manager = syncRef.current;
    if (manager.session !== session) return;
    manager.token += 1;
    manager.controller?.abort();
    const release = manager.release;
    const end = manager.end;
    manager.controller = null;
    manager.release = null;
    manager.end = null;
    manager.running = false;
    manager.queued = false;
    if (release !== null) release();
    if (end !== null) end();
  }, []);

  // One sync run for the session at a time. A request during a run marks one more run for when it ends.
  const startRun = useCallback((session: Session): void => {
    const manager = syncRef.current;
    if (sessionRef.current !== session || !session.alive || session.store === null) return;
    const currentDeps = depsRef.current;
    const currentEmail = emailRef.current;
    if (currentDeps === undefined || currentDeps.openDrive === undefined || currentEmail === null) return;
    if (manager.session !== session) {
      manager.token += 1;
      manager.controller?.abort();
      const releaseOld = manager.release;
      const endOld = manager.end;
      manager.controller = null;
      manager.release = null;
      manager.end = null;
      manager.running = false;
      manager.queued = false;
      manager.session = session;
      if (releaseOld !== null) releaseOld();
      if (endOld !== null) endOld();
    }
    if (manager.running) {
      manager.queued = true;
      return;
    }
    const token = manager.token + 1;
    manager.token = token;
    manager.running = true;
    manager.queued = false;
    const controller = new AbortController();
    manager.controller = controller;
    const openDrive = currentDeps.openDrive;
    const runEmail = currentEmail;
    let revoked = false;
    let revoke: (() => void) | null = null;
    const release = (): void => {
      if (revoked) return;
      revoked = true;
      if (revoke !== null) revoke();
    };
    manager.release = release;
    const end = track(session);
    manager.end = end;
    const store = session.store;
    void (async () => {
      const current = (): boolean =>
        manager.token === token && sessionRef.current === session && session.alive && !controller.signal.aborted;
      try {
        const opened = openDrive(runEmail);
        revoke = opened.revoke;
        if (!current()) {
          release();
          return;
        }
        const report = await syncCases(store, opened.drive, { signal: controller.signal });
        if (!current()) return;
        if (report.failed > 0) {
          setView((prev) => prev !== null && prev.accountKey === session.key
            ? { ...prev, syncError: errorText('sync') }
            : prev);
        } else {
          setView((prev) => {
            const base = prev !== null && prev.accountKey === session.key ? prev : viewFor(session.key, caseIdRef.current);
            return { ...base, lastSyncedAt: nowRef.current(), syncError: null };
          });
        }
        setRefreshSeq((value) => value + 1);
      } catch {
        if (current()) {
          setView((prev) => prev !== null && prev.accountKey === session.key
            ? { ...prev, syncError: errorText('sync') }
            : prev);
        }
      } finally {
        release();
        end();
        if (mountedRef.current) setSyncRuns((count) => count + 1);
        if (manager.token === token) {
          manager.running = false;
          manager.controller = null;
          manager.release = null;
          manager.end = null;
          if (manager.queued) {
            manager.queued = false;
            startRunRef.current(session);
          }
        }
      }
    })();
  }, [errorText, track]);
  startRunRef.current = startRun;

  // One sync run for the ready store and account, with the Drive api opened for the signed-in email. The api is
  // revoked and its signal aborted on unmount, account change or email change.
  useEffect(() => {
    if (deps === undefined) return;
    const session = sessionRef.current;
    if (session === null || !session.alive || session.store === null) return;
    if (deps.openDrive === undefined || email === null) return;
    startRun(session);
    return () => {
      cancelSync(session);
    };
  }, [deps, accountKey, email, openSeq, errorText, startRun, cancelSync]);

  // Every draft that names the case, those taken out, deleted or conflict copies too: the paper list marks each of them
  // and offers Undo for one taken out. The draft a copy came from comes along, or the copy could not be told from a paper. Whoever needs the live papers only asks papersOfCase.
  const papers = useMemo<readonly DraftRecord[]>(() => {
    if (deps === undefined || accountKey === null || caseId === null) return [];
    try {
      return withOriginals(drafts.filter((draft) => rootOfPaper(draft, drafts) === caseId), drafts);
    } catch {
      return [];
    }
  }, [deps, accountKey, caseId, drafts]);

  const renderedSession = sessionRef.current;
  const renderedReady = renderedSession !== null && renderedSession.alive && renderedSession.key === accountKey
    ? renderedSession
    : null;
  const renderedSeq = sessionSeq.current;
  const change = useCallback(async (next: (record: CaseRecord) => CaseRecord): Promise<boolean> => {
    if (deps === undefined || accountKey === null) return false;
    const id = caseId;
    if (id === null) return false;
    let session = renderedReady;
    if (session === null) {
      // A callback from a render before the session effect ran: use the session this account has now, or
      // wait for the one its effect is about to create.
      const live = sessionRef.current;
      if (live !== null && live.alive && live.key === accountKey && live.id === renderedSeq + 1) {
        session = live;
      } else {
        if (!mountedRef.current || accountKeyRef.current !== accountKey || depsRef.current === undefined) return false;
        // A newer session already exists: the visit that kept this callback is over, so it must not wait.
        if (sessionSeq.current !== renderedSeq) return false;
        const created = await new Promise<Session | null>((resolve) => {
          sessionWaiters.current.push({ key: accountKey, expectedId: renderedSeq + 1, resolve });
        });
        if (created === null || !created.alive || created.key !== accountKey) return false;
        if (created.id !== renderedSeq + 1) return false;
        session = created;
      }
    }
    // A callback kept from the account or case that was open before a switch writes nothing anywhere.
    if (!session.alive || session.key !== accountKey) return false;
    if (sessionRef.current !== session) return false;
    if (caseIdRef.current !== id) return false;
    if (accountKeyRef.current !== session.key) return false;
    const current = (): boolean =>
      session.alive && sessionRef.current === session && accountKeyRef.current === session.key;
    const end = track(session);
    try {
      let store = session.store;
      if (store === null) {
        const opened = await session.open;
        if (opened === null || !current()) return false;
        // The case that was open when the change began must still be the open case after the store opened.
        if (caseIdRef.current !== id || accountKeyRef.current !== session.key) return false;
        store = opened;
      }
      let wrote = false;
      let stored: CaseRecord | null;
      try {
        stored = await store.update(id, (previous) => {
          if (previous === null) return null;
          const seen = seenOf(previous);
          const proposed = next(previous);
          const row = asRecord(proposed);
          if (row === null) return null;
          const cleaned = cleanValue(row) as Record<string, unknown>;
          const stamped = adjustStamps(seen, cleaned, nowRef.current());
          wrote = true;
          return stamped as unknown as CaseRecord;
        });
      } catch {
        if (current()) {
          setView((prev) => {
            const base = prev !== null && prev.accountKey === session.key ? prev : viewFor(session.key, caseIdRef.current);
            return { ...base, caseErrors: withCaseError(base, id, 'save', errorText('save')) };
          });
        }
        return false;
      }
      if (!wrote || stored === null || stored === undefined) return false;
      bumpCaseVersion(caseVersions.current, session.key, id);
      const reopened = sessionRef.current;
      const target = current()
        ? session
        : reopened !== null && reopened.alive && reopened.key === session.key
          ? reopened
          : null;
      if (target !== null) {
        setView((prev) => {
          const base = prev !== null && prev.accountKey === target.key ? prev : viewFor(target.key, caseIdRef.current);
          const caseErrors = withCaseError(base, id, 'save', null);
          if (caseIdRef.current !== id) return { ...base, caseErrors };
          return { ...base, caseId: id, record: stored as CaseRecord, caseErrors };
        });
        startRun(target);
      }
      return true;
    } finally {
      end();
    }
  }, [deps, accountKey, caseId, renderedReady, renderedSeq, errorText, track, startRun]);

  const reload = useCallback((): void => {
    // A store that never opened has nothing to read, so it is opened again.
    if (openFailed.current !== null && openFailed.current === sessionRef.current) {
      openFailed.current = null;
      setReopenSeq((value) => value + 1);
    } else setRefreshSeq((value) => value + 1);
  }, []);

  const off = deps === undefined || accountKey === null;
  const session = sessionRef.current;
  const sessionMatches = !off && session !== null && session.alive && session.key === accountKey;
  const accountView = !off && view !== null && view.accountKey === accountKey ? view : null;
  const caseView = accountView !== null && accountView.caseId === caseId ? accountView : null;
  const caseErrors = accountView !== null && caseId !== null ? accountView.caseErrors[caseId] ?? null : null;
  const error = off || accountView === null
    ? null
    : (caseErrors?.save ?? caseErrors?.read ?? accountView.openError ?? accountView.syncError ?? null);
  return {
    record: caseView === null ? null : caseView.record,
    papers,
    lastSyncedAt: accountView === null ? null : accountView.lastSyncedAt,
    busy: sessionMatches && (counts[session.id] ?? 0) > 0,
    error: off ? null : error,
    change,
    reload,
    syncRuns,
    syncError: off || accountView === null ? null : accountView.syncError,
  };
};
