// The client question panel's ticks and typed first line, kept with the draft on this device only (never in the draft,
// never synced, never sent). Per account and per draft, under the local storage the app already guards.
import { safeStorage } from '../../auth/safeStorage';
import type { GuardedStorage } from '../../auth/safeStorage';

export interface ClientQuestionsMemo {
  /** Only the ticks the advocate changed by hand, so a question that arrives later starts with its own suggestion. */
  ticks: Record<string, boolean>;
  /** The typed first line, or null while the interface language's own line is shown. */
  opening: string | null;
}

// Not named ..._KEY: the privacy check reads such a constant as a secret.
const CLIENT_QUESTIONS_MEMO_PREFIX = 'arzi.clientQuestionsMemo.';

const storageOrNull = (): GuardedStorage | null => {
  try {
    return safeStorage('local');
  } catch {
    return null;
  }
};

const memoStorageKey = (accountKey: string, draftId: string): string =>
  `${CLIENT_QUESTIONS_MEMO_PREFIX}${encodeURIComponent(accountKey)}.${encodeURIComponent(draftId)}`;

const cleanMemo = (value: unknown): ClientQuestionsMemo => {
  if (typeof value !== 'object' || value === null) return { ticks: {}, opening: null };
  const raw = value as Record<string, unknown>;
  const ticks: Record<string, boolean> = {};
  if (typeof raw.ticks === 'object' && raw.ticks !== null && !Array.isArray(raw.ticks)) {
    for (const [id, tick] of Object.entries(raw.ticks as Record<string, unknown>)) {
      if (typeof tick === 'boolean') ticks[id] = tick;
    }
  }
  return { ticks, opening: typeof raw.opening === 'string' ? raw.opening : null };
};

const isEmptyMemo = (memo: ClientQuestionsMemo): boolean =>
  Object.keys(memo.ticks).length === 0 && memo.opening === null;

/** The saved ticks and first line for one draft of one account, or null when nothing was kept or it cannot be read. */
export const readClientQuestionsMemo = (accountKey: string, draftId: string): ClientQuestionsMemo | null => {
  if (accountKey === '' || draftId === '') return null;
  const store = storageOrNull();
  if (store === null) return null;
  let key: string;
  try {
    key = memoStorageKey(accountKey, draftId);
  } catch {
    // A draft id with a lone surrogate cannot be a key: nothing was stored under it.
    return null;
  }
  try {
    const raw = store.getItem(key);
    if (typeof raw !== 'string') return null;
    const memo = cleanMemo(JSON.parse(raw) as unknown);
    return isEmptyMemo(memo) ? null : memo;
  } catch {
    return null;
  }
};

/** Saves one draft's ticks and first line on this device; reports true only after the value reads back. */
export const saveClientQuestionsMemo = (accountKey: string, draftId: string, memo: ClientQuestionsMemo): boolean => {
  if (accountKey === '' || draftId === '') return false;
  const store = storageOrNull();
  if (store === null) return false;
  let key: string;
  try {
    key = memoStorageKey(accountKey, draftId);
  } catch {
    return false;
  }
  const clean = cleanMemo(memo);
  try {
    if (isEmptyMemo(clean)) {
      store.removeItem(key);
      return store.getItem(key) === null || store.getItem(key) === undefined;
    }
    store.setItem(key, JSON.stringify(clean));
    const back = readClientQuestionsMemo(accountKey, draftId);
    return back !== null && JSON.stringify(back) === JSON.stringify(clean);
  } catch {
    return false;
  }
};

/** Forgets one draft's ticks and first line on this device. */
export const clearClientQuestionsMemo = (accountKey: string, draftId: string): void => {
  if (accountKey === '' || draftId === '') return;
  const store = storageOrNull();
  if (store === null) return;
  try {
    store.removeItem(memoStorageKey(accountKey, draftId));
  } catch {
    // Nothing stored that this call can remove, or the key itself is unusable.
  }
};

/** Forgets the memos of one account whose draft is no longer there; another account's and a kept draft's stay. */
export const clearGoneClientQuestionsMemos = (accountKey: string, presentDraftIds: ReadonlySet<string>): void => {
  if (accountKey === '') return;
  try {
    const local = typeof window === 'undefined' ? null : window.localStorage;
    if (local === null) return;
    const prefix = `${CLIENT_QUESTIONS_MEMO_PREFIX}${encodeURIComponent(accountKey)}.`;
    const kept = new Set([...presentDraftIds].map((id) => encodeURIComponent(id)));
    const keys: string[] = [];
    for (let at = 0; at < local.length; at += 1) {
      const key = local.key(at);
      if (key !== null && key.startsWith(prefix) && !kept.has(key.slice(prefix.length))) keys.push(key);
    }
    for (const key of keys) local.removeItem(key);
  } catch {
    // Nothing stored that this call can remove, or the browser refuses storage.
  }
};

/** Forgets every draft's ticks and first line of one account on this device (sign-out); no other account's. */
export const clearAllClientQuestionsMemos = (accountKey: string): void => {
  if (accountKey === '') return;
  try {
    const local = typeof window === 'undefined' ? null : window.localStorage;
    if (local === null) return;
    const prefix = `${CLIENT_QUESTIONS_MEMO_PREFIX}${encodeURIComponent(accountKey)}.`;
    const keys: string[] = [];
    for (let at = 0; at < local.length; at += 1) {
      const key = local.key(at);
      if (key !== null && key.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) local.removeItem(key);
  } catch {
    // Nothing stored that this call can remove, or the browser refuses storage.
  }
};
