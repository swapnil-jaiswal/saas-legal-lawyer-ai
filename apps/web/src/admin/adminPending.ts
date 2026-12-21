// Admin page, piece SF3: a change whose answer was lost keeps its idempotency id in the admin app's memory (never
// storage), keyed by the advocate and the values of the change, until Refresh has read the overview again.
// An unanswered renewal is the one exception: it is kept in sessionStorage, keyed by a SHA-256 of the address (never
// the address itself), so it survives sign-out and sign-in in the same tab, and is dropped after 24 hours or once
// answered. Storage that throws or holds damaged data is ignored; it never breaks the page.
import { createContext, useContext, useRef } from 'react';
import type { AdminService, BonusKind } from '@arzi/core/apiAdmin';

/** Shown instead of minting a new id when an earlier change with the same values has an unknown outcome. */
export const PENDING_CHANGE_TEXT = 'The last change may have gone through. Refresh before trying again.';

/** Shown when Retry's kept id is gone (after Refresh or a settled refusal): Retry sends nothing, never a new request. */
export const RETRY_GONE_TEXT = 'Refresh before trying again.';

export interface PendingStore {
  /** The kept id of a change whose answer was lost, or null. */
  get(key: string): string | null;
  /** Keeps the id of a change sent but not yet answered. */
  keep(key: string, id: string): void;
  /** A definite answer arrived (applied, repeat or a refusal that applied nothing). */
  settle(key: string): void;
  /** Refresh read the overview again. */
  settleAll(): void;
}

export const createPendingStore = (): PendingStore => {
  const ids = new Map<string, string>();
  return {
    get: (key) => ids.get(key) ?? null,
    keep: (key, id) => {
      ids.set(key, id);
    },
    settle: (key) => {
      ids.delete(key);
    },
    settleAll: () => {
      ids.clear();
    },
  };
};

/** A renewal sent for one advocate whose answer is not known yet: on its way, or lost. */
export interface OpenRenewal {
  /** The change itself (renewKey). */
  key: string;
  id: string;
  /** The number of the allowance the page showed at the first try. Every repeat under this id carries the same one. */
  seenN: number;
  inFlight: boolean;
}

/** Shown when another renewal is asked for while an earlier one had no answer: the period on screen was read again. */
export const RENEWAL_CHECK_TEXT = 'The last renewal may have gone through. The allowance shown here was just read again: '
  + 'check it, and renew only if it is still needed.';

// ---- an unanswered renewal across sign-out and sign-in (same tab) ----------------------------------------------

/** sessionStorage key: one small file of unanswered renewals, each keyed by a SHA-256 of the address. */
export const RENEWAL_STORAGE_KEY = 'arzi.admin.renewal';
/** A stored renewal older than this is dropped. */
export const RENEWAL_TTL_MS = 24 * 60 * 60 * 1000;
const RENEWAL_STORAGE_VERSION = 1;

export interface StoredRenewal {
  /** SHA-256 (hex) of the advocate's address: the address itself is never stored. */
  emailSha256: string;
  id: string;
  seenN: number;
  atMs: number;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr = (value: number, bits: number): number => (value >>> bits) | (value << (32 - bits));

/** Lower-case hex SHA-256 of the UTF-8 text. Synchronous so a stored renewal is matched with no race. */
export const sha256Hex = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  const length = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(length);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(length - 8, Math.floor(bytes.length / 0x20000000), false);
  view.setUint32(length - 4, (bytes.length << 3) >>> 0, false);
  let h0 = 0x6a09e667; let h1 = 0xbb67ae85; let h2 = 0x3c6ef372; let h3 = 0xa54ff53a;
  let h4 = 0x510e527f; let h5 = 0x9b05688c; let h6 = 0x1f83d9ab; let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let offset = 0; offset < length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const hex = (value: number): string => value.toString(16).padStart(8, '0');
  return [h0, h1, h2, h3, h4, h5, h6, h7].map(hex).join('');
};

type RenewalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The browser's sessionStorage, or null when the browser blocks site data (the getter itself can throw). */
const renewalStorage = (): RenewalStorage | null => {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
};

const isHex64 = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

const parseStoredRenewal = (value: unknown, nowMs: number): StoredRenewal | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (!isHex64(row['emailSha256'])) return null;
  if (typeof row['id'] !== 'string' || row['id'] === '') return null;
  if (typeof row['seenN'] !== 'number' || !Number.isSafeInteger(row['seenN']) || row['seenN'] < 0) return null;
  if (typeof row['atMs'] !== 'number' || !Number.isFinite(row['atMs'])) return null;
  const age = nowMs - row['atMs'];
  if (!(age >= 0) || age >= RENEWAL_TTL_MS) return null;
  return { emailSha256: row['emailSha256'], id: row['id'], seenN: row['seenN'], atMs: row['atMs'] };
};

const writeStoredRenewals = (store: RenewalStorage | null, renewals: StoredRenewal[]): void => {
  if (store === null) return;
  try {
    if (renewals.length === 0) store.removeItem(RENEWAL_STORAGE_KEY);
    else store.setItem(RENEWAL_STORAGE_KEY, JSON.stringify({ v: RENEWAL_STORAGE_VERSION, renewals }));
  } catch {
    // Storage blocked or full: the page goes on without it.
  }
};

