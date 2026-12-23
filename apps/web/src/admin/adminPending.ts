// Admin page, piece SF3: a change whose answer was lost keeps its idempotency id in the admin app's memory (never
// storage), keyed by the advocate and the values of the change, until Refresh has read the overview again.
// An unanswered renewal is the one exception: it is kept in sessionStorage, keyed by a SHA-256 of a fixed random
// salt for this session and the address (never the address itself or its unsalted hash), so it survives sign-out
// and sign-in in the same tab, and is dropped after 24 hours or once answered. A v1 entry written by an earlier page
// (which hashed the address without a salt and kept no plan) is converted instead of dropped, as an entry of unknown
// kind that is matched by its old unsalted hash. Storage that throws or holds damaged data is ignored; it never
// breaks the page.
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
  /** A mark for a Refresh sent at this moment: only ids kept before this mark are dropped by settleBefore. */
  mark(): number;
  /** A Refresh that was sent with this mark has been applied: drops only the ids kept before it, so an id kept
   *  while that Refresh was on its way (after it was sent) stays. */
  settleBefore(mark: number): void;
}

export const createPendingStore = (): PendingStore => {
  // Each kept id carries the order in which it was kept, so a Refresh drops only the ids recorded before it was sent.
  const ids = new Map<string, { id: string; at: number }>();
  let clock = 0;
  return {
    get: (key) => ids.get(key)?.id ?? null,
    keep: (key, id) => {
      clock += 1;
      ids.set(key, { id, at: clock });
    },
    settle: (key) => {
      ids.delete(key);
    },
    settleAll: () => {
      ids.clear();
    },
    mark: () => clock,
    settleBefore: (mark) => {
      for (const [key, entry] of ids) {
        if (entry.at <= mark) ids.delete(key);
      }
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

/** Shown when the relay answers "repeat": the earlier renewal was applied; this press applied nothing new. */
export const RENEWAL_WENT_THROUGH_TEXT = 'The earlier renewal had gone through.';

// ---- an unanswered renewal across sign-out and sign-in (same tab) ----------------------------------------------

/** sessionStorage key: one small file of unanswered renewals, salted and keyed by a hash of the address. */
export const RENEWAL_STORAGE_KEY = 'arzi.admin.renewal';
/** A stored renewal older than this is dropped. */
export const RENEWAL_TTL_MS = 24 * 60 * 60 * 1000;
const RENEWAL_STORAGE_VERSION = 2;
const SALT_BYTES = 32;

export interface RenewalPlanChange {
  microUsd: number;
  drafts: number;
  days: number;
}

export interface StoredRenewal {
  /** SHA-256 (hex) of the session's salt and the advocate's address: neither the address nor its unsalted hash is
   *  stored. For an entry converted from v1 (`legacyUnsalted`) this is the old unsalted SHA-256 of the address,
   *  kept only until that entry expires or is answered. */
  emailHash: string;
  /** True for an entry converted from storage version 1: its emailHash is the old unsalted hash, so it is matched
   *  against the unsalted hash of the address; its request is unknown. */
  legacyUnsalted: boolean;
  id: string;
  seenN: number;
  atMs: number;
  /** The plan the lost renewal asked for, or null when it kept the stored plan. */
  plan: RenewalPlanChange | null;
  /** Whether the lost renewal also asked to save the plan for the next period. */
  keep: boolean;
  /** False for an entry stored before plan and keep were kept: such an entry is never taken to be plain. */
  requestKnown: boolean;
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

/** A fresh random salt in lower-case hex for this session's stored renewals, or null when the browser has no secure
 *  random: without a salt nothing is stored. */
const newSaltHex = (): string | null => {
  const bytes = new Uint8Array(SALT_BYTES);
  try {
    globalThis.crypto.getRandomValues(bytes);
  } catch {
    return null;
  }
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
};

/** The stored address hash: salted with the entry's fixed session salt, so a precomputed table of address hashes
 *  cannot be matched against it. It does not stop someone who reads the entry from testing guessed addresses. */
const hashEmail = (email: string, salt: string): string => sha256Hex(`${salt}\n${email}`);

/** The plan change and save flag carried by a renewal key, or null when the key is not one for this address.
 *  Parsed from the ends: the fields after the address have fixed shapes (`stored|keep`, `stored|once`,
 *  `<microUsd>|<drafts>|<days>|keep` or `<microUsd>|<drafts>|<days>|once`), so an address that itself contains `|`
 *  keeps working and keys of plain addresses already stored are unchanged. */
const requestOfKey = (key: string, email: string): { plan: RenewalPlanChange | null; keep: boolean } | null => {
  const prefix = 'renew|';
  if (!key.startsWith(prefix)) return null;
  const parts = key.slice(prefix.length).split('|');
  if (parts.length < 3) return null;
  const flag = parts[parts.length - 1];
  if (flag !== 'keep' && flag !== 'once') return null;
  const keep = flag === 'keep';
  if (parts[parts.length - 2] === 'stored') {
    if (parts.slice(0, -2).join('|') !== email) return null;
    return { plan: null, keep };
  }
  if (parts.length < 5) return null;
  const [microUsdText, draftsText, daysText] = parts.slice(-4, -1) as [string, string, string];
  if (parts.slice(0, -4).join('|') !== email) return null;
  if (![microUsdText, draftsText, daysText].every((text) => /^\d+$/.test(text))) return null;
  const plan: RenewalPlanChange = {
    microUsd: Number(microUsdText), drafts: Number(draftsText), days: Number(daysText),
  };
  if (![plan.microUsd, plan.drafts, plan.days].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    return null;
  }
  return { plan, keep };
};

const validBaseRenewal = (
  emailHash: unknown, id: unknown, seenN: unknown, atMs: unknown, nowMs: number,
): { emailHash: string; id: string; seenN: number; atMs: number } | null => {
  if (!isHex64(emailHash)) return null;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof seenN !== 'number' || !Number.isSafeInteger(seenN) || seenN < 0) return null;
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return null;
  const age = nowMs - atMs;
  if (!(age >= 0) || age >= RENEWAL_TTL_MS) return null;
  return { emailHash, id, seenN, atMs };
};

/** A v1 entry (unsalted address hash, no plan or save flag): converted to an entry of unknown kind. */
const parseLegacyRenewal = (value: unknown, nowMs: number): StoredRenewal | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const base = validBaseRenewal(row['emailSha256'], row['id'], row['seenN'], row['atMs'], nowMs);
  if (base === null) return null;
  return { ...base, legacyUnsalted: true, plan: null, keep: false, requestKnown: false };
};

const parseStoredRenewal = (value: unknown, nowMs: number): StoredRenewal | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if ('legacyUnsalted' in row && typeof row['legacyUnsalted'] !== 'boolean') return null;
  const legacyUnsalted = row['legacyUnsalted'] === true;
  const base = validBaseRenewal(row['emailHash'], row['id'], row['seenN'], row['atMs'], nowMs);
  if (base === null) return null;
  const hasPlan = 'plan' in row;
  const hasKeep = 'keep' in row;
  if (hasPlan !== hasKeep) return null;
  // A converted v1 entry is always of unknown kind; it never carries a plan or a save flag.
  if (legacyUnsalted && (hasPlan || hasKeep)) return null;
  let plan: RenewalPlanChange | null = null;
  let keep = false;
  let requestKnown = false;
  if (hasPlan) {
    const planValue = row['plan'];
    const keepValue = row['keep'];
    if (typeof keepValue !== 'boolean') return null;
    if (planValue !== null) {
      if (typeof planValue !== 'object' || Array.isArray(planValue)) return null;
      const fields = planValue as Record<string, unknown>;
      const microUsd = fields['microUsd']; const drafts = fields['drafts']; const days = fields['days'];
      if (![microUsd, drafts, days].every((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0)) {
        return null;
      }
      plan = { microUsd: microUsd as number, drafts: drafts as number, days: days as number };
    }
    keep = keepValue;
    requestKnown = true;
  }
  return { ...base, legacyUnsalted, plan, keep, requestKnown };
};

interface StoredRenewalFile {
  /** Fixed random salt for this session's stored renewals, kept in the same entry. */
  salt: string;
  renewals: StoredRenewal[];
}

const writeStoredRenewals = (store: RenewalStorage | null, file: StoredRenewalFile | null): void => {
  if (store === null) return;
  try {
    if (file === null || file.renewals.length === 0) store.removeItem(RENEWAL_STORAGE_KEY);
    else {
      // requestKnown is in-memory only: an entry stored before plan and keep were written keeps omitting them, so it
      // still reads back as unknown rather than as plain. An entry converted from v1 keeps its old unsalted address
      // hash, marked legacyUnsalted, only until it expires or is answered; everything is stored in v2.
      const renewals = file.renewals.map((row) => ({
        emailHash: row.emailHash, id: row.id, seenN: row.seenN, atMs: row.atMs,
        ...(row.legacyUnsalted ? { legacyUnsalted: true } : {}),
        ...(row.requestKnown ? { plan: row.plan, keep: row.keep } : {}),
      }));
      store.setItem(RENEWAL_STORAGE_KEY,
        JSON.stringify({ v: RENEWAL_STORAGE_VERSION, salt: file.salt, renewals }));
    }
  } catch {
    // Storage blocked or full: the page goes on without it.
  }
};

/** The stored file: its fixed session salt and the valid, unexpired renewals. Damaged or expired data is dropped
 *  quietly and never throws. */
const readStoredFile = (
  nowMs: number = Date.now(), store: RenewalStorage | null = renewalStorage(),
): StoredRenewalFile | null => {
  if (store === null) return null;
  let raw: string | null;
  try {
    raw = store.getItem(RENEWAL_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    writeStoredRenewals(store, null);
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    writeStoredRenewals(store, null);
    return null;
  }
  const file = parsed as Record<string, unknown>;
  if (file['v'] === 1 && Array.isArray(file['renewals'])) {
    // A v1 file has no salt and no plan or save flag. Convert its valid entries to entries of UNKNOWN kind matched
    // by the old unsalted hash; they are stored in v2 on the next write.
    const renewals: StoredRenewal[] = [];
    for (const item of file['renewals']) {
      const record = parseLegacyRenewal(item, nowMs);
      if (record !== null) renewals.push(record);
    }
    if (renewals.length === 0) {
      writeStoredRenewals(store, null);
      return null;
    }
    const salt = newSaltHex();
    if (salt === null) return null;
    return { salt, renewals };
  }
  if (file['v'] !== RENEWAL_STORAGE_VERSION || !isHex64(file['salt']) || !Array.isArray(file['renewals'])) {
    writeStoredRenewals(store, null);
    return null;
  }
  const renewals: StoredRenewal[] = [];
  for (const item of file['renewals']) {
    const record = parseStoredRenewal(item, nowMs);
    if (record !== null) renewals.push(record);
  }
  const kept: StoredRenewalFile = { salt: file['salt'], renewals };
  if (renewals.length !== file['renewals'].length) writeStoredRenewals(store, kept);
  return kept;
};

/** The valid, unexpired stored renewals. Damaged or expired data is dropped quietly and never throws. */
export const readStoredRenewals = (
  nowMs: number = Date.now(), store: RenewalStorage | null = renewalStorage(),
): StoredRenewal[] => readStoredFile(nowMs, store)?.renewals ?? [];

/** Whether a stored entry belongs to the address: salted hash for v2 entries, old unsalted hash for v1 converts. */
const matchesEmail = (row: StoredRenewal, email: string, salt: string): boolean =>
  row.legacyUnsalted ? row.emailHash === sha256Hex(email) : row.emailHash === hashEmail(email, salt);

const rememberRenewal = (
  email: string, renewal: OpenRenewal, atMs: number, store = renewalStorage(),
): void => {
  if (store === null) return;
  const file = readStoredFile(atMs, store);
  const salt = file?.salt ?? newSaltHex();
  if (salt === null) return;
  const hash = hashEmail(email, salt);
  const next = (file?.renewals ?? []).filter((row) => !matchesEmail(row, email, salt));
  const request = requestOfKey(renewal.key, email);
  next.push({
    emailHash: hash, legacyUnsalted: false, id: renewal.id, seenN: renewal.seenN, atMs,
    plan: request?.plan ?? null, keep: request?.keep ?? false, requestKnown: request !== null,
  });
  writeStoredRenewals(store, { salt, renewals: next });
};

const forgetRenewal = (
  email: string, id: string, nowMs: number = Date.now(), store = renewalStorage(),
): void => {
  if (store === null) return;
  const file = readStoredFile(nowMs, store);
  if (file === null) return;
  const next = file.renewals.filter((row) => !(matchesEmail(row, email, file.salt) && row.id === id));
  if (next.length !== file.renewals.length) writeStoredRenewals(store, { salt: file.salt, renewals: next });
};

const restoredRenewal = (
  email: string, nowMs: number = Date.now(), store = renewalStorage(),
): StoredRenewal | null => {
  if (store === null) return null;
  const file = readStoredFile(nowMs, store);
  if (file === null) return null;
  return file.renewals.find((row) => matchesEmail(row, email, file.salt)) ?? null;
};

/** A restored renewal that was not plainly stored carries this key so every press differs from it and takes the
 *  check-text path (read the figures again, then let the admin re-confirm). */
const RECHECK_PREFIX = 'renew-check|';

/** The unanswered renewals map. Set writes the renewal to sessionStorage (with the address salted and hashed); delete
 *  drops it once answered; get restores a stored renewal for that advocate after sign-out and sign-in in the same
 *  tab. Only a stored plain renewal is restored under the plain key, so one press sends it again under its kept id
 *  and the relay applies it at most once. One that carried a plan change or asked to save is never re-sent by one
 *  press: its key differs from every renewal the page can ask for, so the check text asks the admin to confirm. */
class RememberedRenewals extends Map<string, OpenRenewal> {
  private holders = 0;
  /** True once a mounted surface has held this map; a map that was never held remembers as before. */
  private everHeld = false;

  /** A mounted admin surface that can hold a renewal; the returned function releases it. A later hold re-opens it. */
  hold(): () => void {
    this.holders += 1;
    this.everHeld = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holders = Math.max(0, this.holders - 1);
    };
  }

  override get(email: string): OpenRenewal | undefined {
    const current = super.get(email);
    if (current !== undefined) return current;
    const stored = restoredRenewal(email);
    if (stored === null) return undefined;
    const plain = stored.requestKnown && stored.plan === null && !stored.keep;
    const restored: OpenRenewal = {
      key: plain ? renewKey(email, null, false) : `${RECHECK_PREFIX}${email}`,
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
    // not yet an unanswered change and never outlives a reload on its own. While a mounted surface holds the map
    // (holders > 0) a lost renewal is remembered; after sign-out (every holder unmounted) a late answer is not
    // remembered, and a later hold (sign-in, or the drawer reopening) opens the memory again.
    if ((this.holders > 0 || !this.everHeld) && !renewal.inFlight) rememberRenewal(email, renewal, Date.now());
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

/** Keeps the renewal memory open while a mounted admin surface (the app or the drawer) is on screen; once the last
 *  one unmounts, as on sign-out, a late renewal answer is not stored for the next sign-in. */
export const holdOpenRenewals = (store: PendingStore): (() => void) => {
  const found = openRenewals(store);
  return found instanceof RememberedRenewals ? found.hold() : () => undefined;
};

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
