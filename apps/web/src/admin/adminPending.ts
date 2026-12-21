// Admin page, piece SF3: a change whose answer was lost keeps its idempotency id in the admin app's memory (never
// storage), keyed by the advocate and the values of the change, until Refresh has read the overview again.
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
