// Wiring: the store, the sync and the writes of the case register. Contract: ../contractCaseRegister.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { papersOfCase } from '@arzi/core/caseMembership';
import { translate } from '@arzi/core/i18n';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { CaseRegisterDeps, CaseRegisterState, CaseStore } from '../contractCaseRegister';
import { useUiLang } from '../i18n/language';
import { syncCases } from '../sync/caseSync';

const ERROR_KEY = 'case_register.error.not_saved';

interface Session {
  key: string;
  store: CaseStore | null;
  alive: boolean;
  open: Promise<CaseStore | null>;
}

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
}): CaseRegisterState => {
  const { deps, accountKey, email, caseId, drafts, now } = input;
  const lang = useUiLang();
  const langRef = useRef(lang);
  langRef.current = lang;
  const nowRef = useRef(now);
  nowRef.current = now;

  const sessionRef = useRef<Session | null>(null);
  const [record, setRecord] = useState<CaseRecord | 'missing' | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<IsoDateTime | null>(null);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [openSeq, setOpenSeq] = useState(0);
  const [refreshSeq, setRefreshSeq] = useState(0);

  const errorText = useCallback((): string => translate(langRef.current, ERROR_KEY), []);

  // Opens the store once for the account, and closes it on unmount or an account change. The session flag makes
  // every pending step of an old account unable to touch the state or the store of the new one.
  useEffect(() => {
    if (deps === undefined || accountKey === null) {
      sessionRef.current = null;
      setRecord(null);
      setLastSyncedAt(null);
      setError(null);
      setActive(0);
      return;
    }
    let alive = true;
    let settle: (store: CaseStore | null) => void = () => undefined;
    const open = new Promise<CaseStore | null>((resolve) => { settle = resolve; });
    const session: Session = { key: accountKey, store: null, alive: true, open };
    sessionRef.current = session;
    setRecord(null);
    setLastSyncedAt(null);
    setError(null);
    setActive(1);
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
        setActive((value) => Math.max(0, value - 1));
      } catch {
        settle(null);
        if (!alive) return;
        setError(errorText());
        setActive((value) => Math.max(0, value - 1));
      }
    })();
    return () => {
      alive = false;
      session.alive = false;
      settle(null);
      if (session.store !== null) {
        session.store.close();
        session.store = null;
      }
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [deps, accountKey, errorText]);

  // Reads the open case's record from the ready store, again when the case changes or a sync has merged data.
  useEffect(() => {
    if (deps === undefined || accountKey === null) return;
    const session = sessionRef.current;
    if (session === null || !session.alive || session.store === null) return;
    if (caseId === null) {
      setRecord(null);
      return;
    }
    let alive = true;
    const store = session.store;
    setActive((value) => value + 1);
    void (async () => {
      try {
        const stored = await store.get(caseId);
        if (!alive || sessionRef.current !== session || !session.alive) return;
        setRecord(stored ?? 'missing');
      } catch {
        if (!alive || sessionRef.current !== session || !session.alive) return;
        setError(errorText());
      } finally {
        if (alive && sessionRef.current === session && session.alive) {
          setActive((value) => Math.max(0, value - 1));
        }
      }
    })();
    return () => { alive = false; };
  }, [deps, accountKey, caseId, openSeq, refreshSeq, errorText]);

  // One sync run for the ready store and account, with the Drive api opened for the signed-in email. The api is
  // revoked and its signal aborted on unmount, account change or email change.
  useEffect(() => {
    if (deps === undefined) return;
    const session = sessionRef.current;
    if (session === null || !session.alive || session.store === null) return;
    const openDrive = deps.openDrive;
    if (openDrive === undefined || email === null) return;
    const store = session.store;
    let alive = true;
    let revoke: (() => void) | null = null;
    const controller = new AbortController();
    setActive((value) => value + 1);
    void (async () => {
      try {
        const opened = openDrive(email);
        revoke = opened.revoke;
        if (!alive) {
          opened.revoke();
          revoke = null;
          return;
        }
        const report = await syncCases(store, opened.drive, { signal: controller.signal });
        if (!alive || sessionRef.current !== session || !session.alive) return;
        if (report.failed > 0) {
          setError(errorText());
        } else {
          setLastSyncedAt(nowRef.current());
          setError(null);
        }
        setRefreshSeq((value) => value + 1);
      } catch {
        if (!alive || sessionRef.current !== session || !session.alive) return;
        setError(errorText());
      } finally {
        if (alive && sessionRef.current === session && session.alive) {
          setActive((value) => Math.max(0, value - 1));
        }
      }
    })();
    return () => {
      alive = false;
      controller.abort();
      if (revoke !== null) {
        revoke();
        revoke = null;
      }
    };
  }, [deps, accountKey, email, openSeq, errorText]);

  const papers = useMemo<readonly DraftRecord[]>(() => {
    if (deps === undefined || accountKey === null || caseId === null) return [];
    try {
      return papersOfCase(caseId, drafts);
    } catch {
      return [];
    }
  }, [deps, accountKey, caseId, drafts]);

  const change = useCallback(async (next: (record: CaseRecord) => CaseRecord): Promise<boolean> => {
    if (deps === undefined) return false;
    const session = sessionRef.current;
    // A callback kept from the account (or case) that was open before a switch writes nothing anywhere.
    if (session === null || !session.alive || session.key !== accountKey) return false;
    const id = caseId;
    if (id === null) return false;
    const current = (): boolean => session.alive && sessionRef.current === session;
    setActive((value) => value + 1);
    try {
      let store = session.store;
      if (store === null) {
        const opened = await session.open;
        if (opened === null || !current()) return false;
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
        if (current()) setError(errorText());
        return false;
      }
      if (!wrote || stored === null || stored === undefined) return false;
      if (current()) {
        setRecord(stored);
        setError(null);
      }
      return true;
    } finally {
      if (current()) setActive((value) => Math.max(0, value - 1));
    }
  }, [deps, accountKey, caseId, errorText]);

  const off = deps === undefined || accountKey === null;
  return {
    record: off ? null : record,
    papers,
    lastSyncedAt: off ? null : lastSyncedAt,
    busy: !off && active > 0,
    error: off ? null : error,
    change,
  };
};