/** The valid, unexpired stored renewals. Damaged or expired data is dropped quietly and never throws. */
export const readStoredRenewals = (
  nowMs: number = Date.now(), store: RenewalStorage | null = renewalStorage(),
): StoredRenewal[] => {
  if (store === null) return [];
  let raw: string | null;
  try {
    raw = store.getItem(RENEWAL_STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    writeStoredRenewals(store, []);
    return [];
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    writeStoredRenewals(store, []);
    return [];
  }
  const file = parsed as Record<string, unknown>;
  if (file['v'] !== RENEWAL_STORAGE_VERSION || !Array.isArray(file['renewals'])) {
    writeStoredRenewals(store, []);
    return [];
  }
  const renewals: StoredRenewal[] = [];
  for (const item of file['renewals']) {
    const record = parseStoredRenewal(item, nowMs);
    if (record !== null) renewals.push(record);
  }
  if (renewals.length !== file['renewals'].length) writeStoredRenewals(store, renewals);
  return renewals;
};

const rememberRenewal = (
  email: string, renewal: { id: string; seenN: number }, atMs: number, store = renewalStorage(),
): void => {
  if (store === null) return;
  const hash = sha256Hex(email);
  const next = readStoredRenewals(atMs, store).filter((row) => row.emailSha256 !== hash);
  next.push({ emailSha256: hash, id: renewal.id, seenN: renewal.seenN, atMs });
  writeStoredRenewals(store, next);
};

const forgetRenewal = (
  email: string, id: string, nowMs: number = Date.now(), store = renewalStorage(),
): void => {
  if (store === null) return;
  const hash = sha256Hex(email);
  const renewals = readStoredRenewals(nowMs, store);
  const next = renewals.filter((row) => !(row.emailSha256 === hash && row.id === id));
  if (next.length !== renewals.length) writeStoredRenewals(store, next);
};

const restoredRenewal = (
  email: string, nowMs: number = Date.now(), store = renewalStorage(),
): StoredRenewal | null => {
  if (store === null) return null;
  const hash = sha256Hex(email);
  return readStoredRenewals(nowMs, store).find((row) => row.emailSha256 === hash) ?? null;
};

/** The unanswered renewals map. Set writes the renewal to sessionStorage (with the address hashed); delete drops
 *  it once answered; get restores a stored renewal for that advocate after sign-out and sign-in in the same tab.
 *  A restored renewal never carries the key of a new request, so the next Renew reads again and asks to check. */
class RememberedRenewals extends Map<string, OpenRenewal> {
  override get(email: string): OpenRenewal | undefined {
    const current = super.get(email);
    if (current !== undefined) return current;
    const stored = restoredRenewal(email);
    if (stored === null) return undefined;
    const restored: OpenRenewal = {
      key: `renew-restored|${email}|${stored.id}`,
      id: stored.id,
      seenN: stored.seenN,
      inFlight: false,
    };
    super.set(email, restored);
    return restored;
  }

  override set(email: string, renewal: OpenRenewal): this {
    super.set(email, renewal);
    // Only a renewal whose answer was lost (no longer on its way) is remembered in storage; one still in flight is
    // not yet an unanswered change and never outlives a reload on its own.
    if (!renewal.inFlight) rememberRenewal(email, renewal, Date.now());
    return this;
  }

  override delete(email: string): boolean {
    const earlier = super.get(email);
    const removed = super.delete(email);
    if (removed && earlier !== undefined) forgetRenewal(email, earlier.id);
    return removed;
  }
}

const openRenewalMaps = new WeakMap<PendingStore, Map<string, OpenRenewal>>();

/** The unanswered renewals by advocate, one at most for each. The requests list and the drawer share them, and unlike
 *  the store's ids they outlive a Refresh, so one renewal never goes out under two ids. */
export const openRenewals = (store: PendingStore): Map<string, OpenRenewal> => {
  const found = openRenewalMaps.get(store);
  if (found !== undefined) return found;
  const created = new RememberedRenewals();
  openRenewalMaps.set(store, created);
  return created;
};

/** One renewal by its values. A plain renewal carries none, wherever on the page it was asked for. */
export const renewKey = (email: string, plan: { microUsd: number; drafts: number; days: number } | null,
  keep: boolean): string =>
  `renew|${email}|${plan === null ? 'stored' : `${plan.microUsd}|${plan.drafts}|${plan.days}`}|${keep ? 'keep' : 'once'}`;

export const giveKey = (email: string, kind: BonusKind, amount: number): string =>
  `give|${email}|${kind}|${String(amount)}`;

export const addKey = (email: string): string => `allow-add|${email.trim().toLowerCase()}`;

export const removeKey = (email: string): string => `allow-remove|${email.trim().toLowerCase()}`;

export const pauseKey = (service: AdminService, paused: boolean): string =>
  `pause|${service}|${String(paused)}`;

/** AdminApp keeps one store in memory and hands it down; a component rendered alone gets its own. */
export const AdminPendingContext = createContext<PendingStore | null>(null);

export const usePendingStore = (given?: PendingStore): PendingStore => {
  const fromContext = useContext(AdminPendingContext);
  const local = useRef<PendingStore | null>(null);
  if (given !== undefined) return given;
  if (fromContext !== null) return fromContext;
  if (local.current === null) local.current = createPendingStore();
  return local.current;
};
