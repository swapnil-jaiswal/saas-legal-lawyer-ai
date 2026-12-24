// Word choices and confirmed spellings of one case. This device is read first and shown at once; what Drive holds
// is merged in after the read and again before any write. A save lands on the device first, then in Drive; a Drive
// write that does not go through is tried again when the case register next finishes a sync run.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyNameChoices, mergeNameChoices, readNameChoices, type CaseNameChoices } from '@arzi/core/nameChoices';
import type { NameChoicesPort } from '../drafting/nameChoicesPort';
import { deleteNameChoicesDatabase, type NameChoicesStore } from '../storage/nameChoicesStore';
import { clearNameChoicesFiles, type NameChoicesDriveApi } from '../sync/nameChoicesDrive';
import { readCaseRegisterSetting } from './caseRegisterSetting';

export interface NameChoicesDeps {
  openStore(accountKey: string): Promise<NameChoicesStore | null>;
  openDrive?(email: string): { drive: NameChoicesDriveApi; revoke(): void };
}

export interface NameChoicesInput {
  deps: NameChoicesDeps | undefined;
  accountKey: string | null;
  email: string | null;
  caseId: string | null;
  /** True when the case record is marked deleted: its item is emptied on the device and in Drive. */
  caseDeleted?: boolean;
  /** Moves on after every finished sync run of the case register, so a failed Drive write is tried again. */
  syncRuns?: number;
}

interface Snapshot {
  key: string;
  item: CaseNameChoices | null;
  ready: boolean;
  refused?: boolean;
}

interface OpenedDrive {
  drive: NameChoicesDriveApi;
  revoke(): void;
}

/** How long the first answer of Drive is waited for before the page speaks from this device alone. */
export const DRIVE_WAIT_MS = 15_000;

