// Word choices and confirmed spellings of one account, in a database of their own beside the case store.
// The case database (arzi-cases-<accountKey>) and its schema version are never touched.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { readNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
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

const openDb = (name: string): Promise<IDBPDatabase<NameChoicesDb>> =>
  openDB<NameChoicesDb>(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    },
  });

/**
 * Opens the account's own word-choices database. With the case register switch off nothing is opened or created
 * and null is answered. The name comes from the account key, never from the email.
 */
export const openNameChoicesStore: OpenNameChoicesStore = async (accountKey) => {
  if (!readCaseRegisterSetting().enabled) return null;
  if (typeof accountKey !== 'string' || accountKey.trim() === '') {
    throw new TypeError('openNameChoicesStore needs a non-empty account key');
  }
  const db = await openDb(NAME_CHOICES_DB_PREFIX + accountKey);
  return {
    async get(caseId) {
      const stored = await db.get(STORE_NAME, caseId);
      return stored === undefined ? null : readNameChoices(stored);
    },
    async put(item) {
      const read = readNameChoices(item);
      if (read === null) throw new TypeError('A word-choices item needs its shape');
      if (!isNewCaseId(read.caseId)) throw new TypeError('A word-choices item needs a case id');
      await db.put(STORE_NAME, read, read.caseId);
    },
    async remove(caseId) {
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
