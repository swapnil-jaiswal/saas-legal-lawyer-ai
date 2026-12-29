import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { DeviceId, DraftRecord } from '@arzi/core/types';
import { repairDraft } from '@arzi/core/draftRepair';
import { UnreadableDraftError, type DraftStore, type OpenDraftStore, type UnreadableDraft } from '../contract';

/** The single object store in a draft database. */
interface DraftDb extends DBSchema {
  drafts: { key: string; value: DraftRecord };
}

const STORE_NAME = 'drafts';
const DB_PREFIX = 'arzi-';
const DB_VERSION = 1;

const openDb = (name: string, onDropped: () => void): Promise<IDBPDatabase<DraftDb>> =>
  openDB<DraftDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // No keyPath: put() supplies meta.id as the key, so the id inside the
        // record stays the single source of truth.
        db.createObjectStore(STORE_NAME);
      }
    },
    // Another tab is upgrading or deleting the database, or the browser dropped
    // the connection: let go of it so the next call opens it again.
    blocking: onDropped,
    terminated: onDropped,
  });

/** The error db.transaction throws when the browser has dropped the connection without an event. */
const isDroppedConnection = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'InvalidStateError';

/** An error a request or transaction raises when the connection it ran on has stopped working (iOS Safari UnknownError). */
const isLostDuringRequest = (err: unknown): boolean => {
  if (typeof err !== 'object' || err === null) return false;
  const name = (err as { name?: unknown }).name;
  return name === 'UnknownError' || name === 'InvalidStateError';
};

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
 * The stored record repaired, or null when its details are missing or name no draft. Such a record cannot be listed,
 * opened or synced, so every read leaves it out and the other drafts still open; it stays stored and no write of this
 * store replaces it.
 */
const readable = (stored: DraftRecord): DraftRecord | null => {
  const meta: unknown = (stored as { meta?: unknown } | null)?.meta;
  if (typeof meta !== 'object' || meta === null) return null;
  const { id } = meta as { id?: unknown };
  if (typeof id !== 'string' || id.trim() === '') return null;
  const repaired = repairDraft(stored);
  // A record of another schema version cannot be listed, opened, backed up or synced: repairDraft leaves its form
  // alone, so it is named damaged like any other record this build cannot read.
  // So is a record whose body is no object: a backup refuses it, and listed as a draft it would stop the whole file.
  const { schemaVersion, body } = repaired as { schemaVersion?: unknown; body?: unknown };
  return schemaVersion === 1 && typeof body === 'object' && body !== null && !Array.isArray(body) ? repaired : null;
};

const readableOnes = (records: DraftRecord[]): DraftRecord[] =>
  records.map(readable).filter((record): record is DraftRecord => record !== null);

/** The damaged record with the title and date it still holds, for the advocate to know it by. */
const damagedOf = (key: string, record: unknown): UnreadableDraft => {
  const meta = (record as { meta?: { title?: unknown; updatedAt?: unknown } | null } | null)?.meta;
  const title = typeof meta?.title === 'string' && meta.title.trim() !== '' ? meta.title.trim() : null;
  const updatedAt = typeof meta?.updatedAt === 'string' && Number.isFinite(Date.parse(meta.updatedAt)) ? meta.updatedAt : null;
  return { key, title, updatedAt, record };
};

/**
 * Opens (or creates) the draft database for one account. The name comes from
 * the account key (the session's sub), never from the email, so two accounts on
 * one browser never share a database.
 *
 * list() and all() include tombstones; callers filter on `meta.deleted`.
 * Records are stored as given, except that every read and write goes through
 * repairDraft: a damaged detail is repaired on the way in, a read never writes,
 * and a record with nothing to repair is written as given. Putting a record does
 * not bump its revision or touch updatedAt, so revision stays a caller-owned field.
 */
