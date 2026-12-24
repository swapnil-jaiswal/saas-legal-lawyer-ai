// Word choices and confirmed spellings of one account, in a database of their own beside the case store.
// The case database (arzi-cases-<accountKey>) and its schema version are never touched.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { mergeNameChoices, readNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
import { isNewCaseId } from '@arzi/core/caseState';
import { readCaseRegisterSetting } from '../app/caseRegisterSetting';

interface NameChoicesDb extends DBSchema {
  nameChoices: { key: string; value: CaseNameChoices };
}

const STORE_NAME = 'nameChoices';
export const NAME_CHOICES_DB_PREFIX = 'arzi-name-choices-';
const DB_VERSION = 1;

export interface NameChoicesStore {
  /** The stored item, or null when it is lost or unreadable (every word then reads 'ask'). */
  get(caseId: string): Promise<CaseNameChoices | null>;
  put(item: CaseNameChoices): Promise<void>;
  /** Empties an item; used when the case itself is deleted. */
  remove(caseId: string): Promise<void>;
  all(): Promise<CaseNameChoices[]>;
  close(): void;
}

export type OpenNameChoicesStore = (accountKey: string) => Promise<NameChoicesStore | null>;

/**
 * Opens the account's own word-choices database. With the case register switch off nothing is opened or created
 * and null is answered. The name comes from the account key, never from the email.
 */
export const openNameChoicesStore: OpenNameChoicesStore = async (accountKey) => {
  if (!readCaseRegisterSetting().enabled) return null;
  if (typeof accountKey !== 'string' || accountKey.trim() === '') {
    throw new TypeError('openNameChoicesStore needs a non-empty account key');
  }
  const name = NAME_CHOICES_DB_PREFIX + accountKey;
  let handle: IDBPDatabase<NameChoicesDb> | null = null;
  const db = await openDB<NameChoicesDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    },
    // Another tab is upgrading or deleting the database, or the browser dropped the connection.
    blocking() { handle?.close(); },
    terminated() { handle?.close(); },
  });
  handle = db;
  // Never keep a deletion or an upgrade waiting for this connection.
  db.addEventListener('versionchange', () => { db.close(); });
  return {
    async get(caseId) {
      const stored = await db.get(STORE_NAME, caseId);
      return stored === undefined ? null : readNameChoices(stored);
    },
    async put(item) {
      // With the switch off nothing is written, even by a store opened while it was on.
      if (!readCaseRegisterSetting().enabled) return;
      const read = readNameChoices(item);
      if (read === null) throw new TypeError('A word-choices item needs its shape');
      if (!isNewCaseId(read.caseId)) throw new TypeError('A word-choices item needs a case id');
      // Read, merge and write in one readwrite transaction: two tabs never lose a choice.
      const tx = db.transaction(STORE_NAME, 'readwrite');
      try {
        const stored = await tx.store.get(read.caseId);
        const prior = stored === undefined ? null : readNameChoices(stored);
        // A stored item this version cannot read is never written over: it may hold another device's answers.
        if (stored !== undefined && prior === null) throw new Error('The saved word choices could not be read');
        const merged = mergeNameChoices(prior, read);
        await tx.store.put(merged, read.caseId);
        await tx.done;
      } catch (error) {
        await tx.done.catch(() => undefined);
        throw error;
      }
    },
    async remove(caseId) {
      // Deleting works with the switch off too, so a deleted case leaves nothing behind.
      await db.delete(STORE_NAME, caseId);
    },
    async all() {
      const stored = await db.getAll(STORE_NAME);
      return stored.map((one) => readNameChoices(one)).filter((one): one is CaseNameChoices => one !== null);
    },
    close() {
      db.close();
    },
  };
};

/** Deletes the account's word-choices database; the case database is untouched. */
export const deleteNameChoicesDatabase = async (accountKey: string): Promise<void> => {
  if (typeof accountKey !== 'string' || accountKey.trim() === '') return;
  const name = NAME_CHOICES_DB_PREFIX + accountKey;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('delete failed'));
    request.onblocked = () => resolve();
  });
};
