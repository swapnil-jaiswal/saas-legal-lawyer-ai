import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { DeviceId, DraftRecord } from '@arzi/core/types';
import type { DraftStore, OpenDraftStore } from '../contract';

/** The single object store in a draft database. */
interface DraftDb extends DBSchema {
  drafts: { key: string; value: DraftRecord };
}

const STORE_NAME = 'drafts';
const DB_PREFIX = 'arzi-';
const DB_VERSION = 1;

const openDb = (name: string): Promise<IDBPDatabase<DraftDb>> =>
  openDB<DraftDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // No keyPath: put() supplies meta.id as the key, so the id inside the
        // record stays the single source of truth.
        db.createObjectStore(STORE_NAME);
      }
    },
  });

/** Same keys and the same count for each: order never matters. */
const sameVersions = (a: Record<string, number>, b: Record<string, number>): boolean => {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]);
};

const bumpVersions = (versions: Record<string, number>, device: DeviceId): Record<string, number> => ({
  ...versions,
  [device]: (versions[device] ?? 0) + 1,
});

/**
 * Opens (or creates) the draft database for one account. The name comes from
 * the account key (the session's sub), never from the email, so two accounts on
 * one browser never share a database.
 *
 * list() and all() include tombstones; callers filter on `meta.deleted`.
 * Records are stored exactly as given: putting a record does not bump its
 * revision or touch updatedAt, so revision stays a caller-owned field.
 */
export const openDraftStore: OpenDraftStore = async (accountKey) => {
  if (typeof accountKey !== 'string' || accountKey.trim() === '') {
    throw new TypeError('openDraftStore needs a non-empty account key');
  }

  const db = await openDb(DB_PREFIX + accountKey);

  const store: DraftStore = {
    async list() {
      const records = await db.getAll(STORE_NAME);
      return records.map((record) => record.meta);
    },

    async get(id) {
      const record = await db.get(STORE_NAME, id);
      return record ?? null;
    },

    async put(record) {
      const id = record?.meta?.id;
      if (typeof id !== 'string' || id === '') {
        throw new TypeError('a draft record needs a non-empty meta.id');
      }
      // put creates only: an id that is already stored, tombstone included, keeps
      // its record and this call writes nothing.
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const existing = await tx.store.get(id);
      if (existing !== undefined) {
        await tx.done;
        throw new Error(`a draft with id ${id} is already stored`);
      }
      await tx.store.put(record, id);
      await tx.done;
    },

    async replaceIf(id, expected, next) {
      // Read the stored record and write `next` in one readwrite transaction, so
      // no other write can slip in between the check and the write.
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const existing = await tx.store.get(id);

      const matches = expected === null ? existing === undefined : existing !== undefined && sameVersions(existing.meta.versions, expected);
      if (!matches) {
        await tx.done;
        return false;
      }

      await tx.store.put(next, id);
      await tx.done;
      return true;
    },

    async remove(id, expected, device, now) {
      // The tombstone is written over the record read in the same transaction, and only when it
      // still holds the versions the advocate saw: an edit made elsewhere is never deleted unseen.
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const existing = await tx.store.get(id);
      // Nothing to mark deleted: a missing id, or one already deleted.
      if (existing === undefined || existing.meta.deleted) {
        await tx.done;
        return true;
      }
      if (!sameVersions(existing.meta.versions, expected)) {
        await tx.done;
        return false;
      }

      const versions = bumpVersions(existing.meta.versions, device);
      const revision = Object.values(versions).reduce((sum, count) => sum + count, 0);
      await tx.store.put(
        { ...existing, meta: { ...existing.meta, deleted: true, versions, revision, updatedAt: now } },
        id,
      );
      await tx.done;
      return true;
    },

    async all() {
      return db.getAll(STORE_NAME);
    },
  };

  return store;
};