const keyOf = (accountKey: string, caseId: string): string => `${accountKey}\u0000${caseId}`;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The port of one case's saved choices, or undefined while the register is off or the paper is in no case. */
export const useNameChoices = (input: NameChoicesInput): NameChoicesPort | undefined => {
  const { deps, accountKey, email, caseId } = input;
  const deleted = input.caseDeleted === true;
  const syncRuns = input.syncRuns ?? 0;
  const enabled = readCaseRegisterSetting().enabled;
  const openStore = deps?.openStore;
  const openDrive = deps?.openDrive;
  const active = enabled && openStore !== undefined && accountKey !== null && caseId !== null;
  const key = active ? keyOf(accountKey, caseId) : null;

  const [snap, setSnap] = useState<Snapshot | null>(null);
  // The key Drive has answered for, or failed for, at least once.
  const [asked, setAsked] = useState<string | null>(null);
  const storeRef = useRef<NameChoicesStore | null>(null);
  const driveRef = useRef<OpenedDrive | null>(null);
  const itemRef = useRef<CaseNameChoices | null>(null);
  const keyRef = useRef<string | null>(null);
  const deletedRef = useRef(deleted);
  deletedRef.current = deleted;
  const pendingRef = useRef<CaseNameChoices | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const driveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const openRef = useRef<Promise<NameChoicesStore | null> | null>(null);
  const runDriveRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const clearedDeletedRef = useRef<string | null>(null);
  const lastSyncRef = useRef(syncRuns);
  // Cases deleted in this session whose Drive file may still stand: the case is often closed before Drive answers, so
  // these outlive it and are tried again whenever another case opens or the case register finishes a sync run.
  const removalsRef = useRef(new Map<string, { accountKey: string; caseId: string }>());

  // One read of the device and one Drive merge for each account and case.
  useEffect(() => {
    if (!active || openStore === undefined || accountKey === null || caseId === null || key === null) {
      setSnap(null);
      return undefined;
    }
    let alive = true;
    const forKey = key;
    keyRef.current = forKey;
    pendingRef.current = null;
    clearedDeletedRef.current = null;
    queueRef.current = Promise.resolve();
    driveQueueRef.current = Promise.resolve();
    itemRef.current = null;
    setSnap({ key: forKey, item: null, ready: false });
    setAsked(null);
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const markAsked = (): void => { if (alive && keyRef.current === forKey) setAsked(forKey); };

    let settle: (store: NameChoicesStore | null) => void = () => undefined;
    const opening = new Promise<NameChoicesStore | null>((resolve) => {
      settle = resolve;
    });
    openRef.current = opening;

    const opened = email !== null && openDrive !== undefined ? openDrive(email) : null;
    driveRef.current = opened;

    const publish = (item: CaseNameChoices | null): void => {
      if (!alive || keyRef.current !== forKey) return;
      itemRef.current = item;
      setSnap({ key: forKey, item, ready: true, refused: storeRef.current === null });
    };

    const reconcile = async (): Promise<void> => {
      if (!alive || keyRef.current !== forKey) return;
      const store = storeRef.current;
      const drive = driveRef.current?.drive ?? null;
      if (deletedRef.current) {
        if (store !== null) {
          try {
            await store.remove(caseId);
          } catch {
            // An item that is already gone needs no removal.
          }
        }
        if (drive !== null) {
          try {
            await clearNameChoicesFiles(drive, caseId);
            removalsRef.current.delete(forKey);
          } catch {
            // A Drive file that could not be removed now is tried at the next run.
          }
        }
        publish(null);
        return;
      }
      if (store === null || drive === null) return;
      try {
        const listed = await drive.listNameChoices();
        if (!alive || keyRef.current !== forKey) return;
        const mine = listed.filter((file) => file.caseId === caseId);
        const readIds: string[] = [];
        const current = (): CaseNameChoices | null =>
          itemRef.current !== null && itemRef.current.caseId === caseId ? itemRef.current : null;
        const withLatest = (item: CaseNameChoices): CaseNameChoices => {
          const latest = current();
          return latest === null ? item : mergeNameChoices(item, latest);
        };
        let merged: CaseNameChoices = current() ?? emptyNameChoices(caseId);
        let differs = false;
        for (const file of mine) {
          let remote: CaseNameChoices | null;
          try {
            remote = await drive.downloadNameChoices(file.fileId);
          } catch {
            // A file that cannot be read is never replaced and never removed here.
            continue;
          }
          if (!alive || keyRef.current !== forKey) return;
          if (remote === null || remote.caseId !== caseId) continue;
          readIds.push(file.fileId);
          const next = mergeNameChoices(merged, remote);
          if (!same(remote, next)) differs = true;
          merged = next;
        }
        // A choice saved while the Drive files were coming in is kept over the older merge.
        merged = withLatest(merged);
        const local = current();
        const needStore = local === null ? readIds.length > 0 : !same(merged, local);
        if (needStore) {
          await store.put(merged);
          if (!alive || keyRef.current !== forKey) return;
          merged = withLatest(merged);
        }
        if (needStore || (local !== null && !same(merged, local))) {
          publish(merged);
        } else if (local === null && readIds.length > 0) {
          publish(merged);
        }
        if (readIds.length === 0) differs = local !== null;
        if (!differs && needStore === false) {
          pendingRef.current = null;
          return;
        }
        // Merge the newest saved item again just before uploading.
        merged = withLatest(merged);
        const uploaded = await drive.uploadNameChoices(merged);
        if (!alive || keyRef.current !== forKey) return;
        if (uploaded.fileId === '') {
          pendingRef.current = merged;
          return;
        }
        for (const fileId of readIds) if (fileId !== uploaded.fileId) await drive.removeNameChoices(fileId);
        pendingRef.current = null;
      } catch {
        if (alive && keyRef.current === forKey) pendingRef.current = itemRef.current;
      }
    };

    runDriveRef.current = (): Promise<void> => {
      const next = driveQueueRef.current.catch(() => undefined).then(reconcile);
      driveQueueRef.current = next;
      return next;
    };

    void (async () => {
      let store: NameChoicesStore | null;
      try {
        store = await openStore(accountKey);
      } catch {
        store = null;
      }
      if (!alive) {
        store?.close();
        settle(null);
        return;
      }
      storeRef.current = store;
      settle(store);
      if (store === null) {
        publish(null);
        markAsked();
        return;
      }
      if (deletedRef.current) {
        publish(null);
        clearedDeletedRef.current = forKey;
        removalsRef.current.set(forKey, { accountKey, caseId });
        try {
          await store.remove(caseId);
        } catch {
          // An item that is already gone needs no removal.
        }
        if (!alive || keyRef.current !== forKey) return;
        if (driveRef.current !== null) void runDriveRef.current();
        return;
      }
      let local: CaseNameChoices | null;
      try {
        local = await store.get(caseId);
      } catch {
        local = null;
      }
      if (!alive || keyRef.current !== forKey) return;
      if (local !== null && local.caseId !== caseId) local = null;
      publish(local);
      if (driveRef.current === null) markAsked();
      else {
        // Drive may never answer, for example behind a sign-in window left open: the wait then ends by itself.
        waiting = setTimeout(markAsked, DRIVE_WAIT_MS);
        void runDriveRef.current().then(markAsked, markAsked);
      }
    })();

    return () => {
      alive = false;
      clearTimeout(waiting);
      if (keyRef.current === forKey) keyRef.current = null;
      runDriveRef.current = () => Promise.resolve();
      const store = storeRef.current;
      storeRef.current = null;
      if (store !== null) {
        try {
          store.close();
        } catch {
          // A store that is already closed needs no second close.
        }
      }
      const drive = driveRef.current;
      driveRef.current = null;
      if (drive !== null) {
        try {
          drive.revoke();
        } catch {
          // A session that was already revoked needs no second revoke.
        }
      }
      settle(null);
      openRef.current = null;
      itemRef.current = null;
      pendingRef.current = null;
    };
  }, [active, openStore, openDrive, accountKey, email, caseId, key]);

  // A case deleted on this device or another one leaves no item and no file behind.
  useEffect(() => {
    if (!active || key === null || !deleted) return;
    if (clearedDeletedRef.current === key) return;
    clearedDeletedRef.current = key;
    if (accountKey !== null && caseId !== null) removalsRef.current.set(key, { accountKey, caseId });
    pendingRef.current = null;
    itemRef.current = null;
    setSnap((prev) => (prev !== null && prev.key === key ? { key, item: null, ready: prev.ready } : prev));
    void runDriveRef.current();
  }, [active, key, deleted, accountKey, caseId]);

  // Only the account that deleted the case clears its Drive file, with a Drive opened for this alone.
  useEffect(() => {
    if (accountKey === null || email === null || openDrive === undefined) return;
    const left = [...removalsRef.current].filter(([one, job]) => job.accountKey === accountKey && one !== key);
    if (left.length === 0) return;
    void (async () => {
      const opened = openDrive(email);
      try {
        for (const [one, job] of left) {
          try {
            await clearNameChoicesFiles(opened.drive, job.caseId);
            removalsRef.current.delete(one);
          } catch {
            // Tried again after the next sync run.
          }
        }
      } finally {
        opened.revoke();
      }
    })();
  }, [accountKey, email, openDrive, key, syncRuns]);

  // A Drive write that did not go through is tried once more after the next finished sync run.
  useEffect(() => {
    const moved = lastSyncRef.current !== syncRuns;
    lastSyncRef.current = syncRuns;
    if (!moved || !active || key === null) return;
    if (deletedRef.current ? removalsRef.current.has(key) : pendingRef.current !== null) void runDriveRef.current();
  }, [active, key, syncRuns]);

  const save = useCallback(
    (change: (item: CaseNameChoices | null) => CaseNameChoices): Promise<void> => {
      if (!enabled || openStore === undefined || accountKey === null || caseId === null || key === null) {
        return Promise.reject(new Error('Word choices are not open'));
      }
      const forKey = key;
      const run = async (): Promise<void> => {
        if (keyRef.current !== forKey) throw new Error('Word choices moved to another case');
        const store = storeRef.current ?? (await (openRef.current ?? Promise.resolve(null)));
        if (keyRef.current !== forKey) throw new Error('Word choices moved to another case');
        const base = itemRef.current !== null && itemRef.current.caseId === caseId ? itemRef.current : null;
        const next = change(base);
        const read = readNameChoices(next);
        if (read === null || read.caseId !== caseId) throw new TypeError('A word-choices item needs its shape');
        if (deletedRef.current) {
          if (store !== null) {
            try {
              await store.remove(caseId);
            } catch {
              // An item that is already gone needs no removal.
            }
          }
          if (keyRef.current === forKey) {
            itemRef.current = null;
            setSnap({ key: forKey, item: null, ready: true, refused: store === null });
          }
          return;
        }
        if (store === null) {
          // Storage refused: the answers are kept in memory for this session and the request goes on.
          itemRef.current = read;
          setSnap({ key: forKey, item: read, ready: true, refused: true });
          return;
        }
        try {
          await store.put(read);
        } catch {
          // Storage refused or full: the answer is kept in memory for this session and the request goes on.
          if (keyRef.current !== forKey) return;
          itemRef.current = read;
          setSnap({ key: forKey, item: read, ready: true, refused: true });
          return;
        }
        if (keyRef.current !== forKey) return;
        itemRef.current = read;
        setSnap({ key: forKey, item: read, ready: true, refused: false });
        void runDriveRef.current();
      };
      const job = queueRef.current.catch(() => undefined).then(run);
      queueRef.current = job;
      return job;
    },
    [enabled, openStore, accountKey, caseId, key],
  );

  const mine = snap !== null && key !== null && snap.key === key ? snap : null;
  return useMemo(() => {
    if (!active || key === null) return undefined;
    return {
      ready: mine?.ready === true,
      item: mine?.item ?? null,
      storageRefused: mine?.refused === true,
      driveAsked: asked === key,
      save,
    };
  }, [active, key, mine, asked, save]);
};

/** Removes every word choice and confirmed spelling of one account, on this device and in Drive. */
export const deleteAccountNameChoices = async (
  deps: NameChoicesDeps | undefined,
  accountKey: string | null,
  email: string | null,
): Promise<void> => {
  if (!readCaseRegisterSetting().enabled || deps === undefined || accountKey === null) return;
  await deleteNameChoicesDatabase(accountKey);
  if (email !== null && deps.openDrive !== undefined) {
    const opened = deps.openDrive(email);
    try {
      await clearNameChoicesFiles(opened.drive);
    } finally {
      opened.revoke();
    }
  }
};
