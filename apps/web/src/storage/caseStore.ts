// C2b: the case records of one account in a database of their own. Contract: ../contractCaseRegister.ts.
import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { isNewCaseId } from '@arzi/core/caseState';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { CaseStore, OpenCaseStore } from '../contractCaseRegister';

/** The single object store in a case database. */
interface CaseDb extends DBSchema {
  cases: { key: string; value: CaseRecord };
}

const STORE_NAME = 'cases';
const DB_PREFIX = 'arzi-cases-';
const DB_VERSION = 1;

const openDb = (name: string, onDropped: () => void): Promise<IDBPDatabase<CaseDb>> =>
  openDB<CaseDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // No keyPath: put() supplies the record id as the key, so the record is stored as received.
        db.createObjectStore(STORE_NAME);
      }
    },
    // Another tab is upgrading or deleting the database, or the browser dropped the connection: let go of it so
    // the next call opens it again.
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

/**
 * Opens (or creates) the case database for one account. The name comes from the account key
 * (the session's sub), never from the email, so two accounts on one browser never share a database.
 * The drafts database and its version are never touched.
 *
 * Records are stored exactly as given, deleted ones included.
 */
export const openCaseStore: OpenCaseStore = async (accountKey) => {
  if (typeof accountKey !== 'string' || accountKey.trim() === '') {
    throw new TypeError('openCaseStore needs a non-empty account key');
  }

  const name = DB_PREFIX + accountKey;
  // The live connection, as one promise, so calls made together share one opening.
  let current: Promise<IDBPDatabase<CaseDb>> | null = null;
  // A closed store refuses every new call. A transaction already running is left to finish by db.close().
  let closed = false;

  // Lets go of a connection that is dead or must be closed. Only the current one is cleared, so a late event from an
  // older connection never throws away a newer one.
  const forget = (conn: Promise<IDBPDatabase<CaseDb>>): void => {
    if (current === conn) current = null;
    conn.then((db) => db.close(), () => undefined);
  };

  const connect = (): Promise<IDBPDatabase<CaseDb>> => {
    if (closed) return Promise.reject(new Error('case store is closed'));
    if (current) return current;
    const conn: Promise<IDBPDatabase<CaseDb>> = openDb(name, () => forget(conn));
    // A failed opening is not kept: the next call tries again.
    conn.catch(() => {
      if (current === conn) current = null;
    });
    current = conn;
    return conn;
  };

  // Starts one transaction and runs the call in it. When the browser has dropped the connection, db.transaction
  // throws before anything was read or written: then the connection is reopened and the transaction started once
  // more. Nothing is retried after the transaction has started, because a write may already have landed; but if the
  // connection failed during the call it is forgotten, so the next call reopens.
  const withTx = async <M extends 'readonly' | 'readwrite', T>(
    mode: M,
    body: (tx: IDBPTransaction<CaseDb, [typeof STORE_NAME], M>) => Promise<T>,
  ): Promise<T> => {
    let conn = connect();
    const firstDb = await conn;
    let tx: IDBPTransaction<CaseDb, [typeof STORE_NAME], M>;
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

  // The first opening: its failure rejects this call.
  await connect();

  const store: CaseStore = {
    async get(id) {
      const record = await withTx('readonly', (tx) => tx.store.get(id));
      return record ?? null;
    },

    async all() {
      return withTx('readonly', (tx) => tx.store.getAll());
    },

    async update(id, change) {
      // Read, change and write in one readwrite transaction, so no other tab can write between.
      // change is synchronous; null back writes nothing and answers what is stored.
      return withTx('readwrite', async (tx) => {
        const stored = await tx.store.get(id);
        const current = stored ?? null;
        let next: CaseRecord | null;
        try {
          next = change(current);
        } catch (error) {
          await tx.done.catch(() => undefined);
          throw error;
        }
        if (next === null) {
          await tx.done;
          return current;
        }
        // A new write needs a real id; a record stored by an earlier build is still read and can stay as it is
        // (change returning null writes nothing).
        if (!isNewCaseId(id) || !isNewCaseId(next.id)) {
          await tx.done.catch(() => undefined);
          throw new TypeError('A case record needs an id with a non-space character');
        }
        await tx.store.put(next, id);
        await tx.done;
        return next;
      });
    },

    close() {
      closed = true;
      const conn = current;
      current = null;
      conn?.then((db) => db.close(), () => undefined);
    },
  };

  return store;
};
