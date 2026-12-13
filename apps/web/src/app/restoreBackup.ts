// Restoring a backup, draft by draft. Another tab or a sync can write between the
// read and the write, so a refused write is read again and merged onto the fresh
// record. A draft whose conflict copy cannot be kept is left exactly as it was:
// half a restore must never cost the advocate the copy already on this device.
import type { DraftRecord, IsoDateTime } from '@arzi/core/types';
import type { MergeDraftsFn } from '@arzi/core/signatures';
import type { DraftStore } from '../contract';
import { editedKey } from '../sync/sync';

export interface RestoreOutcome {
  /** Drafts written to this device. */
  imported: number;
  /** Local edits kept as their own draft. */
  conflictCopies: number;
  /** Drafts left untouched because a write was refused or failed. */
  failed: number;
}

export interface RestoreDeps {
  store: DraftStore;
  merge: MergeDraftsFn;
  now(): IsoDateTime;
  newId(): string;
  /** False once the screen has moved on to another account. */
  isCurrent(): boolean;
}

/** How often one draft is read again and merged before it waits for a later try. */
const MAX_WRITES = 3;

const versionKey = (versions: Record<string, number>): string =>
  Object.keys(versions)
    .sort()
    .map((device) => `${device}:${versions[device]}`)
    .join(',');

/** The two records hold the same saves and the same text: nothing to write. */
const sameRecord = (a: DraftRecord, b: DraftRecord): boolean =>
  versionKey(a.meta.versions) === versionKey(b.meta.versions) &&
  a.meta.title === b.meta.title &&
  a.meta.deleted === b.meta.deleted &&
  JSON.stringify(a.body) === JSON.stringify(b.body);

interface OneDraft {
  written: number;
  copies: number;
  failed: boolean;
}

const restoreOne = async (remote: DraftRecord, d: RestoreDeps): Promise<OneDraft> => {
  // Copies already kept for this draft, so a refused write is not retried into a
  // pile of identical copies. The key covers the body and every editable field (the
  // list sync.ts shares): a later save that changes only the note is a different copy
  // and is kept.
  const kept = new Set<string>();

  const giveUp = (): OneDraft => ({ written: 0, copies: kept.size, failed: true });
  const done = (written: number): OneDraft => ({ written, copies: kept.size, failed: false });

  for (let attempt = 0; attempt < MAX_WRITES; attempt += 1) {
    if (!d.isCurrent()) return giveUp();

    let local: DraftRecord | null;
    try {
      local = await d.store.get(remote.meta.id);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();

    const merged = d.merge(local, remote, d.now(), d.newId);

    // The copy is stored first: if it cannot be kept, the local draft stays untouched.
    const copy = merged.conflictCopy;
    const key = copy === null ? null : editedKey(copy);
    if (copy !== null && key !== null && !kept.has(key)) {
      let stored: boolean;
      try {
        stored = await d.store.replaceIf(copy.meta.id, null, copy);
      } catch {
        return giveUp();
      }
      if (!stored) return giveUp();
      kept.add(key);
      // The copy is stored, but the account may have been left while it was written: the
      // merged record is not written to a store that is no longer the open account's.
      if (!d.isCurrent()) return giveUp();
    }

    const record = merged.record;
    if (record === null) return done(0);
    if (local !== null && sameRecord(local, record)) return done(0);

    let written: boolean;
    try {
      written = await d.store.replaceIf(remote.meta.id, local === null ? null : { ...local.meta.versions }, record);
    } catch {
      return giveUp();
    }
    if (!d.isCurrent()) return giveUp();
    if (written) return done(1);
    // Another tab saved first: read the draft again and merge onto that copy.
  }

  return giveUp();
};

/** A draft the file names twice gets an id of its own, so its text is written instead of being read
 *  as an older save of the first and dropped. */
const ownCopy = (record: DraftRecord, newId: () => string): DraftRecord => {
  const id = newId();
  return {
    schemaVersion: 1,
    meta: { ...record.meta, id, versions: { [id]: 1 }, revision: 1 },
    body: record.body,
  };
};

/** Every save the earlier draft has, the later one has too: the later is a newer save of the same draft,
 *  and the merge brings the draft up to date with no text lost. */
const holdsEverySave = (later: DraftRecord, earlier: DraftRecord): boolean =>
  Object.entries(earlier.meta.versions).every(([device, count]) => (later.meta.versions[device] ?? 0) >= count);

export const restoreBackup = async (drafts: DraftRecord[], d: RestoreDeps): Promise<RestoreOutcome> => {
  const outcome: RestoreOutcome = { imported: 0, conflictCopies: 0, failed: 0 };

  // The draft that first carried each id. A file is checked for this before a restore starts, and a
  // caller that hands records over already read gets the same care here: a later, different draft under one
  // id would be read as an older save of the first and dropped, so it keeps its text under an id of its own.
  // The same draft listed twice, and a later save of it, are left to the merge as before.
  const seen = new Map<string, DraftRecord>();

  for (const remote of drafts) {
    if (!d.isCurrent()) break;
    const earlier = seen.get(remote.meta.id);
    if (earlier === undefined) seen.set(remote.meta.id, remote);
    const lostText = earlier !== undefined && !sameRecord(earlier, remote) && !holdsEverySave(remote, earlier);
    const one = await restoreOne(lostText ? ownCopy(remote, d.newId) : remote, d);
    outcome.imported += one.written;
    outcome.conflictCopies += one.copies;
    if (one.failed) outcome.failed += 1;
  }

  return outcome;
};
