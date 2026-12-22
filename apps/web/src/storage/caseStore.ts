// C2b: the case records of one account in a database of their own. Contract: ../contractCaseRegister.ts.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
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

const openDb = (name: string): Promise<IDBPDatabase<CaseDb>> =>
  openDB<CaseDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        // No keyPath: put() supplies the record id as the key, so the record is stored as received.
        db.createObjectStore(STORE_NAME);
      }
    },
  });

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

  const db = await openDb(DB_PREFIX + accountKey);

  const store: CaseStore = {
    async get(id) {
      const record = await db.get(STORE_NAME, id);
      return record ?? null;
    },

    async all() {
      return db.getAll(STORE_NAME);
    },

    async update(id, change) {
      // Read, change and write in one readwrite transaction, so no other tab can write between.
      // change is synchronous; null back writes nothing and answers what is stored.
      const tx = db.transaction(STORE_NAME, 'readwrite');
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
    },

    close() {
      db.close();
    },
  };

  return store;
};