export const openDraftStore: OpenDraftStore = async (accountKey) => {
  if (typeof accountKey !== 'string' || accountKey.trim() === '') {
    throw new TypeError('openDraftStore needs a non-empty account key');
  }

  const name = DB_PREFIX + accountKey;
  // The live connection, as one promise, so calls made together share one opening.
  let current: Promise<IDBPDatabase<DraftDb>> | null = null;

  // Lets go of a connection that is dead or must be closed. Only the current one is
  // cleared, so a late event from an older connection never throws away a newer one.
  const forget = (conn: Promise<IDBPDatabase<DraftDb>>): void => {
    if (current === conn) current = null;
    conn.then((db) => db.close(), () => undefined);
  };

  const connect = (): Promise<IDBPDatabase<DraftDb>> => {
    if (current) return current;
    const conn: Promise<IDBPDatabase<DraftDb>> = openDb(name, () => forget(conn));
    // A failed opening is not kept: the next call tries again.
    conn.catch(() => {
      if (current === conn) current = null;
    });
    current = conn;
    return conn;
  };

  // Starts one transaction and runs the call in it. When the browser has dropped the
  // connection, db.transaction throws before anything was read or written: then the
  // connection is reopened and the transaction started once more. Nothing is retried
  // after the transaction has started, because a write may already have landed; but if
  // the connection failed during the call it is forgotten, so the next call reopens.
  const withTx = async <M extends 'readonly' | 'readwrite', T>(
    mode: M,
    body: (tx: IDBPTransaction<DraftDb, [typeof STORE_NAME], M>) => Promise<T>,
  ): Promise<T> => {
    let conn = connect();
    const firstDb = await conn;
    let tx: IDBPTransaction<DraftDb, [typeof STORE_NAME], M>;
    try {
      tx = firstDb.transaction(STORE_NAME, mode);
    } catch (err) {
      if (!isDroppedConnection(err)) throw err;
      forget(conn);
      conn = connect();
      const db = await conn;
      try {
        tx = db.transaction(STORE_NAME, mode);
      } catch (err2) {
        forget(conn);
        throw err2;
      }
    }
    try {
      return await body(tx);
    } catch (err) {
      if (isLostDuringRequest(err)) forget(conn);
      throw err;
    }
  };

  // The first opening: its failure rejects this call, as before.
  await connect();

  const store: DraftStore = {
    async list() {
      const records = await withTx('readonly', (tx) => tx.store.getAll());
      return readableOnes(records).map((record) => record.meta);
    },

    async get(id) {
      const record = await withTx('readonly', (tx) => tx.store.get(id));
      if (record === undefined) return null;
      const read = readable(record);
      // Not null: a caller that is told there is no draft here would store another copy of it.
      if (read === null) throw new UnreadableDraftError();
      return read;
    },

    async put(record) {
      const id = record?.meta?.id;
      if (typeof id !== 'string' || id.trim() === '') {
        throw new TypeError('a draft record needs a non-empty meta.id');
      }
      // put creates only: an id that is already stored, tombstone included, keeps
      // its record and this call writes nothing.
      await withTx('readwrite', async (tx) => {
        const existing = await tx.store.get(id);
        if (existing !== undefined) {
          await tx.done;
          throw new Error(`a draft with id ${id} is already stored`);
        }
        await tx.store.put(repairDraft(record), id);
        await tx.done;
      });
    },

    async replaceIf(id, expected, next) {
      // Read the stored record and write `next` in one readwrite transaction, so
      // no other write can slip in between the check and the write.
      return withTx('readwrite', async (tx) => {
        const stored = await tx.store.get(id);
        const existing = stored === undefined ? undefined : readable(stored);
        // A record that cannot be read is never written over.
        if (existing === null) {
          await tx.done;
          return false;
        }

        const matches = expected === null ? existing === undefined : existing !== undefined && sameVersions(existing.meta.versions, expected);
        if (!matches) {
          await tx.done;
          return false;
        }

        await tx.store.put(repairDraft(next), id);
        await tx.done;
        return true;
      });
    },

    async remove(id, expected, device, now) {
      // The tombstone is written over the record read in the same transaction, and only when it
      // still holds the versions the advocate saw: an edit made elsewhere is never deleted unseen.
      return withTx('readwrite', async (tx) => {
        const stored = await tx.store.get(id);
        const existing = stored === undefined ? undefined : readable(stored);
        if (existing === null) {
          await tx.done;
          return false;
        }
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
      });
    },

    async all() {
      const records = await withTx('readonly', (tx) => tx.store.getAll());
      return readableOnes(records);
    },

    async unreadable() {
      // A set-aside record stays named until the advocate deals with it: a readable copy or a deletion under the same
      // id may be older than its words, so neither clears it.
      const [keys, records] = await withTx('readonly', async (tx) => Promise.all([tx.store.getAllKeys(), tx.store.getAll()]));
      return keys.flatMap((key, at) => {
        const record = records[at] as DraftRecord;
        // A record that can be read is a draft, whatever its key: it is listed, never named here.
        if (key.startsWith('kept:') || readable(record) !== null) return [];
        return [damagedOf(key, record)];
      });
    },

    async markUnreadableKept(key) {
      return withTx('readwrite', async (tx) => {
        const stored = await tx.store.get(key);
        // Only a damaged record is moved, and only once.
        if (stored === undefined || key.startsWith('kept:') || readable(stored) !== null) {
          await tx.done;
          return false;
        }
        let to = `kept:${key}`;
        for (let n = 2; (await tx.store.get(to)) !== undefined; n += 1) to = `kept:${key}:${n}`;
        await tx.store.put(stored, to);
        await tx.store.delete(key);
        await tx.done;
        return true;
      });
    },

    async setAsideUnreadable(id) {
      // Read, copy and delete in one readwrite transaction, so no other write lands between the check and the move.
      return withTx('readwrite', async (tx) => {
        const stored = await tx.store.get(id);
        // Only a record that cannot be read is moved: a readable one, or none, stays where it is.
        if (stored === undefined || readable(stored) !== null) {
          await tx.done;
          return false;
        }
        // The first free key: an earlier set-aside record is never overwritten.
        let key = `unreadable:${id}`;
        for (let n = 2; (await tx.store.get(key)) !== undefined; n += 1) key = `unreadable:${id}:${n}`;
        await tx.store.put(stored, key);
        await tx.store.delete(id);
        await tx.done;
        return true;
      });
    },
  };

  return store;
};
